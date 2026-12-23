//! Everything the hub stores, and how long it lives.

use crate::{engine_tag, Error};
use soroban_sdk::{contracttype, vec, Address, Bytes, BytesN, Env, Vec};

/// Ledgers in a day, at 5 seconds each.
pub const DAY: u32 = 17_280;
/// Whenever something is touched, it is kept alive at least this long...
const KEEP: u32 = 60 * DAY;
/// ...and it is only extended again once it has less than this left.
const KEEP_MIN: u32 = 45 * DAY;

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Config {
    /// May propose and cancel engines. Has no other power.
    pub admin: Address,
    /// Together these two bound the cost of `activate_engine`, which replays
    /// every open level in one transaction.
    pub max_open_levels: u32,
    pub max_open_ticks: u32,
    pub timelock_ledgers: u32,
    /// The token of every pot.
    pub token: Address,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PendingEngine {
    /// The engine can be activated in any later ledger than this one.
    pub activate_after: u32,
    pub wasm_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LevelInfo {
    pub address: Address,
    /// Last ledger in which a run can be committed.
    pub commit_deadline: u32,
    pub created: u32,
    pub creator: Address,
    /// Last ledger in which a run can be revealed.
    pub deadline: u32,
    pub id: u32,
    /// sha256 of the level bytes.
    pub level_hash: BytesN<32>,
    /// The creator's own time, the first one to beat.
    pub opening_ticks: u32,
    pub pot: i128,
    pub settled: bool,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Record {
    /// Ledger of the commitment; decides ties.
    pub committed: u32,
    pub holder: Address,
    pub inputs: Bytes,
    pub state_hash: u64,
    pub ticks: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Commitment {
    pub hash: BytesN<32>,
    pub ledger: u32,
}

/// The levels an upgrade has to check.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Open {
    pub levels: Vec<Address>,
    /// Sum of their opening times. Records only get shorter, so replaying all
    /// of them never takes more ticks than this.
    pub ticks: u32,
}

#[contracttype]
enum Key {
    // Instance storage.
    Config,
    Pending,
    Open,
    Count,
    // Persistent storage.
    Id(u32),
    Level(Address),
    Record(Address),
    // Temporary storage: player, level.
    Commitment(Address, Address),
}

pub struct Store<'a> {
    env: &'a Env,
}

impl<'a> Store<'a> {
    pub fn new(env: &'a Env) -> Self {
        Store { env }
    }

    pub fn config(&self) -> Config {
        // The constructor always writes it.
        self.env.storage().instance().get(&Key::Config).unwrap()
    }
    pub fn set_config(&self, config: &Config) {
        self.env.storage().instance().set(&Key::Config, config);
    }

    pub fn pending(&self) -> Option<PendingEngine> {
        self.env.storage().instance().get(&Key::Pending)
    }
    pub fn set_pending(&self, pending: &PendingEngine) {
        self.env.storage().instance().set(&Key::Pending, pending);
    }
    pub fn remove_pending(&self) {
        self.env.storage().instance().remove(&Key::Pending);
    }

    pub fn open(&self) -> Open {
        let none = || Open {
            levels: vec![self.env],
            ticks: 0,
        };
        self.env
            .storage()
            .instance()
            .get(&Key::Open)
            .unwrap_or_else(none)
    }
    pub fn set_open(&self, open: &Open) {
        self.env.storage().instance().set(&Key::Open, open);
    }

    pub fn level_count(&self) -> u32 {
        self.env.storage().instance().get(&Key::Count).unwrap_or(0)
    }
    /// Take the next level id.
    pub fn next_id(&self) -> u32 {
        let id = self.level_count();
        self.env.storage().instance().set(&Key::Count, &(id + 1));
        id
    }

    pub fn add_level(&self, info: &LevelInfo) {
        self.env
            .storage()
            .persistent()
            .set(&Key::Id(info.id), &info.address);
        self.set_level(info);
    }
    pub fn set_level(&self, info: &LevelInfo) {
        self.env
            .storage()
            .persistent()
            .set(&Key::Level(info.address.clone()), info);
    }
    pub fn level(&self, level: &Address) -> Result<LevelInfo, Error> {
        self.env
            .storage()
            .persistent()
            .get(&Key::Level(level.clone()))
            .ok_or(Error::UnknownLevel)
    }
    pub fn level_by_id(&self, id: u32) -> Option<LevelInfo> {
        let address: Address = self.env.storage().persistent().get(&Key::Id(id))?;
        self.level(&address).ok()
    }

    pub fn record(&self, level: &Address) -> Result<Record, Error> {
        self.env
            .storage()
            .persistent()
            .get(&Key::Record(level.clone()))
            .ok_or(Error::UnknownLevel)
    }
    pub fn set_record(&self, level: &Address, record: &Record) {
        self.env
            .storage()
            .persistent()
            .set(&Key::Record(level.clone()), record);
    }

    pub fn commitment(&self, player: &Address, level: &Address) -> Option<Commitment> {
        self.env
            .storage()
            .temporary()
            .get(&Key::Commitment(player.clone(), level.clone()))
    }
    /// Commitments are temporary entries that live until the deadline, so they
    /// clean themselves up.
    pub fn set_commitment(&self, player: &Address, info: &LevelInfo, commitment: &Commitment) {
        let key = Key::Commitment(player.clone(), info.address.clone());
        let storage = self.env.storage().temporary();
        storage.set(&key, commitment);
        let left = info.deadline - self.env.ledger().sequence();
        storage.extend_ttl(&key, left, left);
    }
    pub fn remove_commitment(&self, player: &Address, level: &Address) {
        self.env
            .storage()
            .temporary()
            .remove(&Key::Commitment(player.clone(), level.clone()));
    }

    /// Keep the hub, its code and the engine tag alive.
    pub fn extend_hub(&self) {
        self.env.storage().instance().extend_ttl(KEEP_MIN, KEEP);
        self.env
            .executable_refs()
            .extend_ttl(&engine_tag(self.env), KEEP_MIN, KEEP);
    }

    /// Keep the engine's code alive. It is reached through a level that runs it;
    /// without one, creating the next level does the same.
    pub fn extend_engine(&self, open: &Vec<Address>) {
        if let Some(level) = open.first() {
            self.env
                .deployer()
                .extend_ttl_for_code(level, KEEP_MIN, KEEP);
        }
    }

    /// Keep everything one level needs alive. `KEEP_MIN` is 15 days longer than
    /// the longest bounty, so an open level can never expire.
    pub fn extend_level(&self, info: &LevelInfo) {
        self.extend_hub();
        let storage = self.env.storage().persistent();
        for key in [
            Key::Id(info.id),
            Key::Level(info.address.clone()),
            Key::Record(info.address.clone()),
        ] {
            storage.extend_ttl(&key, KEEP_MIN, KEEP);
        }
        // Covers the level instance, the engine tag and the engine's code.
        self.env
            .deployer()
            .extend_ttl(info.address.clone(), KEEP_MIN, KEEP);
    }
}
