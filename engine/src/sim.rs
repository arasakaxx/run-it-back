//! One tick of the simulation. The order of the phases below is normative; it
//! is the same order as SPEC.md section 4.

use crate::constants::*;
use crate::input::{JUMP, LEFT, RIGHT};
use crate::level::{tile, Level};
use crate::Outcome;

/// What killed the player.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Death {
    None = 0,
    Spike = 1,
    Hazard = 2,
    Fall = 3,
}

/// Whether the run is still going.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Status {
    Running = 0,
    Cleared = 1,
    Dead = 2,
    TimedOut = 3,
}

/// Bits of [`State::flags`].
pub mod flag {
    /// Standing on something at the end of the tick.
    pub const GROUNDED: u8 = 1;
    /// Jump was held on the previous tick.
    pub const JUMP_HELD: u8 = 2;
    /// Rising from a jump that releasing the button can still cut short.
    pub const CUTTABLE: u8 = 4;
    /// Last horizontal button was left. For drawing only, but part of the hash.
    pub const FACING_LEFT: u8 = 8;
}

/// The complete mutable state of a run.
///
/// Plain integers with a fixed C layout, so that the browser can read it and
/// copy it (for rewinding or searching) straight out of Wasm memory. Every bit
/// pattern is valid. SPEC.md section 6 lists the offsets.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub struct State {
    /// Rolling hash of the state after every tick so far.
    pub hash: u64,
    /// Left edge of the hitbox.
    pub x: i32,
    /// Top edge of the hitbox. Down is positive.
    pub y: i32,
    pub vx: i32,
    pub vy: i32,
    /// Ticks simulated so far.
    pub tick: u32,
    /// Bit mask of collected stars.
    pub stars: u8,
    /// Ticks left in which a jump off the ledge still works.
    pub coyote: u8,
    /// Ticks left in which a remembered jump press still works.
    pub buffer: u8,
    /// See [`flag`].
    pub flags: u8,
    /// A [`Status`] as a number.
    pub status: u8,
    /// A [`Death`] as a number.
    pub death: u8,
    /// Always zero.
    pub reserved: [u8; 6],
}

/// Starting value of the rolling hash ("RUNBACK1" in ASCII).
const HASH_SEED: u64 = 0x5255_4e42_4143_4b31;
/// Odd multiplier, so each mixing step is a bijection.
const HASH_MULTIPLIER: u64 = 0x9e37_79b9_7f4a_7c15;

#[inline]
fn mix(hash: u64, word: u64) -> u64 {
    (hash ^ word).wrapping_mul(HASH_MULTIPLIER).rotate_left(29)
}

/// Two 32-bit halves as one hash word.
#[inline]
fn pack(low: i32, high: i32) -> u64 {
    u64::from(low as u32) | u64::from(high as u32).wrapping_shl(32)
}

/// Move `value` towards `target` by at most `amount`.
#[inline]
fn approach(value: i32, target: i32, amount: i32) -> i32 {
    if value < target {
        value.wrapping_add(amount).min(target)
    } else {
        value.wrapping_sub(amount).max(target)
    }
}

/// Tile index containing a coordinate.
#[inline]
fn cell(coordinate: i32) -> i32 {
    coordinate >> TILE_SHIFT
}

/// Coordinate of the low edge of a tile.
#[inline]
fn edge(cell: i32) -> i32 {
    cell.wrapping_mul(TILE)
}

/// Index of the last tile touched by a span of `size` starting at `start`.
#[inline]
fn last_cell(start: i32, size: i32) -> i32 {
    cell(start.wrapping_add(size).wrapping_sub(1))
}

impl State {
    /// The state before the first tick: standing in the spawn tile, centred,
    /// feet on its bottom edge.
    pub fn new(level: &Level) -> Self {
        let (col, row) = level.spawn();
        State {
            hash: HASH_SEED,
            x: edge(col as i32).wrapping_add(TILE.wrapping_sub(PLAYER_W) >> 1),
            y: edge(row as i32).wrapping_add(TILE.wrapping_sub(PLAYER_H)),
            vx: 0,
            vy: 0,
            tick: 0,
            stars: 0,
            coyote: 0,
            buffer: 0,
            flags: 0,
            status: Status::Running as u8,
            death: Death::None as u8,
            reserved: [0; 6],
        }
    }

    #[inline]
    pub fn status(&self) -> Status {
        match self.status {
            0 => Status::Running,
            1 => Status::Cleared,
            2 => Status::Dead,
            _ => Status::TimedOut,
        }
    }

    pub fn death(&self) -> Death {
        match self.death {
            1 => Death::Spike,
            2 => Death::Hazard,
            3 => Death::Fall,
            _ => Death::None,
        }
    }

    pub fn outcome(&self) -> Outcome {
        Outcome {
            cleared: self.status() == Status::Cleared,
            ticks: self.tick,
            death: self.death(),
            state_hash: self.hash,
        }
    }

