//! Properties that must hold for any bytes at all. The generator is seeded, so
//! every failure is reproducible from the case number in the message.

mod common;
use common::*;
use run_it_back_engine::{constants::*, input, replay, step, validate, Level, State, Status};

#[test]
fn random_bytes_never_panic() {
    let mut rng = Rng(1);
    for _ in 0..200_000 {
        let len = rng.below(200) as usize;
        let mut bytes: Vec<u8> = (0..len).map(|_| rng.next() as u8).collect();
        // Give most cases a plausible header so parsing gets past it.
        if len > 5 && rng.below(4) != 0 {
            let header = [1, 4 + bytes[1] % 9, 4 + bytes[2] % 9, bytes[3] % 3, 0];
            bytes[..5].copy_from_slice(&header);
            for b in &mut bytes[5..] {
                *b %= 9;
            }
        }
        let inputs: Vec<u8> = (0..rng.below(40)).map(|_| rng.next() as u8).collect();
        let _ = replay(&bytes, &inputs);
    }
}

#[test]
fn mutated_valid_levels_never_panic() {
    let mut rng = Rng(2);
    for _ in 0..3_000 {
        let mut level = random_level(&mut rng);
        for _ in 0..1 + rng.below(4) {
            let at = rng.below(level.len() as u64) as usize;
            level[at] = rng.next() as u8;
        }
        let _ = replay(&level, &random_inputs(&mut rng));
    }
}

#[test]
fn stepping_equals_batch_and_replay_is_pure() {
    let mut rng = Rng(3);
    let mut ends = [0u32; 4];
    for case in 0..3_000 {
        let bytes = random_level(&mut rng);
        assert_eq!(validate(&bytes), Ok(()), "case {case}");
        let inputs = random_inputs(&mut rng);
        let batch = replay(&bytes, &inputs).unwrap();
        assert_eq!(batch, replay(&bytes, &inputs).unwrap(), "case {case}");

        let level = Level::parse(&bytes).unwrap();
        let mut state = State::new(&level);
        for &byte in &inputs {
            let (mask, ticks) = input::decode(byte);
            for _ in 0..ticks {
                step(&level, &mut state, mask);
            }
        }
        assert_eq!(batch, state.outcome(), "case {case}");
        ends[state.status as usize] += 1;
    }
    println!("running/cleared/dead/timed out: {ends:?}");
    assert!(
        ends.iter().all(|&n| n > 0),
        "generator covers every ending: {ends:?}"
    );
}

#[test]
fn the_player_never_ends_a_tick_inside_a_wall() {
    let mut rng = Rng(4);
    for case in 0..1_500 {
        let bytes = random_level(&mut rng);
        let level = Level::parse(&bytes).unwrap();
        let w = level.width() as i32;
        let mut state = State::new(&level);
        for byte in random_inputs(&mut rng) {
            let (mask, ticks) = input::decode(byte);
            for _ in 0..ticks {
                if step(&level, &mut state, mask) != Status::Running {
                    break;
                }
                assert!(
                    state.x >= 0 && state.x + PLAYER_W <= w * TILE,
                    "case {case}"
                );
                assert!(state.vx.abs() <= RUN_MAX && state.vy <= FALL_MAX);
                for (x, y) in [
                    (state.x, state.y),
                    (state.x + PLAYER_W - 1, state.y),
                    (state.x, state.y + PLAYER_H - 1),
                    (state.x + PLAYER_W - 1, state.y + PLAYER_H - 1),
                ] {
                    let (col, row) = (x >> TILE_SHIFT, y >> TILE_SHIFT);
                    if row >= 0 && row < level.height() as i32 {
                        let tile = level.tiles()[(row * w + col) as usize];
                        assert_ne!(tile, 1, "case {case} tick {}", state.tick);
                    }
                }
            }
        }
    }
}

#[test]
fn how_a_log_is_split_into_runs_does_not_matter() {
    let mut rng = Rng(5);
    for _ in 0..300 {
        let level = random_level(&mut rng);
        let log = random_inputs(&mut rng);
        let split: Vec<u8> = log
            .iter()
            .flat_map(|&b| {
                let (mask, ticks) = input::decode(b);
                std::iter::repeat_n(mask, ticks as usize)
            })
            .collect();
        assert_eq!(replay(&level, &log), replay(&level, &split));
    }
}

#[test]
fn any_state_bytes_can_be_stepped() {
    // The browser may restore a state from raw memory.
    let mut rng = Rng(6);
    let bytes = random_level(&mut rng);
    let level = Level::parse(&bytes).unwrap();
    for _ in 0..100_000 {
        let mut s = State::new(&level);
        s.x = rng.next() as i32;
        s.y = rng.next() as i32;
        s.vx = rng.next() as i32;
        s.vy = rng.next() as i32;
        s.tick = rng.next() as u32;
        s.flags = rng.next() as u8;
        s.coyote = rng.next() as u8;
        s.buffer = rng.next() as u8;
        step(&level, &mut s, rng.next() as u8);
    }
}
