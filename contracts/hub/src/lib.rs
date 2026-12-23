//! The hub: it creates levels, holds the pots, keeps the records, and decides
//! whether a new engine may replace the current one.
//!
//! The hub has no upgrade function, so nobody can change these rules or reach
//! the pots. What can change is the engine that every level runs, and only
//! through [`Hub::activate_engine`], which replays every open record first.
//! SECURITY.md explains the trust boundary.
#![no_std]

mod error;
mod events;
mod storage;

pub use error::Error;
pub use storage::{Config, LevelInfo, PendingEngine, Record};

use run_it_back_interface::{LevelClient, Outcome};
use soroban_sdk::{
    contract, contractimpl, contractmeta, token::TokenClient, vec, xdr::ToXdr, Address, Bytes,
    BytesN, ContractExecutable, ContractExecutableRef, Env, Executable, String, Vec,
};
use storage::{Commitment, Store};

contractmeta!(
    key = "Description",
    val = "Run It Back hub: speedrun bounties replayed on-chain"
);

/// The CAP-85 tag every level's code points at.
pub const ENGINE_TAG: &str = "engine";
/// First bytes of every commitment, so a hash made for this contract cannot
/// mean anything else.
pub const COMMIT_DOMAIN: &[u8; 16] = b"run-it-back/run1";
/// Largest limits a hub can be created with. An upgrade replays every open
/// level in one transaction; `tests/gate_cost.rs` measures that it fits with
/// these, and the scripts have done it on testnet.
pub const MAX_OPEN_LEVELS: u32 = 30;
pub const MAX_OPEN_TICKS: u32 = 18_000;
/// Shortest timelock, in ledgers (about 1 minute). It only rules out having
/// none; a hub that people rely on should use far more.
pub const MIN_TIMELOCK: u32 = 12;
/// What it takes to use up all the room for open levels, in stroops: 900 XLM,
/// locked until the levels settle. With the largest limits that is 30 XLM for a
/// level of up to ten seconds and 3 XLM for each second more. See `min_pot`.
pub const FULL_HUB_POT: i128 = 900 * 10_000_000;
/// Shortest and longest bounty, in ledgers (about 1 minute and 30 days).
pub const MIN_DURATION: u32 = 12;
pub const MAX_DURATION: u32 = 30 * storage::DAY;
/// Commitments close this long before the deadline (or a quarter of the
/// duration, if that is shorter), so a run can be revealed when it is too late
/// for anyone to study it, improve it and commit.
pub const MAX_REVEAL_ONLY: u32 = 60;
/// Ticks in the longest run the engine accepts (SPEC.md section 3).
const LONGEST_RUN: u32 = 3_600;
/// Most levels returned by one call to `levels`.
pub const MAX_PAGE: u32 = 20;

#[contract]
pub struct Hub;

#[contractimpl]
impl Hub {
    /// `engine_wasm_hash` must already be uploaded, and `token` should be the
    /// native asset: the pot floor is in its units, and it never refuses a
    /// payment to a winner.
    pub fn __constructor(
        env: Env,
        admin: Address,
        token: Address,
        engine_wasm_hash: BytesN<32>,
        timelock_ledgers: u32,
        max_open_levels: u32,
        max_open_ticks: u32,
    ) -> Result<(), Error> {
        let limits_ok = (MIN_TIMELOCK..=MAX_DURATION).contains(&timelock_ledgers)
            && (1..=MAX_OPEN_LEVELS).contains(&max_open_levels)
            && (LONGEST_RUN..=MAX_OPEN_TICKS).contains(&max_open_ticks);
        if !limits_ok {
            return Err(Error::BadConfig);
        }
        let store = Store::new(&env);
        store.set_config(&Config {
            admin,
            token,
            timelock_ledgers,
            max_open_levels,
            max_open_ticks,
        });
        env.executable_refs()
            .set(&engine_tag(&env), &engine_wasm_hash);
        store.extend_hub();
        Ok(())
    }

    // --- bounties --------------------------------------------------------

