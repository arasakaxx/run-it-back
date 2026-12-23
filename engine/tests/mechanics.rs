//! One test per rule of the game, including the awkward edges.

mod common;
use common::*;
use run_it_back_engine::{
    constants::*,
    flag,
    input::{JUMP, LEFT, RIGHT},
    level::{tile, MAX_LEVEL_BYTES},
    replay, validate, Death, Error, Status,
};

const FLAT: [&str; 6] = [
    "....................",
    "....................",
    "....................",
    "....................",
    "S..................G",
    "####################",
];

fn grounded(s: &run_it_back_engine::State) -> bool {
    s.flags & flag::GROUNDED != 0
}

// --- running -------------------------------------------------------------

#[test]
fn spawns_centred_and_settles_on_the_floor() {
    let level = level(&FLAT);
    let mut p = Play::new(&level);
    assert_eq!((p.state.x, p.state.y), (3 * 256, 4 * TILE + 2 * 256));
    let s = p.hold(0, 1);
    assert!(grounded(&s));
    assert_eq!((s.x, s.y, s.vy), (3 * 256, 4 * TILE + 2 * 256, 0));
}

#[test]
fn accelerates_to_top_speed_and_stops_with_friction() {
    let level = level(&FLAT);
    let mut p = Play::new(&level);
    p.hold(0, 1);
    assert_eq!(p.hold(RIGHT, 1).vx, GROUND_ACCEL);
    assert_eq!(p.hold(RIGHT, 9).vx, RUN_MAX);
    assert_eq!(p.hold(RIGHT, 5).vx, RUN_MAX);
    assert_eq!(p.hold(0, 7).vx, 0);
}

#[test]
fn turning_is_faster_than_stopping() {
    let level = level(&FLAT);
    let mut p = Play::new(&level);
    p.hold(RIGHT, 20);
    assert_eq!(p.hold(LEFT, 1).vx, RUN_MAX - GROUND_TURN);
}

#[test]
fn left_and_right_together_is_neutral() {
    let level = level(&FLAT);
    let mut p = Play::new(&level);
    assert_eq!(p.hold(LEFT | RIGHT, 30).vx, 0);
}

#[test]
fn walls_and_level_edges_stop_the_player_flush() {
    let level = level(&["......", "......", ".S.#.G", "######"]);
    let mut p = Play::new(&level);
    let s = p.hold(RIGHT, 60);
    assert_eq!((s.x, s.vx), (3 * TILE - PLAYER_W, 0));
    let s = p.hold(LEFT, 60);
    assert_eq!((s.x, s.vx), (0, 0));
}

// --- jumping -------------------------------------------------------------

fn apex(hold_ticks: u32) -> i32 {
    let level = level(&FLAT);
    let mut p = Play::new(&level);
    let floor = p.hold(0, 1).y;
    p.hold(JUMP, hold_ticks);
    let s = p.until(0, |s| s.vy >= 0);
    floor - s.y
}

#[test]
fn a_held_jump_clears_three_tiles_and_a_tap_does_not_clear_two() {
    let full = apex(24);
    assert!(full > 3 * TILE && full < 7 * TILE / 2, "full jump {full}");
    let tap = apex(1);
    assert!(tap > TILE / 2 && tap < 2 * TILE, "tap jump {tap}");
}

#[test]
fn jump_height_grows_with_hold_time() {
    let heights: Vec<i32> = (1..=20).map(apex).collect();
    assert!(heights.windows(2).all(|w| w[0] <= w[1]), "{heights:?}");
    assert!(heights[0] < heights[10]);
}

#[test]
fn holding_jump_does_not_jump_again_on_landing() {
    let level = level(&FLAT);
    let mut p = Play::new(&level);
    p.hold(0, 1);
    p.hold(JUMP, 5);
    p.until(JUMP, grounded);
    assert!(grounded(&p.hold(JUMP, 10)));
}

/// A platform whose edge is walked off at full speed.
const LEDGE: [&str; 8] = [
    "................",
    "................",
    "................",
    "S...............",
    "#####...........",
    "................",
    "................",
    "###############G",
];

