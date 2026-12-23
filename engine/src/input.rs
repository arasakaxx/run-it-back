//! The input log: what a player held on each tick, run-length encoded.
//!
//! Each byte is one run: the low 3 bits are the buttons, the high 5 bits are
//! the number of ticks they were held, minus one (so 1 to 32 ticks).

use crate::constants::MAX_TICKS;
use crate::Error;

/// Button bits.
pub const LEFT: u8 = 1;
pub const RIGHT: u8 = 2;
pub const JUMP: u8 = 4;
pub const BUTTONS: u8 = LEFT | RIGHT | JUMP;

/// Longest useful log: one byte per tick.
pub const MAX_INPUT_BYTES: usize = MAX_TICKS as usize;
/// Longest run a single byte can hold.
pub const MAX_RUN: u32 = 32;

/// Split one log byte into its buttons and its length in ticks.
#[inline]
pub fn decode(byte: u8) -> (u8, u32) {
    (byte & BUTTONS, u32::from(byte >> 3).wrapping_add(1))
}

/// Check a log and return how many ticks it covers.
pub fn check(inputs: &[u8]) -> Result<u32, Error> {
    if inputs.is_empty() {
        return Err(Error::NoInputs);
    }
    if inputs.len() > MAX_INPUT_BYTES {
        return Err(Error::InputsTooLong);
    }
    let ticks = inputs
        .iter()
        .fold(0u32, |sum, &byte| sum.wrapping_add(decode(byte).1));
    if ticks > MAX_TICKS {
        return Err(Error::InputsTooLong);
    }
    Ok(ticks)
}
