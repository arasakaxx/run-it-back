//! One published level.
//!
//! Every level is its own contract instance, but none of them owns its code:
//! they are deployed with a CAP-85 external reference to the hub's `engine`
//! tag, so they all run whichever engine the hub currently points at. This
//! contract holds no money and no permissions; it only answers questions.
#![no_std]

use run_it_back_engine::{self as engine, input::MAX_INPUT_BYTES, level::MAX_LEVEL_BYTES};
use run_it_back_interface::{LevelError, LevelInterface, Outcome};
use soroban_sdk::{contract, contractimpl, contracttype, Bytes, Env};

/// Bumped with every engine release.
pub const ENGINE_VERSION: u32 = if cfg!(feature = "engine-v2") { 2 } else { 1 };

/// Storage keys. Part of the upgrade contract: a future engine must keep
/// reading the level from here, and the hub's gate checks that it does.
#[contracttype]
pub enum Key {
    Level,
}

#[contract]
pub struct Level;

#[contractimpl]
impl Level {
    /// Store the level. Fails unless it is valid.
    pub fn __constructor(env: Env, level: Bytes) -> Result<(), LevelError> {
        let mut buffer = [0u8; MAX_LEVEL_BYTES];
        engine::validate(read(&level, &mut buffer).ok_or(LevelError::LevelLength)?)
            .map_err(level_error)?;
        env.storage().instance().set(&Key::Level, &level);
        Ok(())
    }
}

#[contractimpl]
impl LevelInterface for Level {
    fn data(env: Env) -> Bytes {
        stored_level(&env)
    }

    fn replay(env: Env, inputs: Bytes) -> Result<Outcome, LevelError> {
        run(&stored_level(&env), &inputs)
    }

    fn replay_with(_env: Env, level: Bytes, inputs: Bytes) -> Result<Outcome, LevelError> {
        run(&level, &inputs)
    }

    fn engine_version(_env: Env) -> u32 {
        ENGINE_VERSION
    }
}

fn stored_level(env: &Env) -> Bytes {
    // The constructor always writes it.
    env.storage().instance().get(&Key::Level).unwrap()
}

fn run(level: &Bytes, inputs: &Bytes) -> Result<Outcome, LevelError> {
    let mut level_buffer = [0u8; MAX_LEVEL_BYTES];
    let mut input_buffer = [0u8; MAX_INPUT_BYTES];
    let level = read(level, &mut level_buffer).ok_or(LevelError::LevelLength)?;
    let inputs = read(inputs, &mut input_buffer).ok_or(LevelError::InputsTooLong)?;
    let outcome = engine::replay(level, inputs).map_err(level_error)?;
    Ok(Outcome {
        cleared: outcome.cleared,
        death: outcome.death as u32,
        state_hash: outcome.state_hash,
        ticks: outcome.ticks,
    })
}

/// Copy host bytes into a fixed buffer; `None` if they do not fit.
fn read<'a>(bytes: &Bytes, buffer: &'a mut [u8]) -> Option<&'a [u8]> {
    let target = buffer.get_mut(..bytes.len() as usize)?;
    bytes.copy_into_slice(target);
    Some(target)
}

fn level_error(error: engine::Error) -> LevelError {
    match error {
        engine::Error::LevelLength => LevelError::LevelLength,
        engine::Error::LevelVersion => LevelError::LevelVersion,
        engine::Error::LevelSize => LevelError::LevelSize,
        engine::Error::BadHazard => LevelError::BadHazard,
        engine::Error::BadName => LevelError::BadName,
        engine::Error::BadTile => LevelError::BadTile,
        engine::Error::SpawnCount => LevelError::SpawnCount,
        engine::Error::NoGoal => LevelError::NoGoal,
        engine::Error::TooManyStars => LevelError::TooManyStars,
        engine::Error::NoInputs => LevelError::NoInputs,
        engine::Error::InputsTooLong => LevelError::InputsTooLong,
    }
}
