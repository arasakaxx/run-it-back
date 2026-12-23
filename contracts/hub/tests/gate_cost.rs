//! What the upgrade gate costs when the hub is as full as it can be.
//!
//! The scripts deploy the hub with the two limits used here, so this test is
//! what backs the claim that an upgrade always fits in one transaction.
//! `cargo test -p run-it-back-hub --test gate_cost -- --nocapture` prints them.

mod common;
use common::*;

/// Keep in step with scripts/lib/testnet.mjs.
const MAX_OPEN_LEVELS: u32 = 40;
const MAX_OPEN_TICKS: u32 = 21_600;
/// The network allows 400M instructions per transaction.
const BUDGET: i64 = 250_000_000;

/// "First Steps" and the most expensive clear, from the shared test vectors.
fn vector(name: &str) -> (Vec<u8>, Vec<u8>) {
    let unhex = |text: &str| -> Vec<u8> {
        (0..text.len() / 2)
            .map(|i| u8::from_str_radix(&text[2 * i..2 * i + 2], 16).unwrap())
            .collect()
    };
    let line = include_str!("../../../tests/vectors.txt")
        .lines()
        .find(|line| line.starts_with(name))
        .unwrap();
    let mut fields = line.split('|').skip(1);
    (unhex(fields.next().unwrap()), unhex(fields.next().unwrap()))
}

/// Fill the hub with levels of these kinds, each until it is refused, and
/// measure the upgrade.
fn activation_cost(kinds: &[&str]) -> (u32, i64) {
    let w = World::metered(MAX_OPEN_LEVELS, MAX_OPEN_TICKS);
    // Setting up is not what is being measured.
    w.env.cost_estimate().disable_resource_limits();
    for name in kinds {
        let (level, inputs) = vector(name);
        let (level, inputs) = (w.bytes(&level), w.bytes(&inputs));
        let publish = || {
            w.hub
                .try_create_level(&w.creator, &level, &inputs, &POT, &DURATION)
        };
        while publish().is_ok() {}
    }
    w.propose(ENGINE_V2);
    let checked = w.hub.activate_engine();
    let used = w.env.cost_estimate().resources();
    println!(
        "{checked} levels ({}): {:.1}M instructions, {:.1} MB memory, {} ledger entries",
        kinds.join(" + "),
        used.instructions as f64 / 1e6,
        used.mem_bytes as f64 / 1e6,
        used.memory_read_entries + used.disk_read_entries + used.write_entries,
    );
    (checked, used.instructions)
}

#[test]
fn a_full_hub_can_always_be_upgraded_in_one_transaction() {
    let (levels, cost) = activation_cost(&["First Steps"]);
    assert_eq!(levels, MAX_OPEN_LEVELS);
    assert!(cost < BUDGET, "{cost}");

    // The worst mix: as many of the heaviest runs as fit, then short ones.
    let (levels, cost) = activation_cost(&["heaviest clear", "First Steps"]);
    assert!(levels > MAX_OPEN_TICKS / 3_600);
    assert!(cost < BUDGET, "{cost}");
}