    /// Publish a level and lock its pot. The creator proves the level can be
    /// beaten: `inputs` must clear it, and becomes the opening record. The pot
    /// must be at least `min_pot` of the opening time.
    pub fn create_level(
        env: Env,
        creator: Address,
        level: Bytes,
        inputs: Bytes,
        pot: i128,
        duration_ledgers: u32,
    ) -> Result<Address, Error> {
        creator.require_auth();
        let store = Store::new(&env);
        let config = store.config();
        if !(MIN_DURATION..=MAX_DURATION).contains(&duration_ledgers) {
            return Err(Error::BadDuration);
        }
        let mut open = store.open();
        if open.levels.len() >= config.max_open_levels {
            return Err(Error::TooManyOpenLevels);
        }

        let id = store.next_id();
        let address = deploy_level(&env, id, &level);
        let outcome = replay(&env, &address, &inputs)?;
        if !outcome.cleared {
            return Err(Error::NotCleared);
        }
        if pot < smallest_pot(&config, outcome.ticks) {
            return Err(Error::PotTooSmall);
        }
        open.levels.push_back(address.clone());
        open.ticks += outcome.ticks;
        if open.ticks > config.max_open_ticks {
            return Err(Error::TooManyOpenTicks);
        }
        require_attached(&env, &vec![&env, address.clone()])?;

        let now = env.ledger().sequence();
        let deadline = now + duration_ledgers;
        let info = LevelInfo {
            address: address.clone(),
            commit_deadline: deadline - MAX_REVEAL_ONLY.min(duration_ledgers / 4),
            created: now,
            creator: creator.clone(),
            deadline,
            id,
            level_hash: env.crypto().sha256(&level).to_bytes(),
            opening_ticks: outcome.ticks,
            pot,
            settled: false,
        };
        let record = Record {
            committed: now,
            holder: creator.clone(),
            inputs,
            state_hash: outcome.state_hash,
            ticks: outcome.ticks,
        };
        store.set_open(&open);
        store.add_level(&info);
        store.set_record(&address, &record);
        store.extend_level(&info);

        TokenClient::new(&env, &config.token).transfer(
            &creator,
            env.current_contract_address(),
            &pot,
        );
        events::LevelCreated {
            level: address.clone(),
            creator,
            id,
            pot,
            deadline,
            ticks: record.ticks,
        }
        .publish(&env);
        Ok(address)
    }

    /// Announce a run without showing it. `commitment` is
    /// `sha256(COMMIT_DOMAIN | player XDR | level XDR | salt | inputs)`.
    /// A new commitment replaces the player's previous one on this level.
    pub fn commit(
        env: Env,
        player: Address,
        level: Address,
        commitment: BytesN<32>,
    ) -> Result<(), Error> {
        player.require_auth();
        let store = Store::new(&env);
        let info = store.level(&level)?;
        let now = env.ledger().sequence();
        if now > info.commit_deadline {
            return Err(Error::CommitsClosed);
        }
        if player == info.creator {
            return Err(Error::CreatorCannotCompete);
        }
        let entry = Commitment {
            hash: commitment.clone(),
            ledger: now,
        };
        store.set_commitment(&player, &info, &entry);
        events::RunCommitted {
            level,
            player,
            commitment,
        }
        .publish(&env);
        Ok(())
    }

