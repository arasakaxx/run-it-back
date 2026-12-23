//! The binary level format and its strict validation. See SPEC.md section 2.

use crate::constants::{HAZARD_UNIT, MAX_TICKS};
use crate::Error;

/// The only level format this engine accepts.
pub const LEVEL_VERSION: u8 = 1;
pub const MIN_WIDTH: usize = 4;
pub const MAX_WIDTH: usize = 96;
pub const MIN_HEIGHT: usize = 4;
pub const MAX_HEIGHT: usize = 24;
pub const MAX_HAZARDS: usize = 8;
pub const MAX_STARS: usize = 8;
pub const MAX_NAME: usize = 24;
pub const HEADER_BYTES: usize = 5;
pub const HAZARD_BYTES: usize = 8;
/// Size of the largest valid level.
pub const MAX_LEVEL_BYTES: usize =
    HEADER_BYTES + MAX_NAME + MAX_HAZARDS * HAZARD_BYTES + MAX_WIDTH * MAX_HEIGHT;

/// Tile codes, one byte per tile.
pub mod tile {
    pub const EMPTY: u8 = 0;
    pub const SOLID: u8 = 1;
    pub const SPIKE: u8 = 2;
    pub const GOAL: u8 = 3;
    pub const SPAWN: u8 = 4;
    pub const ONE_WAY: u8 = 5;
    pub const SPRING: u8 = 6;
    pub const STAR: u8 = 7;
    /// Largest valid tile code.
    pub const LAST: u8 = STAR;
}

/// A hazard that moves in a straight line from A to B and back.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Hazard {
    ax: i32,
    ay: i32,
    dx: i32,
    dy: i32,
    period: u32,
    half: i32,
    phase: u32,
}

impl Hazard {
    /// Centre of the hazard, in subpixels, at `tick`. A pure function of the tick.
    #[inline]
    pub fn position(&self, tick: u32) -> (i32, i32) {
        let t = tick
            .wrapping_add(self.phase)
            .checked_rem(self.period)
            .unwrap_or(0) as i32;
        let up = if t <= self.half {
            t
        } else {
            (self.period as i32).wrapping_sub(t)
        };
        let along = |start: i32, delta: i32| {
            start.wrapping_add(delta.wrapping_mul(up).checked_div(self.half).unwrap_or(0))
        };
        (along(self.ax, self.dx), along(self.ay, self.dy))
    }

    fn parse(bytes: &[u8], width: usize, height: usize) -> Result<Self, Error> {
        let &[ax, ay, bx, by, p0, p1, f0, f1] = bytes else {
            return Err(Error::LevelLength);
        };
        let in_x = |v: u8| usize::from(v) <= width.wrapping_mul(2);
        let in_y = |v: u8| usize::from(v) <= height.wrapping_mul(2);
        let period = u32::from(u16::from_le_bytes([p0, p1]));
        let phase = u32::from(u16::from_le_bytes([f0, f1]));
        let period_ok = (2..=MAX_TICKS).contains(&period) && period & 1 == 0;
        if !(in_x(ax) && in_x(bx) && in_y(ay) && in_y(by) && period_ok && phase < period) {
            return Err(Error::BadHazard);
        }
        let unit = |v: u8| i32::from(v).wrapping_mul(HAZARD_UNIT);
        Ok(Hazard {
            ax: unit(ax),
            ay: unit(ay),
            dx: unit(bx).wrapping_sub(unit(ax)),
            dy: unit(by).wrapping_sub(unit(ay)),
            period,
            half: (period >> 1) as i32,
            phase,
        })
    }
}

/// A validated level. The only way to get one is [`Level::parse`], so holding a
/// `Level` means every rule in SPEC.md section 2 has been checked.
#[derive(Clone, Copy, Debug)]
pub struct Level<'a> {
    width: usize,
    height: usize,
    name: &'a [u8],
    tiles: &'a [u8],
    hazards: [Hazard; MAX_HAZARDS],
    hazard_count: usize,
    /// Tile indices of the stars, in reading order.
    stars: [u16; MAX_STARS],
    star_count: usize,
    spawn: usize,
}