fn jump_after_ledge(late: u32) -> bool {
    let level = level(&LEDGE);
    let mut p = Play::new(&level);
    p.hold(RIGHT, 5);
    p.until(RIGHT, |s| !grounded(s)); // first airborne tick
    p.hold(RIGHT, late);
    p.hold(RIGHT | JUMP, 1).vy < -JUMP_SPEED / 2
}

#[test]
fn coyote_time_allows_a_late_jump_and_then_expires() {
    // The first airborne tick already used one of the coyote ticks.
    let last = u32::from(COYOTE_TICKS) - 2;
    for late in 0..=last {
        assert!(jump_after_ledge(late), "{late} ticks late");
    }
    assert!(!jump_after_ledge(last + 1));
}

#[test]
fn coyote_time_does_not_give_a_double_jump() {
    let level = level(&FLAT);
    let mut p = Play::new(&level);
    p.hold(0, 1);
    p.hold(JUMP, 2);
    p.hold(0, 1);
    assert!(p.hold(JUMP, 1).vy > -JUMP_SPEED / 2);
}

fn buffered_jump(early: u32) -> bool {
    let level = level(&FLAT);
    // Find the landing tick, then press `early` ticks before it.
    let mut p = Play::new(&level);
    p.hold(0, 1);
    p.hold(JUMP, 1);
    let landing = p.until(0, grounded).tick;
    let mut p = Play::new(&level);
    p.hold(0, 1);
    p.hold(JUMP, 1);
    p.hold(0, landing - 3 - early);
    p.hold(JUMP, 1);
    p.hold(0, early);
    assert_eq!(p.state.tick, landing);
    p.hold(0, 1).vy < 0
}

#[test]
fn an_early_press_is_remembered_and_then_forgotten() {
    let last = u32::from(JUMP_BUFFER_TICKS) - 2;
    for early in 0..=last {
        assert!(buffered_jump(early), "{early} ticks early");
    }
    assert!(!buffered_jump(last + 1));
}

#[test]
fn fall_speed_is_capped_and_nothing_tunnels() {
    let mut rows = vec!["S...G"];
    rows.extend(["....."; 22]);
    rows.push("#####");
    let level = level(&rows);
    let mut p = Play::new(&level);
    let mut fastest = 0;
    while !grounded(&p.state) {
        fastest = fastest.max(p.hold(0, 1).vy);
    }
    assert_eq!(fastest, FALL_MAX);
    assert_eq!(p.state.y, 23 * TILE - PLAYER_H);
}

// --- ceilings and corners ------------------------------------------------

#[test]
fn a_ceiling_stops_the_jump() {
    let level = level(&["......", "######", "......", "S....G", "######"]);
    let mut p = Play::new(&level);
    p.hold(0, 1);
    let s = p.until(JUMP, |s| s.vy == 0);
    assert_eq!(s.y, 2 * TILE);
}

/// Stand under a ceiling whose last tile covers the player's left side by
/// `overlap` subpixels, then jump straight up.
fn corner_jump(overlap_px: i32) -> run_it_back_engine::State {
    let level = level(&[
        ".......", ".......", "###....", ".......", "S.....G", "#######",
    ]);
    let mut p = Play::new(&level);
    p.hold(0, 1);
    p.state.x = 3 * TILE - overlap_px * SUBPIXEL;
    let mut top = p.state;
    for _ in 0..24 {
        let s = p.hold(JUMP, 1);
        if s.y < top.y {
            top = s;
        }
    }
    top
}

#[test]
fn clipping_a_ceiling_corner_slides_around_it() {
    let s = corner_jump(4);
    assert_eq!(s.x, 3 * TILE);
    assert!(s.y < 2 * TILE, "should rise past the corner: {s:?}");
}

#[test]
fn a_deeper_overlap_is_a_real_bump() {
    let s = corner_jump(5);
    assert_eq!(s.y, 3 * TILE);
    assert_eq!(s.x, 3 * TILE - 5 * SUBPIXEL);
}

