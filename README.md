# Run It Back

Speedrun bounties for player-made platformer levels, where the chain replays
every run.

Draw a level, beat it yourself, and lock a pot. Players race your time. A run is
just the buttons held on each tick, so a claim is not a claimed time: a Soroban
contract plays the whole run again, with the same integer engine that runs in
the browser, and only a run that really clears the level faster takes the
record. At the deadline the pot goes to the record holder, or back to you if
nobody beat you.

> Status: engine, contracts, scripts and tests are done; the browser game in
> `web/` is in progress. Testnet only, not audited. See [STATUS.md](STATUS.md).

## Try it

Needs Node 22.12 or later and network access. No keys, no browser, no Rust.

```sh
npm ci
npm test                      # engine, client, and a second engine written from SPEC.md
node tools/solver.mjs         # find clearing runs for the hand-made levels
node scripts/demo-live.mjs    # the whole story on testnet, about ten minutes
```

With Rust (the toolchain is pinned in `rust-toolchain.toml`) and Stellar CLI 30.0.1:

```sh
cargo test --workspace        # engine, contracts, upgrade gate, cost limits
node scripts/parity.mjs       # native Rust against Wasm on 1,000 random runs
scripts/build.sh --check      # rebuild every Wasm file and compare
scripts/check.sh              # all of the above, plus format, Clippy and a secrets scan
```

The contract tests run the Wasm files committed in `artifacts/`; after changing
a contract, run `scripts/build.sh` first.

## How it works

- **One engine, three homes.** `engine/` is a `no_std`, integer-only simulation
  at 60 ticks per second. It is compiled into the browser module
  (`engine-web/`) and into every level contract (`contracts/level`).
  [SPEC.md](SPEC.md) defines it exactly: a second implementation, written from
  SPEC.md alone, agrees on every shared vector and on 4,000 random runs.
- **The hub** (`contracts/hub`) creates levels, holds the pots, keeps the
  records and pays out. It cannot be upgraded.
- **A fleet of levels.** Each level is its own contract, deployed with a
  Protocol 28 external executable reference (CAP-85) to the hub's `engine` tag.
  One transaction moves the tag and every level runs the new engine.
- **A patch cannot break a record.** That transaction first replays the standing
  record of every open level on the new code and fails if anything differs. It
  has done so on testnet with every slot of a hub taken.
  [SECURITY.md](SECURITY.md) says what this does and does not guarantee.
- **Copying does not pay.** Players commit a hash first and reveal the run
  later; a copied run ties, and ties go to the earlier commitment.

## What it costs

Measured on testnet; the transactions are in [EVIDENCE.md](EVIDENCE.md).

| | CPU instructions | Fee |
|---|---|---|
| Replay a run of 3.3 s, alone | 1.42M | |
| Replay a run of 4.3 s, alone | 1.76M | |
| Replay the most expensive 60 s run we could build | 30.7M | |
| Publish a level | 3.5M to 4.1M | 0.16 to 0.19 XLM, mostly 60 days of storage |
| Commit a run | 0.8M | 0.0006 XLM |
| Reveal a run and take the record | 2.5M | 0.0009 XLM |
| Settle | 1.2M | 0.0011 XLM |
| Upgrade the engine with all 30 slots taken by the most expensive levels | 205.0M | 0.0088 XLM |
| Network limit for one transaction | 400M | |

## Honest limits

- Replay proves that a run is valid, not that a human played it. Tool-assisted
  runs are allowed.
- The admin who proposes engines is trusted not to ship one that accepts fake
  runs. A timelock makes every proposal visible before it can be activated.
- Testnet only, and unaudited.

## License

MIT