impl<'a> Level<'a> {
    /// Parse and validate. Never panics, whatever the bytes are.
    pub fn parse(bytes: &'a [u8]) -> Result<Self, Error> {
        let (header, rest) = bytes
            .split_at_checked(HEADER_BYTES)
            .ok_or(Error::LevelLength)?;
        let &[version, w, h, hazard_count, name_len] = header else {
            return Err(Error::LevelLength);
        };
        if version != LEVEL_VERSION {
            return Err(Error::LevelVersion);
        }
        let (width, height) = (usize::from(w), usize::from(h));
        if !(MIN_WIDTH..=MAX_WIDTH).contains(&width) || !(MIN_HEIGHT..=MAX_HEIGHT).contains(&height)
        {
            return Err(Error::LevelSize);
        }
        let (hazard_count, name_len) = (usize::from(hazard_count), usize::from(name_len));
        if hazard_count > MAX_HAZARDS {
            return Err(Error::BadHazard);
        }
        if name_len > MAX_NAME {
            return Err(Error::BadName);
        }

        let (name, rest) = rest.split_at_checked(name_len).ok_or(Error::LevelLength)?;
        if !name.iter().all(|c| (0x20..=0x7e).contains(c)) {
            return Err(Error::BadName);
        }
        let (hazard_bytes, tiles) = rest
            .split_at_checked(hazard_count.wrapping_mul(HAZARD_BYTES))
            .ok_or(Error::LevelLength)?;
        if tiles.len() != width.wrapping_mul(height) {
            return Err(Error::LevelLength);
        }

        let mut hazards = [Hazard::default(); MAX_HAZARDS];
        for (slot, raw) in hazards
            .iter_mut()
            .zip(hazard_bytes.chunks_exact(HAZARD_BYTES))
        {
            *slot = Hazard::parse(raw, width, height)?;
        }

        let mut stars = [0u16; MAX_STARS];
        let mut star_count = 0usize;
        let mut spawn = None;
        let mut has_goal = false;
        for (index, &code) in tiles.iter().enumerate() {
            match code {
                tile::EMPTY | tile::SOLID | tile::SPIKE | tile::ONE_WAY | tile::SPRING => {}
                tile::GOAL => has_goal = true,
                tile::SPAWN if spawn.is_some() => return Err(Error::SpawnCount),
                tile::SPAWN => spawn = Some(index),
                tile::STAR => {
                    *stars.get_mut(star_count).ok_or(Error::TooManyStars)? = index as u16;
                    star_count = star_count.wrapping_add(1);
                }
                _ => return Err(Error::BadTile),
            }
        }
        if !has_goal {
            return Err(Error::NoGoal);
        }
        Ok(Level {
            width,
            height,
            name,
            tiles,
            hazards,
            hazard_count,
            stars,
            star_count,
            spawn: spawn.ok_or(Error::SpawnCount)?,
        })
    }

    pub fn width(&self) -> usize {
        self.width
    }
    pub fn height(&self) -> usize {
        self.height
    }
    /// Printable ASCII, possibly empty. Ignored by the simulation.
    pub fn name(&self) -> &'a [u8] {
        self.name
    }
    /// Row-major tile codes, top row first.
    pub fn tiles(&self) -> &'a [u8] {
        self.tiles
    }
    pub fn hazards(&self) -> &[Hazard] {
        self.hazards.get(..self.hazard_count).unwrap_or(&[])
    }
    /// Bit mask with one bit set for every star in the level.
    #[inline]
    pub fn all_stars(&self) -> u8 {
        (1u32.wrapping_shl(self.star_count as u32)).wrapping_sub(1) as u8
    }
    /// Column and row of the spawn tile.
    pub fn spawn(&self) -> (usize, usize) {
        (
            self.spawn.checked_rem(self.width).unwrap_or(0),
            self.spawn.checked_div(self.width).unwrap_or(0),
        )
    }

    /// Tile at a column and row. Left and right of the level is solid at every
    /// height; above and below it is empty.
    #[inline]
    pub(crate) fn tile(&self, col: i32, row: i32) -> u8 {
        if col < 0 || col >= self.width as i32 {
            return tile::SOLID;
        }
        if row < 0 || row >= self.height as i32 {
            return tile::EMPTY;
        }
        let index = (row as usize)
            .wrapping_mul(self.width)
            .wrapping_add(col as usize);
        self.tiles.get(index).copied().unwrap_or(tile::EMPTY)
    }

    /// The bit for the star at a column and row, or 0 if there is none.
    #[inline]
    pub(crate) fn star_bit(&self, col: i32, row: i32) -> u8 {
        let index = row.wrapping_mul(self.width as i32).wrapping_add(col);
        let stars = self.stars.get(..self.star_count).unwrap_or(&[]);
        match stars.iter().position(|&s| i32::from(s) == index) {
            Some(bit) => 1u8.wrapping_shl(bit as u32),
            None => 0,
        }
    }
}