#[test]
fn running_into_the_side_of_a_step_does_not_climb_it() {
    let level = level(&["......", "......", "...#..", "S..#.G", "######"]);
    let mut p = Play::new(&level);
    p.hold(RIGHT, 30);
    let s = p.hold(RIGHT, 1);
    assert_eq!(s.y, 4 * TILE - PLAYER_H);
    assert_eq!(s.x, 3 * TILE - PLAYER_W);
}

#[test]
fn a_one_tile_gap_in_a_wall_can_be_entered() {
    let level = level(&["..####", "......", "S.####", "######", "....G."]);
    let mut p = Play::new(&level);
    p.hold(0, 1);
    p.hold(RIGHT | JUMP, 12);
    let s = p.until(RIGHT, |s| s.x > 3 * TILE);
    assert!(s.y >= TILE && s.y + PLAYER_H <= 2 * TILE);
}

// --- one-way platforms ---------------------------------------------------

#[test]
fn one_way_platforms_pass_from_below_and_hold_from_above() {
    let level = level(&["......", "......", "......", "-.....", "S.....", "#####G"]);
    let mut p = Play::new(&level);
    p.hold(0, 1);
    p.hold(JUMP, 20);
    let s = p.until(0, grounded);
    assert_eq!(s.y + PLAYER_H, 3 * TILE, "landed on top of the platform");
    assert!(grounded(&p.hold(0, 30)), "and stays there");
}

#[test]
fn one_way_platforms_do_not_block_sideways() {
    let level = level(&["......", "......", "S.-..G", "######"]);
    let inputs = encode(&[RIGHT; 60]);
    assert!(replay(&level, &inputs).unwrap().cleared);
}

// --- springs -------------------------------------------------------------

#[test]
fn a_spring_throws_higher_than_a_jump_and_cannot_be_cut() {
    let mut rows = vec!["......"; 12];
    rows.push("S.o..G");
    rows.push("######");
    let level = level(&rows);
    let mut p = Play::new(&level);
    let floor = p.hold(0, 1).y;
    let s = p.until(RIGHT, |s| s.vy < 0);
    assert_eq!(s.vy, -SPRING_SPEED);
    let s = p.until(0, |s| s.vy >= 0);
    let rise = floor - s.y;
    assert!(rise > 7 * TILE && rise < 9 * TILE, "spring rise {rise}");
}

#[test]
fn a_spring_ignores_a_player_who_is_rising() {
    let level = level(&["......", "......", "..o...", "......", "..S..G", "######"]);
    let mut p = Play::new(&level);
    p.hold(0, 1);
    for _ in 0..15 {
        let s = p.hold(JUMP, 1);
        if s.vy < 0 {
            assert!(s.vy > -SPRING_SPEED);
        }
    }
}

// --- death ---------------------------------------------------------------

#[test]
fn spikes_kill_past_their_inset_only() {
    let level = level(&["......", "......", "S.^..G", "######"]);
    let mut p = Play::new(&level);
    p.hold(0, 1);
    p.state.x = 2 * TILE + SPIKE_INSET - PLAYER_W;
    assert_eq!(p.hold(0, 1).status(), Status::Running);
    p.state.x += 1;
    let s = p.hold(0, 1);
    assert_eq!((s.status(), s.death()), (Status::Dead, Death::Spike));
}

#[test]
fn a_dead_run_stops_and_ignores_later_input() {
    let level = level(&["......", "......", "S.^..G", "######"]);
    let short = replay(&level, &encode(&[RIGHT; 60])).unwrap();
    let long = replay(&level, &encode(&[RIGHT; 600])).unwrap();
    assert!(!short.cleared && short.death == Death::Spike);
    assert_eq!(short, long);
}

#[test]
fn falling_out_of_the_level_kills() {
    let level = level(&["......", "......", "S....G", "##..##"]);
    let out = replay(&level, &encode(&[RIGHT; 120])).unwrap();
    assert_eq!((out.cleared, out.death), (false, Death::Fall));
}

// --- hazards -------------------------------------------------------------

