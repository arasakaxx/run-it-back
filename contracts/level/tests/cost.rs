//! What a replay costs on-chain, measured on the real Wasm in the test host.
//!
//! `cargo test -p run-it-back-level --test cost -- --nocapture` prints the table.

use run_it_back_engine as engine;
use run_it_back_interface::LevelClient;
use soroban_sdk::{Bytes, Env};

const LEVEL_WASM: &[u8] = include_bytes!("../../../artifacts/level_v1.wasm");
/// See tests/vectors.txt: the case called "heaviest".
const VECTORS: &str = include_str!("../../../tests/vectors.txt");

fn unhex(text: &str) -> Vec<u8> {
    (0..text.len() / 2)
        .map(|i| u8::from_str_radix(&text[2 * i..2 * i + 2], 16).unwrap())
        .collect()
}

#[test]
fn a_full_length_run_stays_far_below_the_transaction_limit() {
    let mut most = 0;
    for line in VECTORS.lines().filter(|l| !l.starts_with('#')) {
        let fields: Vec<&str> = line.split('|').collect();
        let (name, level, inputs) = (fields[0], unhex(fields[1]), unhex(fields[2]));
        let Ok(outcome) = engine::replay(&level, &inputs) else {
            continue;
        };
        let env = Env::default();
        let hosted = level_with_goal();
        let id = env.register(LEVEL_WASM, (Bytes::from_slice(&env, &hosted),));
        LevelClient::new(&env, &id).replay_with(
            &Bytes::from_slice(&env, &level),
            &Bytes::from_slice(&env, &inputs),
        );
        let cpu = env.cost_estimate().resources().instructions;
        most = most.max(cpu);
        if !name.starts_with("random") || outcome.ticks > 3_000 {
            println!(
                "{name:14} {:5} ticks {:6.2}M instructions",
                outcome.ticks,
                cpu as f64 / 1e6
            );
        }
    }
    assert!(most < 100_000_000, "{most}");
}

/// Any valid level will do as the host of `replay_with`.
fn level_with_goal() -> Vec<u8> {
    let mut level = vec![1, 4, 4, 0, 0, 3, 4];
    level.extend([0; 14]);
    level
}
