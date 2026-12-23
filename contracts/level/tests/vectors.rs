//! The shared test vectors, replayed by the real contract Wasm in the Soroban
//! test host: same outcome as everywhere else, at a known cost.
//!
//! `cargo test -p run-it-back-level --test vectors -- --nocapture` prints costs.

use run_it_back_engine as engine;
use run_it_back_interface::{LevelClient, LevelError, Outcome};
use soroban_sdk::{Bytes, Env};

const LEVEL_WASM: &[u8] = include_bytes!("../../../artifacts/level_v1.wasm");
/// Written by `node scripts/parity.mjs --write`, from the browser build.
const VECTORS: &str = include_str!("../../../tests/vectors.txt");
/// The network allows 400M instructions per transaction.
const BUDGET: i64 = 50_000_000;

fn unhex(text: &str) -> Vec<u8> {
    (0..text.len() / 2)
        .map(|i| u8::from_str_radix(&text[2 * i..2 * i + 2], 16).unwrap())
        .collect()
}

fn describe(result: Result<Outcome, LevelError>) -> String {
    match result {
        Ok(o) => format!(
            "{} {} {} {:016x}",
            u8::from(o.cleared),
            o.ticks,
            o.death,
            o.state_hash
        ),
        Err(error) => format!("error {}", error as u32),
    }
}

fn describe_native(result: Result<engine::Outcome, engine::Error>) -> String {
    match result {
        Ok(o) => format!(
            "{} {} {} {:016x}",
            u8::from(o.cleared),
            o.ticks,
            o.death as u8,
            o.state_hash
        ),
        Err(error) => format!("error {}", error as u32),
    }
}

/// Any valid level will do as the host of `replay_with`.
fn any_level() -> Vec<u8> {
    let mut level = vec![1, 4, 4, 0, 0, 3, 4];
    level.extend([0; 14]);
    level
}

#[test]
fn the_contract_replays_every_vector_to_the_same_outcome() {
    let mut checked = 0;
    for line in VECTORS.lines().skip(1) {
        let fields: Vec<&str> = line.split('|').collect();
        let [name, level, inputs, expected] = fields[..] else {
            panic!("malformed vector: {line}");
        };
        let (level, inputs) = (unhex(level), unhex(inputs));
        assert_eq!(
            describe_native(engine::replay(&level, &inputs)),
            expected,
            "native, {name}"
        );

        let env = Env::default();
        let host = Bytes::from_slice(&env, &any_level());
        let client = LevelClient::new(&env, &env.register(LEVEL_WASM, (host,)));
        let answer = match client.try_replay_with(
            &Bytes::from_slice(&env, &level),
            &Bytes::from_slice(&env, &inputs),
        ) {
            Ok(outcome) => Ok(outcome.unwrap()),
            Err(error) => Err(error.expect("a level error, not a trap")),
        };
        assert_eq!(describe(answer), expected, "contract, {name}");

        let cost = env.cost_estimate().resources().instructions;
        assert!(cost < BUDGET, "{name} cost {cost}");
        if !name.starts_with("random") {
            println!("{name}: {expected}, {:.2}M instructions", cost as f64 / 1e6);
        }
        checked += 1;
    }
    assert!(checked > 60);
}

#[test]
fn a_level_contract_keeps_its_level_and_refuses_a_bad_one() {
    let env = Env::default();
    let level = Bytes::from_slice(&env, &any_level());
    let client = LevelClient::new(&env, &env.register(LEVEL_WASM, (level.clone(),)));
    assert_eq!(client.data(), level);
    assert_eq!(client.engine_version(), 1);

    let truncated = level.slice(..level.len() - 1);
    let created = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.register(LEVEL_WASM, (truncated,))
    }));
    assert!(created.is_err());
}