    #[inline]
    fn has(&self, bit: u8) -> bool {
        self.flags & bit != 0
    }

    #[inline]
    fn put(&mut self, bit: u8, on: bool) {
        self.flags = if on {
            self.flags | bit
        } else {
            self.flags & !bit
        };
    }

    /// Phase 1: horizontal speed from the direction buttons.
    #[inline]
    fn steer(&mut self, buttons: u8) {
        let grounded = self.has(flag::GROUNDED);
        let direction = match buttons & (LEFT | RIGHT) {
            LEFT => -1i32,
            RIGHT => 1,
            _ => 0, // neither, or both
        };
        if direction != 0 {
            self.put(flag::FACING_LEFT, direction < 0);
        }
        let turning = self.vx.signum().wrapping_mul(direction) < 0;
        let rate = match (grounded, direction == 0, turning) {
            (true, true, _) => GROUND_FRICTION,
            (true, false, true) => GROUND_TURN,
            (true, false, false) => GROUND_ACCEL,
            (false, true, _) => AIR_FRICTION,
            (false, false, true) => AIR_TURN,
            (false, false, false) => AIR_ACCEL,
        };
        self.vx = approach(self.vx, direction.wrapping_mul(RUN_MAX), rate);
    }

    /// Phase 2: jump buffering, coyote time, take-off and early release.
    #[inline]
    fn jump(&mut self, buttons: u8) {
        let held = buttons & JUMP != 0;
        self.buffer = if held && !self.has(flag::JUMP_HELD) {
            JUMP_BUFFER_TICKS
        } else {
            self.buffer.saturating_sub(1)
        };
        self.put(flag::JUMP_HELD, held);

        if self.buffer > 0 && self.coyote > 0 {
            self.vy = JUMP_SPEED.wrapping_neg();
            self.buffer = 0;
            self.coyote = 0;
            self.put(flag::CUTTABLE, true);
        } else if self.has(flag::CUTTABLE) {
            if self.vy >= 0 {
                self.put(flag::CUTTABLE, false);
            } else if !held {
                self.vy = self.vy.wrapping_div(2);
                self.put(flag::CUTTABLE, false);
            }
        }
    }

    /// Phase 3: gravity and terminal speed.
    #[inline]
    fn fall(&mut self) {
        let hanging = self.has(flag::CUTTABLE) && self.vy.wrapping_abs() < APEX_SPEED;
        let gravity = if hanging {
            GRAVITY_APEX
        } else if self.vy < 0 {
            GRAVITY_RISE
        } else {
            GRAVITY_FALL
        };
        self.vy = self.vy.wrapping_add(gravity).min(FALL_MAX);
    }

    /// Phase 4: move horizontally and stop at solid tiles.
    #[inline]
    fn move_x(&mut self, level: &Level) {
        if self.vx == 0 {
            return;
        }
        let x = self.x.wrapping_add(self.vx);
        let col = if self.vx > 0 {
            last_cell(x, PLAYER_W)
        } else {
            cell(x)
        };
        let (top, bottom) = (cell(self.y), last_cell(self.y, PLAYER_H));
        let blocked = level.tile(col, top) == tile::SOLID
            || (bottom != top && level.tile(col, bottom) == tile::SOLID);
        self.x = if !blocked {
            x
        } else if self.vx > 0 {
            edge(col).wrapping_sub(PLAYER_W)
        } else {
            edge(col.wrapping_add(1))
        };
        if blocked {
            self.vx = 0;
        }
    }

    /// Phase 5: move vertically; land, bump the ceiling or slide around its corner.
    #[inline]
    fn move_y(&mut self, level: &Level) {
        let y = self.y.wrapping_add(self.vy);
        let (left, right) = (cell(self.x), last_cell(self.x, PLAYER_W));
        let mut grounded = false;

        if self.vy >= 0 {
            let row = last_cell(y, PLAYER_H);
            let floor = edge(row);
            // A one-way platform only catches feet that started above it.
            let from_above = self.y.wrapping_add(PLAYER_H) <= floor;
            let holds = |col: i32| match level.tile(col, row) {
                tile::SOLID => true,
                tile::ONE_WAY => from_above,
                _ => false,
            };
            if holds(left) || (right != left && holds(right)) {
                self.y = floor.wrapping_sub(PLAYER_H);
                self.vy = 0;
                grounded = true;
            } else {
                self.y = y;
            }
        } else {
            let row = cell(y);
            let hit_left = level.tile(left, row) == tile::SOLID;
            let hit_right = right != left && level.tile(right, row) == tile::SOLID;
            // Sliding only ever moves the player inside a column they already
            // occupied, so it cannot push them into a wall.
            let clear_right = edge(right);
            let clear_left = edge(right).wrapping_sub(PLAYER_W);
            if !hit_left && !hit_right {
                self.y = y;
            } else if hit_left
                && !hit_right
                && right != left
                && self.vx >= 0
                && clear_right.wrapping_sub(self.x) <= CORNER_NUDGE
            {
                self.x = clear_right;
                self.y = y;
            } else if hit_right
                && !hit_left
                && self.vx <= 0
                && self.x.wrapping_sub(clear_left) <= CORNER_NUDGE
            {
                self.x = clear_left;
                self.y = y;
            } else {
                self.y = edge(row.wrapping_add(1));
                self.vy = 0;
            }
        }

        self.put(flag::GROUNDED, grounded);
        self.coyote = if grounded {
            COYOTE_TICKS
        } else {
            self.coyote.saturating_sub(1)
        };
    }

