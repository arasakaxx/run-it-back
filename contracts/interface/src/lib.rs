//! The boundary between the hub and the level contracts.
//!
//! The hub is fixed forever; the code behind this interface can be upgraded.
//! An engine upgrade must keep these functions and types exactly as they are.
#![no_std]

use soroban_sdk::{contractclient, contracterror, contracttype, Bytes, Env};

/// Result of replaying a run. Mirrors `run_it_back_engine::Outcome`.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Outcome {
    /// The goal was reached with every star collected.
    pub cleared: bool,
    /// 0 none, 1 spike, 2 hazard, 3 fall.
    pub death: u32,
    /// Rolling hash of the whole simulation state after every tick.
    pub state_hash: u64,
    /// Ticks simulated: the finishing time if `cleared`. 60 ticks per second.
    pub ticks: u32,
}

/// Refused level or input bytes. Same numbers as `run_it_back_engine::Error`.
#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum LevelError {
    LevelLength = 1,
    LevelVersion = 2,
    LevelSize = 3,
    BadHazard = 4,
    BadName = 5,
    BadTile = 6,
    SpawnCount = 7,
    NoGoal = 8,
    TooManyStars = 9,
    NoInputs = 10,
    InputsTooLong = 11,
}

#[contractclient(name = "LevelClient")]
pub trait LevelInterface {
    /// The level, in the format of SPEC.md section 2.
    fn data(env: Env) -> Bytes;
    /// Replay an input log on this level.
    fn replay(env: Env, inputs: Bytes) -> Result<Outcome, LevelError>;
    /// Replay an input log on any level, without touching storage.
    fn replay_with(env: Env, level: Bytes, inputs: Bytes) -> Result<Outcome, LevelError>;
    /// Version of the engine this contract is running right now.
    fn engine_version(env: Env) -> u32;
}
