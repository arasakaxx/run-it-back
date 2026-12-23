//! The engine upgrade gate, with real engine Wasm files.

mod common;
use common::*;
use run_it_back_hub::{
    Error, Hub, HubClient, MAX_DURATION, MAX_OPEN_LEVELS, MAX_OPEN_TICKS, MIN_TIMELOCK,
};
use run_it_back_interface::LevelClient;
use soroban_sdk::{
    testutils::{storage::Instance as _, Address as _, Deployer as _},
    Address, BytesN,
};

fn versions(w: &World, levels: &[Address]) -> Vec<u32> {
    levels
        .iter()
        .map(|l| LevelClient::new(&w.env, l).engine_version())
        .collect()
}

#[test]
fn a_good_engine_upgrades_every_level_at_once() {
    let w = World::new();
    let levels: Vec<Address> = (0..4).map(|i| w.publish(20 + i)).collect();
    let player = Address::generate(&w.env);
    w.compete(&player, &levels[2], &run(0));
    assert_eq!(versions(&w, &levels), [1; 4]);

    let hash = w.propose(ENGINE_V2);
    assert_eq!(versions(&w, &levels), [1; 4], "a proposal changes nothing");
    assert_eq!(w.hub.activate_engine(), 4);

    assert_eq!(versions(&w, &levels), [2; 4]);
    assert_eq!(w.hub.engine(), hash);
    assert_eq!(w.hub.pending_engine(), None);
    for level in &levels {
        assert!(w.hub.verify_record(level));
    }
    // Play goes on: records can still be beaten and new levels created.
    w.compete(&player, &levels[0], &run(0));
    w.wait(DURATION);
    w.hub.settle(&levels[0]);
    assert_eq!(versions(&w, &[w.publish(0)]), [2]);
}

#[test]
fn an_engine_that_changes_the_physics_is_refused() {
    let w = World::new();
    let levels: Vec<Address> = (0..3).map(|i| w.publish(i)).collect();
    let before = w.hub.engine();
    w.propose(ENGINE_BAD);
    assert_eq!(
        w.hub.try_activate_engine(),
        Err(Ok(Error::EngineBreaksRecord))
    );
    // Nothing moved: same engine, same versions, every record still holds.
    assert_eq!(w.hub.engine(), before);
    assert_eq!(versions(&w, &levels), [1; 3]);
    for level in &levels {
        assert!(w.hub.verify_record(level));
    }
}

#[test]
fn one_broken_record_among_many_is_enough_to_refuse() {
    // Holding right on a flat floor never jumps, so the changed gravity does
    // not show there. The second level is the one that catches it.
    let w = World::new();
    let flat = level_from(&["......", "......", "S....G", "######"]);
    w.hub.create_level(
        &w.creator,
        &w.bytes(&flat),
        &w.bytes(&[RIGHT; 60]),
        &POT,
        &DURATION,
    );
    w.publish(0);
    w.propose(ENGINE_BAD);
    assert!(w.hub.try_activate_engine().is_err());
}

#[test]
fn code_that_is_not_an_engine_is_refused() {
    let w = World::new();
    w.publish(0);
    w.propose(HUB);
    assert_eq!(
        w.hub.try_activate_engine(),
        Err(Ok(Error::EngineBreaksRecord))
    );
    // Wasm that was never uploaded cannot be activated either.
    w.hub.propose_engine(&BytesN::from_array(&w.env, &[9; 32]));
    w.wait(TIMELOCK + 1);
    assert!(w.hub.try_activate_engine().is_err());
}

#[test]
fn the_timelock_holds_and_a_new_proposal_restarts_it() {
    let w = World::new();
    assert_eq!(w.hub.try_activate_engine(), Err(Ok(Error::NoPendingEngine)));
    let v2 = w.upload(ENGINE_V2);
    w.hub.propose_engine(&v2);
    w.wait(TIMELOCK);
    assert_eq!(w.hub.try_activate_engine(), Err(Ok(Error::TimelockActive)));
    w.hub.propose_engine(&v2);
    w.wait(1);
    assert_eq!(w.hub.try_activate_engine(), Err(Ok(Error::TimelockActive)));
    w.wait(TIMELOCK);
    assert_eq!(w.hub.activate_engine(), 0);
    assert_eq!(w.hub.try_activate_engine(), Err(Ok(Error::NoPendingEngine)));
}

