//! Run It Back engine: a deterministic platformer simulation.
//!
//! The same crate runs in three places: natively in tests, as a small Wasm
//! module in the browser, and inside a Soroban contract that replays runs. All
//! three must agree bit for bit, so the engine uses integers only, never
//! allocates, never panics, and does all arithmetic with explicit overflow
//! behaviour (enforced by the lints below). SPEC.md is the normative text.
//!
//! ```
//! use run_it_back_engine::{replay, input::RIGHT, level::tile};
//!
//! // A 4x4 room: spawn, a gap, the goal, and a floor.
//! let mut level = vec![1u8, 4, 4, 0, 0];
//! level.extend([0; 8]);
//! level.extend([tile::SPAWN, 0, 0, tile::GOAL]);
//! level.extend([tile::SOLID; 4]);
//!
//! let hold_right_32_ticks = RIGHT | 31 << 3;
//! let outcome = replay(&level, &[hold_right_32_ticks]).unwrap();
//! assert!(outcome.cleared);
//! ```
#![no_std]
#![forbid(unsafe_code)]
#![deny(
    clippy::arithmetic_side_effects,
    clippy::indexing_slicing,
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    clippy::float_arithmetic
)]

pub mod constants;
pub mod input;
pub mod level;
pub mod sim;

pub use level::Level;
pub use sim::{flag, step, Death, State, Status};

/// Why a level or an input log was refused. The numbers are part of the format
/// and are shared by the contract and the browser wrapper.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Error {
    /// The bytes are shorter or longer than the header says.
    LevelLength = 1,
    /// Unknown format version.
    LevelVersion = 2,
    /// Width or height out of range.
    LevelSize = 3,
    /// Too many hazards, or a waypoint, period or phase out of range.
    BadHazard = 4,
    /// Name too long or not printable ASCII.
    BadName = 5,
    /// Unknown tile code.
    BadTile = 6,
    /// The level must have exactly one spawn.
    SpawnCount = 7,
    /// The level needs at least one goal.
    NoGoal = 8,
    /// More than eight stars.
    TooManyStars = 9,
    /// The input log is empty.
    NoInputs = 10,
    /// The input log covers more than `MAX_TICKS` ticks.
    InputsTooLong = 11,
}

/// The result of replaying a run.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Outcome {
    /// The goal was reached with every star collected.
    pub cleared: bool,
    /// Ticks simulated: the finishing time if `cleared`.
    pub ticks: u32,
    /// How the player died, if they did.
    pub death: Death,
    /// Rolling hash of the full state after every tick.
    pub state_hash: u64,
}

/// Check a level without playing it.
pub fn validate(level: &[u8]) -> Result<(), Error> {
    Level::parse(level).map(|_| ())
}

/// Play an input log on a level from the start.
///
/// Stops at the first tick that ends the run (clear, death or time out) and
/// ignores any input after it. A log that runs out first is a valid run that
/// did not clear.
pub fn replay(level: &[u8], inputs: &[u8]) -> Result<Outcome, Error> {
    let level = Level::parse(level)?;
    input::check(inputs)?;
    let mut state = State::new(&level);
    let mut runs = inputs.iter();
    let (mut buttons, mut left) = (0, 0);
    // One flat loop: re-entering a nested one costs more than a tick on-chain.
    loop {
        if left == 0 {
            let Some(&byte) = runs.next() else { break };
            (buttons, left) = input::decode(byte);
        }
        left = left.wrapping_sub(1);
        if step(&level, &mut state, buttons) != Status::Running {
            break;
        }
    }
    Ok(state.outcome())
}