    /// Show a committed run. The level replays it; if it clears faster than the
    /// standing record, or ties it with an earlier commitment, the player takes
    /// the record. Any other result is an error and changes nothing.
    pub fn reveal(
        env: Env,
        player: Address,
        level: Address,
        inputs: Bytes,
        salt: BytesN<32>,
    ) -> Result<Record, Error> {
        player.require_auth();
        let store = Store::new(&env);
        let info = store.level(&level)?;
        let now = env.ledger().sequence();
        if now > info.deadline {
            return Err(Error::DeadlinePassed);
        }
        let commitment = store
            .commitment(&player, &level)
            .ok_or(Error::NoCommitment)?;
        if commitment.ledger >= now {
            return Err(Error::RevealTooSoon);
        }
        if commitment.hash != commitment_hash(&env, &player, &level, &salt, &inputs) {
            return Err(Error::CommitmentMismatch);
        }

        let outcome = replay(&env, &level, &inputs)?;
        if !outcome.cleared {
            return Err(Error::NotCleared);
        }
        let standing = store.record(&level)?;
        let beats = outcome.ticks < standing.ticks
            || (outcome.ticks == standing.ticks && commitment.ledger < standing.committed);
        if !beats {
            return Err(Error::NotFaster);
        }
        require_attached(&env, &vec![&env, level.clone()])?;

        let record = Record {
            committed: commitment.ledger,
            holder: player.clone(),
            inputs,
            state_hash: outcome.state_hash,
            ticks: outcome.ticks,
        };
        store.remove_commitment(&player, &level);
        store.set_record(&level, &record);
        store.extend_level(&info);
        events::RecordSet {
            level,
            player,
            ticks: record.ticks,
            previous_holder: standing.holder,
            previous_ticks: standing.ticks,
        }
        .publish(&env);
        Ok(record)
    }

    /// After the deadline, pay the pot to the record holder. If nobody beat the
    /// creator, that is the creator. Anyone may call it; it works once.
    pub fn settle(env: Env, level: Address) -> Result<Address, Error> {
        let store = Store::new(&env);
        let mut info = store.level(&level)?;
        if info.settled {
            return Err(Error::AlreadySettled);
        }
        if env.ledger().sequence() <= info.deadline {
            return Err(Error::StillOpen);
        }
        let winner = store.record(&level)?.holder;

        info.settled = true;
        store.set_level(&info);
        let mut open = store.open();
        if let Some(index) = open.levels.first_index_of(&level) {
            open.levels.remove(index);
            open.ticks -= info.opening_ticks;
        }
        store.set_open(&open);
        store.extend_level(&info);

        TokenClient::new(&env, &store.config().token).transfer(
            &env.current_contract_address(),
            &winner,
            &info.pot,
        );
        events::LevelSettled {
            level,
            winner: winner.clone(),
            pot: info.pot,
            refunded: winner == info.creator,
        }
        .publish(&env);
        Ok(winner)
    }

    // --- engine upgrades -------------------------------------------------

    /// Announce a new engine. It can be activated once the timelock has passed.
    /// A new proposal replaces the pending one and restarts the wait.
    pub fn propose_engine(env: Env, wasm_hash: BytesN<32>) -> PendingEngine {
        let store = Store::new(&env);
        let config = store.config();
        config.admin.require_auth();
        let pending = PendingEngine {
            activate_after: env.ledger().sequence() + config.timelock_ledgers,
            wasm_hash,
        };
        store.set_pending(&pending);
        store.extend_hub();
        events::EngineProposed {
            wasm_hash: pending.wasm_hash.clone(),
            activate_after: pending.activate_after,
        }
        .publish(&env);
        pending
    }

    /// Withdraw the pending engine.
    pub fn cancel_engine(env: Env) -> Result<(), Error> {
        let store = Store::new(&env);
        store.config().admin.require_auth();
        let pending = store.pending().ok_or(Error::NoPendingEngine)?;
        store.remove_pending();
        events::EngineCancelled {
            wasm_hash: pending.wasm_hash,
        }
        .publish(&env);
        Ok(())
    }

    /// Switch every level to the pending engine, if it keeps every promise.
    ///
    /// The shared tag is moved first, so each check below runs on the real
    /// level contract, with its real storage, on the new code. Every open level
    /// must still return the same level bytes, and its standing record must
    /// replay to the identical outcome. Afterwards every one must still take its
    /// code from the tag. One difference fails the transaction, and the tag moves
    /// back with it. Anyone may call this.
    pub fn activate_engine(env: Env) -> Result<u32, Error> {
        let store = Store::new(&env);
        let pending = store.pending().ok_or(Error::NoPendingEngine)?;
        if env.ledger().sequence() <= pending.activate_after {
            return Err(Error::TimelockActive);
        }
        env.executable_refs()
            .set(&engine_tag(&env), &pending.wasm_hash);

        let open = store.open().levels;
        for level in open.iter() {
            if !still_stands(&env, &store, &level)? {
                return Err(Error::EngineBreaksRecord);
            }
        }
        require_attached(&env, &open)?;

        store.remove_pending();
        store.extend_hub();
        store.extend_engine(&open);
        events::EngineActivated {
            wasm_hash: pending.wasm_hash,
            levels_checked: open.len(),
        }
        .publish(&env);
        Ok(open.len())
    }