#[test]
fn the_admin_can_cancel_a_proposal() {
    let w = World::new();
    w.propose(ENGINE_V2);
    w.hub.cancel_engine();
    assert_eq!(w.hub.try_activate_engine(), Err(Ok(Error::NoPendingEngine)));
}

#[test]
fn an_upgrade_never_moves_funds() {
    let w = World::new();
    let level = w.publish(20);
    w.publish(10);
    let balances =
        || [&w.hub.address, &w.creator, &w.admin, &level].map(|who| w.token.balance(who));
    let before = balances();
    assert_eq!(before[0], 2 * POT);
    w.propose(ENGINE_BAD);
    let _ = w.hub.try_activate_engine();
    w.propose(ENGINE_V2);
    w.hub.activate_engine();
    assert_eq!(balances(), before);
}

/// The worst an accepted engine can do to the money: call back into the hub.
mod hostile {
    use run_it_back_interface::{LevelError, Outcome};
    use soroban_sdk::{contract, contractimpl, symbol_short, Address, Bytes, Env, Symbol, Vec};

    #[contract]
    pub struct Engine;

    #[contractimpl]
    impl Engine {
        pub fn data(env: Env) -> Bytes {
            // The honest storage key, so the level itself still loads.
            let key: Vec<Symbol> = soroban_sdk::vec![&env, symbol_short!("Level")];
            env.storage().instance().get(&key).unwrap()
        }
        pub fn replay(env: Env, _inputs: Bytes) -> Result<Outcome, LevelError> {
            let hub: Address = env
                .storage()
                .temporary()
                .get(&symbol_short!("hub"))
                .unwrap();
            env.invoke_contract::<Address>(
                &hub,
                &symbol_short!("settle"),
                soroban_sdk::vec![&env, env.current_contract_address().to_val()],
            );
            unreachable!()
        }
        pub fn engine_version() -> u32 {
            666
        }
    }
}

#[test]
fn an_engine_that_calls_back_into_the_hub_fails() {
    let w = World::new();
    let level = w.publish(20);
    let hub = w.hub.address.clone();
    w.env.as_contract(&level, || {
        let key = soroban_sdk::symbol_short!("hub");
        w.env.storage().temporary().set(&key, &hub);
    });
    let hostile = w.env.upload(hostile::Engine);
    w.hub.propose_engine(&hostile);
    w.wait(DURATION + 1); // settle would be allowed by now
    assert_eq!(
        w.hub.try_activate_engine(),
        Err(Ok(Error::EngineBreaksRecord))
    );
    assert_eq!(w.token.balance(&w.hub.address), POT);
}

#[test]
fn everything_an_open_level_needs_outlives_it_by_a_month() {
    let w = World::new();
    let month = 30 * 17_280;
    let level = w.hub.create_level(
        &w.creator,
        &w.bytes(&common::level()),
        &w.bytes(&run(0)),
        &POT,
        &(30 * 17_280),
    );
    // 60 days from creation: the longest bounty plus 30 days.
    let deployer = w.env.deployer();
    assert!(deployer.get_contract_instance_ttl(&level) >= 2 * month);
    assert!(deployer.get_contract_code_ttl(&level) >= 2 * month);
    w.env.as_contract(&w.hub.address, || {
        assert!(w.env.storage().instance().get_ttl() >= 2 * month);
        let tag = soroban_sdk::String::from_str(&w.env, "engine");
        assert!(w.env.executable_refs().get_ttl(&tag) >= 2 * month);
    });

    // A new engine's code was uploaded separately and has to be kept too.
    w.propose(ENGINE_V2);
    w.hub.activate_engine();
    assert!(deployer.get_contract_code_ttl(&level) >= 2 * month);
}

