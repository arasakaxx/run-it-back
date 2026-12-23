//! Helpers shared by the engine's integration tests.
#![allow(dead_code)]

use run_it_back_engine::{input::MAX_RUN, level::tile, step, Level, State};

/// Build level bytes from rows of ASCII art.
pub fn level(rows: &[&str]) -> Vec<u8> {
    level_with_hazards(rows, &[])
}

/// One hazard: A (half tiles), B (half tiles), period, phase.
pub type HazardSpec = ([u8; 2], [u8; 2], u16, u16);

pub fn level_with_hazards(rows: &[&str], hazards: &[HazardSpec]) -> Vec<u8> {
    let width = rows[0].len();
    let mut bytes = vec![1, width as u8, rows.len() as u8, hazards.len() as u8, 0];
    for (a, b, period, phase) in hazards {
        bytes.extend(a);
        bytes.extend(b);
        bytes.extend(period.to_le_bytes());
        bytes.extend(phase.to_le_bytes());
    }
    for row in rows {
        assert_eq!(row.len(), width, "ragged level art");
        bytes.extend(row.bytes().map(|c| match c {
            b'.' => tile::EMPTY,
            b'#' => tile::SOLID,
            b'^' => tile::SPIKE,
            b'G' => tile::GOAL,
            b'S' => tile::SPAWN,
            b'-' => tile::ONE_WAY,
            b'o' => tile::SPRING,
            b'*' => tile::STAR,
            other => panic!("unknown tile {:?}", other as char),
        }));
    }
    bytes
}

/// Run-length encode one button mask per tick.
pub fn encode(masks: &[u8]) -> Vec<u8> {
    let mut out: Vec<u8> = Vec::new();
    let mut i = 0;
    while i < masks.len() {
        let run = masks[i..]
            .iter()
            .take(MAX_RUN as usize)
            .take_while(|&&m| m == masks[i])
            .count();
        out.push(masks[i] | ((run as u8 - 1) << 3));
        i += run;
    }
    out
}

/// A level being played tick by tick.
pub struct Play<'a> {
    pub level: Level<'a>,
    pub state: State,
}

impl<'a> Play<'a> {
    pub fn new(bytes: &'a [u8]) -> Self {
        let level = Level::parse(bytes).expect("valid level");
        let state = State::new(&level);
        Play { level, state }
    }
    pub fn hold(&mut self, buttons: u8, ticks: u32) -> State {
        for _ in 0..ticks {
            step(&self.level, &mut self.state, buttons);
        }
        self.state
    }
    /// Hold `buttons` until `done`, failing after 600 ticks.
    pub fn until(&mut self, buttons: u8, done: impl Fn(&State) -> bool) -> State {
        for _ in 0..600 {
            step(&self.level, &mut self.state, buttons);
            if done(&self.state) {
                return self.state;
            }
        }
        panic!("condition not reached: {:?}", self.state);
    }
}

/// Small deterministic generator (SplitMix64) so failures reproduce from a seed.
pub struct Rng(pub u64);

impl Rng {
    pub fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }
    pub fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
}

/// A random but always valid level, mostly open so that runs go somewhere.
pub fn random_level(rng: &mut Rng) -> Vec<u8> {
    let w = 4 + rng.below(93) as usize;
    let h = 4 + rng.below(21) as usize;
    let hazards = rng.below(9) as usize;
    let mut out = vec![1, w as u8, h as u8, hazards as u8, 0];
    for _ in 0..hazards {
        for limit in [2 * w, 2 * h, 2 * w, 2 * h] {
            out.push(rng.below(limit as u64 + 1) as u8);
        }
        let period = 2 * (1 + rng.below(1_800)) as u16;
        out.extend(period.to_le_bytes());
        out.extend((rng.below(u64::from(period)) as u16).to_le_bytes());
    }
    let mut tiles: Vec<u8> = (0..w * h)
        .map(|i| match rng.below(100) {
            _ if i >= w * (h - 1) && rng.below(12) != 0 => tile::SOLID,
            0..=11 => tile::SOLID,
            12..=13 => tile::SPIKE,
            14..=17 => tile::ONE_WAY,
            18..=19 => tile::SPRING,
            _ => tile::EMPTY,
        })
        .collect();
    let mut place = |code: u8| loop {
        let at = rng.below((w * h) as u64) as usize;
        if ![tile::GOAL, tile::SPAWN, tile::STAR].contains(&tiles[at]) {
            tiles[at] = code;
            break;
        }
    };
    place(tile::SPAWN);
    place(tile::GOAL);
    let stars = (w * h) % 4;
    for _ in 0..stars {
        place(tile::STAR);
    }
    out.extend(tiles);
    out
}

/// Random input log covering at most 3,600 ticks; a quarter run the full distance.
pub fn random_inputs(rng: &mut Rng) -> Vec<u8> {
    let target = match rng.below(4) {
        0 => 3_600,
        _ => 1 + rng.below(3_600) as u32,
    };
    let mut out = vec![];
    let mut ticks = 0;
    while ticks < target {
        let run = (1 + rng.below(32) as u32).min(target - ticks);
        // Favour moving right with jumps, so runs cross more of the level.
        let mask = if rng.below(3) == 0 {
            rng.below(8) as u8
        } else {
            2 | (rng.below(2) as u8) << 2
        };
        out.push(mask | ((run as u8 - 1) << 3));
        ticks += run;
    }
    out
}
