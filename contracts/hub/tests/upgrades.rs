//! The engine upgrade gate, with real engine Wasm files.

mod common;
use common::*;
use run_it_back_hub::{Error, Hub, HubClient};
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