#[test]
fn hazards_ping_pong_as_a_pure_function_of_the_tick() {
    let bytes = level_with_hazards(&FLAT, &[([4, 2], [12, 6], 80, 0)]);
    let level = run_it_back_engine::Level::parse(&bytes).unwrap();
    let h = level.hazards()[0];
    assert_eq!(h.position(0), (4 * HAZARD_UNIT, 2 * HAZARD_UNIT));
    assert_eq!(h.position(20), (8 * HAZARD_UNIT, 4 * HAZARD_UNIT));
    assert_eq!(h.position(40), (12 * HAZARD_UNIT, 6 * HAZARD_UNIT));
    assert_eq!(h.position(60), h.position(20));
    for t in 0..200 {
        assert_eq!(h.position(t), h.position(t + 80));
    }
}

#[test]
fn hazard_phase_shifts_its_timing() {
    let at = |phase| {
        let bytes = level_with_hazards(&FLAT, &[([4, 2], [12, 6], 80, phase)]);
        run_it_back_engine::Level::parse(&bytes).unwrap().hazards()[0].position(7)
    };
    assert_ne!(at(0), at(30));
    let bytes = level_with_hazards(&FLAT, &[([4, 2], [12, 6], 80, 0)]);
    let level = run_it_back_engine::Level::parse(&bytes).unwrap();
    assert_eq!(at(30), level.hazards()[0].position(37));
}

#[test]
fn a_hazard_kills_only_when_it_is_there() {
    // Sweeps the floor of column 5 from three tiles up; period 120.
    let bytes = level_with_hazards(&FLAT, &[([1, 0], [1, 9], 120, 0)]);
    let mut p = Play::new(&bytes);
    let s = p.until(0, |s| s.status() != Status::Running);
    assert_eq!(s.death(), Death::Hazard);
    // It covers 72 px in 60 ticks and must close to within 13 px of the centre.
    let centre = 4 * TILE + 2 * 256 + PLAYER_H / 2;
    let reach = PLAYER_H / 2 + HAZARD_HALF;
    let (_, before) = p.level.hazards()[0].position(s.tick - 1);
    let (_, now) = p.level.hazards()[0].position(s.tick);
    assert!(centre - before >= reach && centre - now < reach);
}

// --- goal, stars, time ---------------------------------------------------

#[test]
fn reaching_the_goal_clears() {
    let level = level(&FLAT);
    let out = replay(&level, &encode(&[RIGHT; 200])).unwrap();
    assert!(out.cleared);
    assert!(out.ticks > 100 && out.ticks < 140, "{out:?}");
}

#[test]
fn the_goal_waits_for_every_star() {
    let level = level(&["......", "......", "*.S..G", "######"]);
    let direct = replay(&level, &encode(&[RIGHT; 120])).unwrap();
    assert!(!direct.cleared && direct.death == Death::None);
    let mut detour = vec![LEFT; 30];
    detour.extend([RIGHT; 90]);
    assert!(replay(&level, &encode(&detour)).unwrap().cleared);
}

#[test]
fn eight_stars_all_count() {
    let level = level(&["..........", "..........", "S********G", "##########"]);
    let mut p = Play::new(&level);
    let s = p.until(RIGHT, |s| s.status() != Status::Running);
    assert_eq!((s.status(), s.stars), (Status::Cleared, 0xff));
}

#[test]
fn death_beats_the_goal_on_the_same_tick() {
    // A still hazard sits on the goal.
    let bytes = level_with_hazards(
        &["......", "......", "S...G.", "######"],
        &[([8, 5], [8, 5], 2, 0)],
    );
    let out = replay(&bytes, &encode(&[RIGHT; 120])).unwrap();
    assert_eq!((out.cleared, out.death), (false, Death::Hazard));
}

#[test]
fn a_run_times_out_at_the_limit() {
    let level = level(&FLAT);
    let mut p = Play::new(&level);
    let s = p.hold(0, MAX_TICKS + 50);
    assert_eq!((s.status(), s.tick), (Status::TimedOut, MAX_TICKS));
    let out = replay(&level, &encode(&vec![0; MAX_TICKS as usize])).unwrap();
    assert_eq!((out.cleared, out.ticks), (false, MAX_TICKS));
}

