# Working on this repository

For people and coding agents. The README says what the project is.

## Setup

| For | Needs |
|---|---|
| Playing, `npm run demo`, `npm run verify`, `npm test` | Node 22.12 or later, `npm ci` |
| Rust tests, `scripts/check.sh`, `scripts/build.sh` | also Rust 1.100.1 with the `wasm32v1-none` target (`rust-toolchain.toml` makes rustup install it) and Stellar CLI 30.0.1 |
| `npm run test:web` | also Chromium for playwright-core |

Pinned: soroban-sdk 30.0.0, @stellar/stellar-sdk 17.4.0, Protocol 30 on testnet.

`npm ci` reports two high-severity advisories. Both are one advisory for axios
(GHSA-6746-99mh-37fc), which @stellar/stellar-sdk 17.4.0 depends on; the fix npm
offers is a downgrade of the SDK to 15.0.0, which we do not take. The scripts use
axios only through the SDK, to talk to the Stellar testnet servers listed in
`scripts/lib/network.mjs`. The bundle the web page loads (`web/vendor/stellar-sdk.mjs`)
contains no axios.

## Commands

| Command | Does | Takes |
|---|---|---|
| `npm test` | engine in Wasm, client, levels, second implementation, web logic | 15 to 45 s |
| `npm run demo` | the whole story on testnet with new accounts, then a table of checks | 170 to 240 s on an idle machine (macOS arm64, and Debian 12 arm64 with Node 22.12 in Docker); up to 322 s measured on an overloaded one |
| `npm run verify` | every id and transaction in EVIDENCE.md against the network, read-only | 3 to 15 s |
| `npm run web` | serves the game locally | |
| `npm run test:web` | the game in a real browser | see `web/STATUS.md` |
| `scripts/check.sh` | secrets scan, format, Clippy, Wasm rebuild, Rust and Node tests, parity | about a minute once built; the first build takes several more |
| `scripts/build.sh` | rebuilds `artifacts/` and `engine-web/engine.wasm` | |
| `npm run deploy` | a new standing hub; prints what to regenerate | about a minute |
| `node scripts/fill-hub.mjs` | fills a hub and upgrades it in one transaction | about six minutes |

`demo`, `verify` and the tests exit with 0 only if everything passed. The network
scripts give up by themselves after a few minutes and leave no process behind.

## Environment variables

| | |
|---|---|
| `STELLAR_RPC_URL` | testnet RPC servers to use instead of the three built in, separated by commas |
| `DEBUG=1` | adds a stack trace to a script's error message |
| `CARGO_TARGET_DIR` | respected by all builds |

No secrets are needed. Scripts make their own testnet keys; `deploy` keeps its keys
in `.secrets/`, which git ignores.

## Rules

- `engine/src/constants.rs` and `sim.rs` decide every standing record. A change
  there is a new engine: change SPEC.md, the version, the vectors
  (`node scripts/parity.mjs --write`) and `tests/spec-reference.mjs`.
- Contract tests run the Wasm in `artifacts/`. After changing a contract, run
  `scripts/build.sh` first.
- `levels/shipped.mjs`, `web/vendor/`, `web/data/`, `web/EVIDENCE-web.md`,
  `deployment.json` and the marked sections of EVIDENCE.md and README.md are
  generated. `npm run demo -- --save` also renews the link "one patch refused" in
  README.md; `npm test` fails if a transaction there is not in EVIDENCE.md.
- `client/hub.mjs` is copied into `web/vendor/`; run `npm run build:web` after
  changing it.

## Where each claim is checked

| Claim in README.md | Checked by |
|---|---|
| A contract replays every run before it counts | `npm run demo` steps 3 to 6; `contracts/hub/src/lib.rs`, `reveal` |
| A copy of a run is refused | demo step 4; `a_copied_run_cannot_take_the_record` in `contracts/hub/tests/bounties.rs` |
| A run that does not clear is refused | demo step 5; `a_forged_run_is_refused` |
| A level its creator has not cleared cannot be published | demo step 3; `a_level_its_creator_cannot_clear_is_refused` |
| The pot goes to the record holder, or back to the creator | demo step 9; `a_faster_player_wins_the_pot`, `an_unbeaten_creator_is_refunded` |
| An engine that changes a standing record is refused | demo step 7; `an_engine_that_changes_the_physics_is_refused` in `upgrades.rs` |
| One transaction moves every level | demo step 8; "Upgrading a full hub" in EVIDENCE.md, checked by `npm run verify` |
| Levels take their code from the hub's tag | `npm run verify` reads each contract's executable |
| The deployed hub is the code in this repository | `npm run verify` compares it with `artifacts/hub.wasm`; `scripts/build.sh --check` compares that with the source |
| The hub cannot be upgraded | no function in `contracts/hub/src/lib.rs` calls `update_current_contract` |
| Browser and contract run the same engine | `node scripts/parity.mjs`; `cargo test -p run-it-back-level` |
| A second implementation from SPEC.md agrees | `npm test`, `tests/spec.test.mjs` |
| Costs | `npm run demo` prints them, `web/EVIDENCE-web.md` has the fees on 28-day bounties; `cargo test -p run-it-back-hub --test gate_cost -- --nocapture` |
| Filling a hub has a price | `using_up_the_whole_hub_costs_its_full_pot_whatever_the_mix` |
