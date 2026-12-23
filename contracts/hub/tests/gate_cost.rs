//! What the upgrade gate costs when the hub is as full as it can be.
//!
//! No hub can be created with larger limits than the two used here, so this
//! test, and `node scripts/fill-hub.mjs` on testnet, back the claim that an
//! upgrade to an engine of the same speed fits in one transaction.
//! `cargo test -p run-it-back-hub --test gate_cost -- --nocapture` prints them.

mod common;
use common::*;

use run_it_back_hub::{MAX_OPEN_LEVELS, MAX_OPEN_TICKS};
use soroban_sdk::testutils::cost_estimate::{
    InvocationResourceLimits, InvocationResources, NetworkInvocationResourceLimits as _,
};

/// The network allows 400M. The rest is room for a somewhat slower engine.
const BUDGET: i64 = 210_000_000;

/// A level and a run that clears it, from the shared test vectors.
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

/// Fill the hub with levels of these kinds, each until it is refused, then
/// upgrade it, check every network limit, and return the instructions used.
fn activation_cost(kinds: &[&str]) -> (u32, i64) {
    let w = World::metered(MAX_OPEN_LEVELS, MAX_OPEN_TICKS);
    // The host's own enforcement also counts the diagnostics that only tests
    // record, and trips over those. `within_network_limits` checks instead.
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
        "{checked} levels ({}): {:.1}M instructions, {:.1} MB memory, {} footprint entries, \
         {} bytes written",
        kinds.join(" + "),
        used.instructions as f64 / 1e6,
        used.mem_bytes as f64 / 1e6,
        footprint(&used),
        used.write_bytes,
    );
    within_network_limits(&used);
    (checked, used.instructions)
}

/// Compare one transaction with each limit the network sets, as the SDK lists
/// them for mainnet; testnet has the same ones.
fn within_network_limits(used: &InvocationResources) {
    let limits = InvocationResourceLimits::mainnet();
    assert!(used.instructions <= limits.instructions);
    assert!(used.mem_bytes <= limits.mem_bytes);
    assert!(footprint(used) <= limits.ledger_entries);
    assert!(used.disk_read_entries <= limits.disk_read_entries);
    assert!(used.disk_read_bytes <= limits.disk_read_bytes);
    assert!(used.write_entries <= limits.write_entries);
    assert!(used.write_bytes <= limits.write_bytes);
    assert!(used.contract_events_size_bytes <= limits.contract_events_size_bytes);
}

fn footprint(used: &InvocationResources) -> u32 {
    used.memory_read_entries + used.disk_read_entries + used.write_entries
}

#[test]
fn a_full_hub_can_be_upgraded_in_one_transaction() {
    // Short runs in every slot; as many of the longest runs as fit, then short
    // ones; and the worst mix, a heavy run in every slot that together use up
    // all the ticks.
    for (kinds, expected) in [
        (&["First Steps"][..], MAX_OPEN_LEVELS),
        (&["heaviest clear", "First Steps"], 6),
        (&["heavy 600"], MAX_OPEN_LEVELS),
    ] {
        let (levels, cost) = activation_cost(kinds);
        assert!(levels >= expected, "{kinds:?}: {levels} levels");
        assert!(cost < BUDGET, "{kinds:?}: {cost}");
    }
}
