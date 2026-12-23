# Architecture

```
 browser or script                         Stellar testnet
┌──────────────────────┐          ┌───────────────────────────────────────┐
│ engine-web/ (Wasm)   │          │ hub: levels, pots, records, tag       │
│  plays, records keys │ commit   │  cannot be upgraded                   │
│ client/hub.mjs       │ reveal   │   │ replay(inputs)   ▲ tag "engine"   │
│  signs and sends     ├─────────►│   ▼                  │ (CAP-85)       │
└──────────────────────┘          │ level contracts, one per level        │
                                  │  the same engine, compiled in         │
                                  └───────────────────────────────────────┘
```

## Contracts

- **`contracts/level`** stores one level and answers questions about it: `data`,
  `replay`, `replay_with`, `engine_version`. It has no money and no permissions.
  Its code is a reference to the hub's tag, not a Wasm hash of its own.
- **`contracts/hub`** does everything else. `lib.rs` has the public functions,
  `storage.rs` what is stored and for how long, `error.rs` and `events.rs` the
  outside view.
- **`contracts/interface`** is the boundary between the two. The hub is fixed, so an
  engine upgrade has to keep these types and functions as they are.

## One run, step by step

1. The page steps `engine.wasm` 60 times a second and records which buttons are
   held on each tick. The log is run-length encoded, often under 50 bytes.
2. `client/hub.mjs` makes a random salt and sends `commit` with a hash of player,
   level, salt and log.
3. At least one ledger later it sends `reveal` with the log and the salt.
4. The hub checks the hash and that the level runs the current engine, then calls
   the level's `replay`. The level plays the log from the start.
5. If the run clears in fewer ticks than the record, or ties with an earlier
   commitment, the hub stores it, inputs included. Otherwise the call fails.
6. After the deadline anyone calls `settle`, and the hub pays the record holder.

## One engine upgrade

1. The admin uploads a Wasm file and calls `propose_engine`. The timelock starts.
2. After it, anyone calls `activate_engine`. In one transaction the hub
   1. points the tag at the new Wasm, so every level now runs it;
   2. has every open level return its data and replay its standing record;
   3. compares the data's hash, the ticks and the state hash with what it stored;
   4. checks that every level still follows the tag.
3. Any difference fails the transaction, which puts the tag back too.

The number of open levels and the sum of their times are capped so that this fits.

## Why the pieces are the way they are

- **The engine is inside the contract, not beside it.** There is no server and no
  proof system to trust; the price is a cap of 60 seconds per run.
- **Integers only.** Floating point is not available in contracts and differs
  between machines in the last bits, which is enough to change a run.
- **The hub cannot be upgraded.** It holds the money. A mistake in it has to be fixed
  by a new hub, and the old one runs out as its bounties end.
- **Records store the inputs.** That is what makes a later engine checkable, and it is
  what the game's ghosts and replays are made from.

## Scripts

`scripts/lib/network.mjs` reaches testnet through three public RPC servers and
retries; `testnet.mjs` holds keys, uploads and hub creation; `runs.mjs` the levels
and runs the scripts play; `evidence.mjs` writes the sections of EVIDENCE.md.