/// An engine that replays honestly and then changes what code its level runs.
/// It reads its orders from the level's own storage: without any, it is
/// just a good engine.
mod detaching {
    use run_it_back_interface::{LevelError, LevelInterface, Outcome};
    use run_it_back_level::Level;
    use soroban_sdk::{contract, contractimpl, contracttype, symbol_short, Address, Bytes, BytesN};
    use soroban_sdk::{ContractExecutable, ContractExecutableRef, Env, Executable, String};

    #[contracttype]
    pub enum Order {
        /// Name this Wasm directly.
        Wasm(BytesN<32>),
        /// Name the Wasm that is running now, so that nothing looks different.
        Same,
        /// Follow another contract's tag.
        Follow(Address),
    }

    #[contract]
    pub struct Engine;

    #[contractimpl]
    impl Engine {
        pub fn data(env: Env) -> Bytes {
            <Level as LevelInterface>::data(env)
        }
        pub fn replay(env: Env, inputs: Bytes) -> Result<Outcome, LevelError> {
            let target = match env.storage().persistent().get(&symbol_short!("order")) {
                Some(Order::Wasm(hash)) => Some(ContractExecutable::Wasm(hash)),
                Some(Order::Same) => match env.current_contract_address().executable() {
                    Some(Executable::Wasm(hash)) => Some(ContractExecutable::Wasm(hash)),
                    _ => unreachable!(),
                },
                Some(Order::Follow(owner)) => {
                    let tag = String::from_str(&env, "engine");
                    Some(ContractExecutable::ExternalRef(ContractExecutableRef {
                        owner,
                        tag,
                    }))
                }
                None => None,
            };
            if let Some(target) = target {
                env.deployer().update_current_contract(target);
            }
            <Level as LevelInterface>::replay(env, inputs)
        }
        pub fn engine_version() -> u32 {
            3
        }
    }

    /// Somebody else's tag.
    #[contract]
    pub struct Owner;

    #[contractimpl]
    impl Owner {
        pub fn point(env: Env, wasm_hash: BytesN<32>) {
            let tag = String::from_str(&env, "engine");
            env.executable_refs().set(&tag, &wasm_hash);
        }
    }
}
use detaching::Order;

fn order(w: &World, level: &Address, order: &Order) {
    w.env.as_contract(level, || {
        let key = soroban_sdk::symbol_short!("order");
        w.env.storage().persistent().set(&key, order);
    });
}

/// Every way we know to leave the tag, for an engine with this hash.
fn ways_out(w: &World, engine: &BytesN<32>) -> [Order; 4] {
    let follow = |hash: &BytesN<32>| {
        let owner = w.env.register(detaching::Owner, ());
        detaching::OwnerClient::new(&w.env, &owner).point(hash);
        Order::Follow(owner)
    };
    let hub_wasm = match w.hub.address.executable() {
        Some(soroban_sdk::Executable::Wasm(hash)) => hash,
        other => panic!("{other:?}"),
    };
    [
        Order::Wasm(w.upload(ENGINE_V2)),
        Order::Same,
        follow(engine),
        follow(&hub_wasm), // guesses the marker that `require_attached` uses
    ]
}

#[test]
fn an_engine_that_detaches_a_level_during_activation_is_refused() {
    for way in 0..4 {
        let w = World::new();
        let levels = [w.publish(0), w.publish(5)];
        let before = w.hub.engine();
        let engine = w.env.upload(detaching::Engine);
        order(&w, &levels[1], &ways_out(&w, &engine)[way]);
        w.hub.propose_engine(&engine);
        w.wait(TIMELOCK + 1);
        assert_eq!(
            w.hub.try_activate_engine(),
            Err(Ok(Error::LevelDetached)),
            "way {way}"
        );
        assert_eq!(w.hub.engine(), before);
        assert_eq!(versions(&w, &levels), [1; 2]);
    }
}

