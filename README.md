# Run It Back

Speedrun bounties for player-made platformer levels, where the chain replays
every run.

Draw a level, beat it yourself, and lock a pot. Players race your time. A run is
just the buttons held on each tick, so a claim is not a claimed time: a Soroban
contract plays the whole run again, with the same integer engine that runs in
the browser, and only a run that really clears the level faster takes the
record. At the deadline the pot goes to the record holder, or back to you if
nobody beat you.

> Status: engine, contracts, scripts and tests. The browser game is not in this
> repository yet. Testnet only, not audited. See [STATUS.md](STATUS.md).

## Try it

Needs Node 22.12 or later and network access. No keys, no browser, no Rust.

```sh
npm ci
npm test                      # the browser build of the engine, and the client
node tools/solver.mjs         # find clearing runs for the hand-made levels
node scripts/demo-live.mjs    # the whole story on testnet, about eight minutes
```

With Rust (the toolchain is pinned in `rust-toolchain.toml`) and Stellar CLI 30.0.1:

```sh
cargo test --workspace        # engine, contracts, upgrade gate, cost limits
node scripts/parity.mjs       # native Rust against Wasm on 1,000 random runs
scripts/build.sh --check      # rebuild every Wasm file and compare
```

The contract tests run the Wasm files committed in `artifacts/`; after changing
a contract, run `scripts/build.sh` first.

## How it works

- **One engine, three homes.** `engine/` is a `no_std`, integer-only simulation
  at 60 ticks per second. It is compiled into the browser module
  (`engine-web/`) and into every level contract (`contracts/level`).
  [SPEC.md](SPEC.md) defines it exactly.
- **The hub** (`contracts/hub`) creates levels, holds the pots, keeps the
  records and pays out. It cannot be upgraded.
- **A fleet of levels.** Each level is its own contract, deployed with a
  Protocol 28 external executable reference (CAP-85) to the hub's `engine` tag.
  One transaction moves the tag and every level runs the new engine.
- **A patch cannot break a record.** That transaction first replays the standing
  record of every open level on the new code and fails if anything differs.
  [SECURITY.md](SECURITY.md) says what this does and does not guarantee.
- **Copying does not pay.** Players commit a hash first and reveal the run
  later; a copied run ties, and ties go to the earlier commitment.

## What it costs

| | CPU instructions |
|---|---|
| Replay a typical 3 to 5 second run | 1.3M to 1.8M |
| Replay the most expensive 60 second run we could build | 30.7M |
| Upgrade the engine with the hub as full as it can be, worst mix | 185M |
| Network limit for one transaction | 400M |

The first two are from testnet and the test host, the third from the test host
(`contracts/hub/tests/gate_cost.rs`). Testnet links are in
[EVIDENCE.md](EVIDENCE.md).

## Honest limits

- Replay proves that a run is valid, not that a human played it. Tool-assisted
  runs are allowed.
- The admin who proposes engines is trusted not to ship one that accepts fake
  runs. A timelock makes every proposal visible before it can be activated.
- Testnet only, and unaudited.

## License

MIT