    // --- reading ---------------------------------------------------------

    pub fn config(env: Env) -> Config {
        Store::new(&env).config()
    }

    /// The smallest pot for a level whose opening run takes `ticks`.
    pub fn min_pot(env: Env, ticks: u32) -> i128 {
        smallest_pot(&Store::new(&env).config(), ticks)
    }

    /// Wasm hash of the engine every level runs right now.
    pub fn engine(env: Env) -> BytesN<32> {
        current_engine(&env)
    }

    /// The proposed engine, if there is one.
    pub fn pending_engine(env: Env) -> Option<PendingEngine> {
        Store::new(&env).pending()
    }

    /// How many levels were ever created. Ids run from 0 to this minus 1.
    pub fn level_count(env: Env) -> u32 {
        Store::new(&env).level_count()
    }

    /// Levels in order of creation, from id `start`, at most `MAX_PAGE`.
    pub fn levels(env: Env, start: u32, limit: u32) -> Vec<LevelInfo> {
        let store = Store::new(&env);
        let end = start
            .saturating_add(limit.min(MAX_PAGE))
            .min(store.level_count());
        let mut page = vec![&env];
        for id in start..end {
            page.extend(store.level_by_id(id));
        }
        page
    }

    /// Levels whose pot has not been paid out.
    pub fn open_levels(env: Env) -> Vec<Address> {
        Store::new(&env).open().levels
    }

    pub fn level_info(env: Env, level: Address) -> Result<LevelInfo, Error> {
        Store::new(&env).level(&level)
    }

    /// The standing record, with the inputs that prove it.
    pub fn record(env: Env, level: Address) -> Result<Record, Error> {
        Store::new(&env).record(&level)
    }

    /// Replay a standing record on the engine in use right now and say whether
    /// it still holds. Works for settled levels too.
    pub fn verify_record(env: Env, level: Address) -> Result<bool, Error> {
        still_stands(&env, &Store::new(&env), &level)
    }
}

fn engine_tag(env: &Env) -> String {
    String::from_str(env, ENGINE_TAG)
}

fn current_engine(env: &Env) -> BytesN<32> {
    // The constructor always sets the tag.
    env.executable_refs().get(&engine_tag(env)).unwrap()
}

/// A level uses up one of the open slots and some of the open ticks. Its pot
/// must be at least the same share of `FULL_HUB_POT` as the larger of the two
/// shares, so filling the hub costs at least that much, whatever the mix.
fn smallest_pot(config: &Config, ticks: u32) -> i128 {
    let share = |used: u32, limit: u32| {
        let limit = i128::from(limit);
        (FULL_HUB_POT * i128::from(used) + limit - 1) / limit
    };
    share(1, config.max_open_levels).max(share(ticks, config.max_open_ticks))
}

/// Create the level contract. Its code is a reference to our engine tag.
fn deploy_level(env: &Env, id: u32, level: &Bytes) -> Address {
    let mut salt = [0u8; 32];
    salt[28..].copy_from_slice(&id.to_be_bytes());
    env.deployer().with_current_contract(salt).deploy_contract(
        ContractExecutable::ExternalRef(ContractExecutableRef {
            owner: env.current_contract_address(),
            tag: engine_tag(env),
        }),
        (level.clone(),),
    )
}

/// Would a call to this level run exactly `wasm_hash`?
fn runs(level: &Address, wasm_hash: &BytesN<32>) -> bool {
    level.executable() == Some(Executable::Wasm(wasm_hash.clone()))
}