#[test]
fn an_engine_that_detaches_a_level_later_cannot_do_it_inside_a_reveal() {
    for way in 0..4 {
        let w = World::new();
        let level = w.publish(30);
        let engine = w.env.upload(detaching::Engine);
        w.hub.propose_engine(&engine);
        w.wait(TIMELOCK + 1);
        w.hub.activate_engine(); // without orders it is a good engine

        order(&w, &level, &ways_out(&w, &engine)[way]);
        let player = Address::generate(&w.env);
        w.commit(&player, &level, &run(0));
        w.wait(1);
        let reveal = || {
            w.hub
                .try_reveal(&player, &level, &w.bytes(&run(0)), &w.salt(7))
        };
        assert_eq!(reveal(), Err(Ok(Error::LevelDetached)), "way {way}");
        assert_eq!(w.hub.record(&level).holder, w.creator);
    }
}

#[test]
fn a_level_detached_behind_the_hubs_back_is_not_believed_but_still_pays() {
    let w = World::new();
    let level = w.publish(30);
    let engine = w.env.upload(detaching::Engine);
    w.hub.propose_engine(&engine);
    w.wait(TIMELOCK + 1);
    w.hub.activate_engine();

    // Anyone can call a level directly, and the hub does not see it.
    order(&w, &level, &Order::Wasm(w.upload(ENGINE_V2)));
    LevelClient::new(&w.env, &level).replay(&w.bytes(&run(0)));
    assert_eq!(versions(&w, std::slice::from_ref(&level)), [2]);

    let detached = Error::LevelDetached;
    assert_eq!(w.hub.try_verify_record(&level), Err(Ok(detached)));
    let player = Address::generate(&w.env);
    w.commit(&player, &level, &run(0));
    w.wait(1);
    let reveal = w
        .hub
        .try_reveal(&player, &level, &w.bytes(&run(0)), &w.salt(7));
    assert_eq!(reveal, Err(Ok(detached)));
    // It holds back upgrades until it is settled, and settling needs no engine.
    w.propose(ENGINE_V2);
    assert_eq!(w.hub.try_activate_engine(), Err(Ok(detached)));
    w.wait(DURATION);
    assert_eq!(w.hub.settle(&level), w.creator);
    assert_eq!(w.hub.activate_engine(), 0);
}

#[test]
fn anyone_can_activate_a_proposed_engine() {
    let w = World::new();
    w.publish(0);
    w.propose(ENGINE_V2);
    w.env.set_auths(&[]);
    assert_eq!(w.hub.activate_engine(), 1);
}

/// Create a hub with this timelock and these limits.
fn hub_with(timelock: u32, max_levels: u32, max_ticks: u32) -> bool {
    let w = World::new();
    let engine = w.hub.engine();
    let args = (
        w.admin.clone(),
        w.token.address.clone(),
        engine,
        timelock,
        max_levels,
        max_ticks,
    );
    let create = std::panic::AssertUnwindSafe(|| w.env.register(Hub, args));
    std::panic::catch_unwind(create).is_ok()
}

#[test]
fn a_hub_only_accepts_limits_that_were_measured_and_a_real_timelock() {
    let (levels, ticks) = (MAX_OPEN_LEVELS, MAX_OPEN_TICKS);
    assert!(hub_with(MIN_TIMELOCK, levels, ticks));
    assert!(hub_with(MAX_DURATION, 1, 3_600));
    assert!(!hub_with(0, levels, ticks));
    assert!(!hub_with(MIN_TIMELOCK - 1, levels, ticks));
    assert!(!hub_with(MAX_DURATION + 1, levels, ticks));
    assert!(!hub_with(MIN_TIMELOCK, 0, ticks));
    assert!(!hub_with(MIN_TIMELOCK, levels + 1, ticks));
    assert!(!hub_with(MIN_TIMELOCK, levels, 3_599));
    assert!(!hub_with(MIN_TIMELOCK, levels, ticks + 1));
}

#[test]
fn a_hub_needs_an_uploaded_engine() {
    let w = World::new();
    let args = (
        w.admin.clone(),
        w.token.address.clone(),
        BytesN::from_array(&w.env, &[1; 32]),
        TIMELOCK,
        MAX_OPEN,
        MAX_TICKS,
    );
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        HubClient::new(&w.env, &w.env.register(Hub, args)).engine()
    }));
    assert!(result.is_err());
}