#[test]
fn running_out_of_input_is_not_a_clear() {
    let level = level(&FLAT);
    let out = replay(&level, &encode(&[RIGHT; 20])).unwrap();
    assert_eq!(
        (out.cleared, out.ticks, out.death),
        (false, 20, Death::None)
    );
}

// --- format validation ---------------------------------------------------

#[test]
fn every_format_rule_is_enforced() {
    let good = level(&FLAT);
    assert_eq!(validate(&good), Ok(()));
    let edit = |at: usize, value: u8| {
        let mut bytes = good.clone();
        bytes[at] = value;
        validate(&bytes)
    };
    assert_eq!(validate(&[]), Err(Error::LevelLength));
    assert_eq!(validate(&good[..good.len() - 1]), Err(Error::LevelLength));
    assert_eq!(
        validate(&[&good[..], &[0]].concat()),
        Err(Error::LevelLength)
    );
    assert_eq!(edit(0, 2), Err(Error::LevelVersion));
    assert_eq!(edit(1, 97), Err(Error::LevelSize));
    assert_eq!(edit(2, 3), Err(Error::LevelSize));
    assert_eq!(edit(3, 9), Err(Error::BadHazard));
    assert_eq!(edit(4, 25), Err(Error::BadName));
    assert_eq!(edit(5, tile::LAST + 1), Err(Error::BadTile));
    assert_eq!(edit(5, tile::SPAWN), Err(Error::SpawnCount));
    assert_eq!(edit(5 + 4 * 20, 0), Err(Error::SpawnCount));
    assert_eq!(edit(5 + 4 * 20 + 19, 0), Err(Error::NoGoal));

    let nine = level(&["...........", "...........", "S*********G", "###########"]);
    assert_eq!(validate(&nine), Err(Error::TooManyStars));

    for bad in [
        ([41, 0], [0, 0], 80, 0),   // outside, horizontally
        ([0, 0], [0, 13], 80, 0),   // outside, vertically
        ([0, 0], [1, 1], 0, 0),     // no period
        ([0, 0], [1, 1], 81, 0),    // odd period
        ([0, 0], [1, 1], 3_602, 0), // period too long
        ([0, 0], [1, 1], 80, 80),   // phase not below period
    ] {
        assert_eq!(
            validate(&level_with_hazards(&FLAT, &[bad])),
            Err(Error::BadHazard),
            "{bad:?}"
        );
    }
}

#[test]
fn names_are_carried_but_never_change_the_run() {
    let plain = level(&FLAT);
    let mut named = plain[..4].to_vec();
    named.push(5);
    named.extend(b"Hello");
    named.extend(&plain[5..]);
    assert_eq!(
        run_it_back_engine::Level::parse(&named).unwrap().name(),
        b"Hello"
    );
    let inputs = encode(&[RIGHT; 200]);
    assert_eq!(replay(&plain, &inputs), replay(&named, &inputs));
    named[6] = 0x7f;
    assert_eq!(validate(&named), Err(Error::BadName));
}

#[test]
fn the_largest_level_has_the_documented_size() {
    let mut bytes = vec![1, 96, 24, 8, 24];
    bytes.extend([b'x'; 24]);
    for _ in 0..8 {
        bytes.extend([0, 0, 1, 1, 2, 0, 0, 0]);
    }
    let mut tiles = vec![0; 96 * 24];
    tiles[0] = tile::SPAWN;
    tiles[1] = tile::GOAL;
    bytes.extend(tiles);
    assert_eq!(bytes.len(), MAX_LEVEL_BYTES);
    assert_eq!(validate(&bytes), Ok(()));
}

#[test]
fn input_logs_are_checked() {
    let level = level(&FLAT);
    assert_eq!(replay(&level, &[]), Err(Error::NoInputs));
    assert_eq!(replay(&level, &[0; 3_601]), Err(Error::InputsTooLong));
    // 113 bytes of 32 ticks is 3,616 ticks.
    assert_eq!(replay(&level, &[31 << 3; 113]), Err(Error::InputsTooLong));
    assert!(replay(&level, &[0; 3_600]).is_ok());
}