    /// Phase 6: everything the hitbox now touches. Returns `true` on a goal tile.
    #[inline]
    fn touch(&mut self, level: &Level) -> bool {
        let (left, right) = (cell(self.x), last_cell(self.x, PLAYER_W));
        let (top, bottom) = (cell(self.y), last_cell(self.y, PLAYER_H));
        let feet = self.y.wrapping_add(PLAYER_H);
        let mut goal = false;
        let mut spring = false;

        let mut row = top;
        while row <= bottom {
            let mut col = left;
            while col <= right {
                match level.tile(col, row) {
                    tile::SPIKE => {
                        let (x, y) = (edge(col), edge(row));
                        let far = TILE.wrapping_sub(SPIKE_INSET);
                        if self.x < x.wrapping_add(far)
                            && self.x.wrapping_add(PLAYER_W) > x.wrapping_add(SPIKE_INSET)
                            && self.y < y.wrapping_add(far)
                            && feet > y.wrapping_add(SPIKE_INSET)
                        {
                            self.death = Death::Spike as u8;
                        }
                    }
                    tile::GOAL => goal = true,
                    tile::STAR => self.stars |= level.star_bit(col, row),
                    tile::SPRING => {
                        spring |= self.vy >= 0 && feet > edge(row).wrapping_add(SPRING_DEPTH)
                    }
                    _ => {}
                }
                col = col.wrapping_add(1);
            }
            row = row.wrapping_add(1);
        }

        if spring {
            self.vy = SPRING_SPEED.wrapping_neg();
            self.coyote = 0;
            self.put(flag::GROUNDED | flag::CUTTABLE, false);
        }
        goal
    }

    /// Phase 7: moving hazards.
    #[inline]
    fn meet_hazards(&mut self, level: &Level) {
        let centre_x = self.x.wrapping_add(PLAYER_W >> 1);
        let centre_y = self.y.wrapping_add(PLAYER_H >> 1);
        let reach_x = (PLAYER_W >> 1).wrapping_add(HAZARD_HALF);
        let reach_y = (PLAYER_H >> 1).wrapping_add(HAZARD_HALF);
        for hazard in level.hazards() {
            let (x, y) = hazard.position(self.tick);
            if centre_x.wrapping_sub(x).wrapping_abs() < reach_x
                && centre_y.wrapping_sub(y).wrapping_abs() < reach_y
            {
                self.death = Death::Hazard as u8;
            }
        }
    }

    /// Phase 8: decide whether the run ends. Death beats reaching the goal.
    #[inline]
    fn judge(&mut self, level: &Level, on_goal: bool) -> Status {
        if self.y >= edge(level.height() as i32) {
            self.death = Death::Fall as u8;
        }
        let status = if self.death != Death::None as u8 {
            Status::Dead
        } else if on_goal && self.stars == level.all_stars() {
            Status::Cleared
        } else if self.tick >= MAX_TICKS {
            Status::TimedOut
        } else {
            Status::Running
        };
        self.status = status as u8;
        status
    }

    /// Phase 9: fold the whole state into the rolling hash.
    #[inline]
    fn seal(&mut self) {
        let small = u64::from(u32::from_le_bytes([
            self.stars,
            self.coyote,
            self.buffer,
            self.flags,
        ]));
        let end = u64::from(u16::from_le_bytes([self.status, self.death]));
        let mut hash = mix(self.hash, pack(self.x, self.y));
        hash = mix(hash, pack(self.vx, self.vy));
        self.hash = mix(hash, small | end.wrapping_shl(32));
    }
}

/// Advance the run by one tick with `buttons` held. Does nothing once the run
/// has ended.
#[inline]
pub fn step(level: &Level, state: &mut State, buttons: u8) -> Status {
    if state.status != Status::Running as u8 {
        return state.status();
    }
    state.tick = state.tick.wrapping_add(1);
    state.steer(buttons);
    state.jump(buttons);
    state.fall();
    state.move_x(level);
    state.move_y(level);
    let on_goal = state.touch(level);
    state.meet_hazards(level);
    let status = state.judge(level, on_goal);
    state.seal();
    status
}
