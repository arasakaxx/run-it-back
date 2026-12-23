//! Every number that decides how the game feels, in one place.
//!
//! Units: positions are in subpixels (1/256 px), velocities in subpixels per
//! tick, accelerations in subpixels per tick per tick. There are 60 ticks per
//! second. Changing anything here is an engine change: standing records may
//! stop replaying, and the hub's upgrade gate exists to refuse exactly that.

/// Subpixels in one pixel.
pub const SUBPIXEL: i32 = 256;
/// log2 of the tile size in subpixels; `coordinate >> TILE_SHIFT` is a tile index.
pub const TILE_SHIFT: u32 = 12;
/// A tile is 16 px.
pub const TILE: i32 = 1 << TILE_SHIFT;

/// Ticks in one second of play.
pub const TICKS_PER_SECOND: u32 = 60;
/// Longest run, in ticks (60 seconds).
pub const MAX_TICKS: u32 = 3_600;

/// Player hitbox width: 10 px. Must stay at or below one tile.
pub const PLAYER_W: i32 = 10 * SUBPIXEL;
/// Player hitbox height: 14 px. Must stay at or below one tile.
pub const PLAYER_H: i32 = 14 * SUBPIXEL;

/// Top running speed: 2.5 px/tick (9.4 tiles per second).
pub const RUN_MAX: i32 = 640;
/// Ground acceleration while holding the direction of travel.
pub const GROUND_ACCEL: i32 = 64;
/// Ground acceleration while holding against the direction of travel.
pub const GROUND_TURN: i32 = 160;
/// Ground deceleration with no direction held.
pub const GROUND_FRICTION: i32 = 96;
/// Air acceleration while holding the direction of travel.
pub const AIR_ACCEL: i32 = 48;
/// Air acceleration while holding against the direction of travel.
pub const AIR_TURN: i32 = 96;
/// Air deceleration with no direction held.
pub const AIR_FRICTION: i32 = 24;

/// Launch speed of a jump. Held to the top it rises about 3.3 tiles.
pub const JUMP_SPEED: i32 = 1_312;
/// Launch speed of a spring. Not affected by releasing jump.
pub const SPRING_SPEED: i32 = 2_048;
/// Gravity while moving up.
#[cfg(not(feature = "fixture-bad-physics"))]
pub const GRAVITY_RISE: i32 = 64;
/// Deliberately different gravity for the "bad engine" test fixture.
#[cfg(feature = "fixture-bad-physics")]
pub const GRAVITY_RISE: i32 = 60;
/// Gravity near the top of a held jump, for a little hang time.
pub const GRAVITY_APEX: i32 = 32;
/// `|vy|` below which `GRAVITY_APEX` applies.
pub const APEX_SPEED: i32 = 128;
/// Gravity while moving down.
pub const GRAVITY_FALL: i32 = 80;
/// Terminal fall speed: 6 px/tick, well under a tile, so nothing tunnels.
pub const FALL_MAX: i32 = 1_536;

/// Ticks after leaving the ground in which a jump still works.
pub const COYOTE_TICKS: u8 = 6;
/// Ticks for which a jump press is remembered, counting the tick of the press.
pub const JUMP_BUFFER_TICKS: u8 = 6;
/// A rising player who clips a ceiling corner by at most this much is slid
/// around it instead of being stopped: 4 px.
pub const CORNER_NUDGE: i32 = 4 * SUBPIXEL;

/// Spikes kill only inside this inset from every edge of their tile: 4 px.
pub const SPIKE_INSET: i32 = 4 * SUBPIXEL;
/// A spring fires when the player's feet are below this depth in its tile: 8 px.
pub const SPRING_DEPTH: i32 = 8 * SUBPIXEL;
/// Half the side of a moving hazard's square hitbox: 6 px.
pub const HAZARD_HALF: i32 = 6 * SUBPIXEL;
/// Hazard waypoints are given in half tiles: 8 px.
pub const HAZARD_UNIT: i32 = TILE / 2;