/// Fail unless each of these levels takes its code from our tag.
///
/// An engine could make a level replace its own code. `executable` alone does
/// not show that: it resolves a reference, so a level that now names the
/// current engine directly looks the same as one that follows the tag. Moving
/// the tag tells them apart. We point it at another Wasm that is sure to exist,
/// the hub's own, look, point it back, and look again. No level code can run in
/// between, and only a level that follows our tag matches both times.
fn require_attached(env: &Env, levels: &Vec<Address>) -> Result<(), Error> {
    let engine = current_engine(env);
    let Some(Executable::Wasm(marker)) = env.current_contract_address().executable() else {
        return Err(Error::LevelDetached);
    };
    for wasm_hash in [marker, engine] {
        env.executable_refs().set(&engine_tag(env), &wasm_hash);
        if !levels.iter().all(|level| runs(&level, &wasm_hash)) {
            return Err(Error::LevelDetached);
        }
    }
    Ok(())
}

/// Ask a level to replay a run. Any failure in there is one error out here.
///
/// The level must be on the current engine when it is called, so an answer never
/// comes from code that has not been through `activate_engine`.
fn replay(env: &Env, level: &Address, inputs: &Bytes) -> Result<Outcome, Error> {
    if !runs(level, &current_engine(env)) {
        return Err(Error::LevelDetached);
    }
    match LevelClient::new(env, level).try_replay(inputs) {
        Ok(Ok(outcome)) => Ok(outcome),
        _ => Err(Error::ReplayFailed),
    }
}

/// Does the level still hold the same bytes, and does its record still replay
/// to the identical outcome?
fn still_stands(env: &Env, store: &Store, level: &Address) -> Result<bool, Error> {
    let info = store.level(level)?;
    let record = store.record(level)?;
    if !runs(level, &current_engine(env)) {
        return Err(Error::LevelDetached);
    }
    let Ok(Ok(data)) = LevelClient::new(env, level).try_data() else {
        return Ok(false);
    };
    let outcome = match replay(env, level, &record.inputs) {
        Err(Error::ReplayFailed) => return Ok(false),
        answer => answer?,
    };
    Ok(env.crypto().sha256(&data).to_bytes() == info.level_hash
        && outcome.cleared
        && outcome.ticks == record.ticks
        && outcome.state_hash == record.state_hash)
}

/// See `commit` for the layout. The XDR forms carry their own length and the
/// salt is fixed-size, so no two different runs encode to the same bytes.
fn commitment_hash(
    env: &Env,
    player: &Address,
    level: &Address,
    salt: &BytesN<32>,
    inputs: &Bytes,
) -> BytesN<32> {
    let mut message = Bytes::from_array(env, COMMIT_DOMAIN);
    message.append(&player.to_xdr(env));
    message.append(&level.to_xdr(env));
    message.append(salt.as_ref());
    message.append(inputs);
    env.crypto().sha256(&message).to_bytes()
}

#[cfg(test)]
mod test {
    use super::*;

    /// The same value is asserted for the client in tests/client.test.mjs.
    #[test]
    fn the_commitment_layout_is_fixed() {
        let env = Env::default();
        let address = |text: &str| Address::from_str(&env, text);
        let commitment = commitment_hash(
            &env,
            &address("GCSJL3V3RPIZDCTSK5SYAEHT7MBDZQ4HZV2NPFS4SIDFJMBEMGPPT6OU"),
            &address("CCTE5AEAX4COPR7XY3G47AYQTIPUWX5WJKPTDHZJJUMV5VILAD3GSKK7"),
            &BytesN::from_array(&env, &core::array::from_fn(|i| i as u8)),
            &Bytes::from_array(&env, &[2, 6, 250]),
        );
        let expected = soroban_sdk::bytesn!(
            &env,
            0xe17ecac16dfabf60e42096fb52ba2d6e3f5c6ab63d925ed11055b848c523a965
        );
        assert_eq!(commitment, expected);
    }
}
