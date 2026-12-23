# Status

Last updated 2026-12-23. "Verified" means the command was run and passed.

| Part | State | Verified with |
|---|---|---|
| Engine, `engine/` | done | `cargo test -p run-it-back-engine`: 37 mechanics tests, 6 property tests, 1 doc test |
| Browser build and wrapper, `engine-web/` | done | `npm test` |
| Native = Wasm | 1,007 of 1,007 cases identical | `node scripts/parity.mjs` |
| Native = contract Wasm in the test host | done, 67 vectors | `cargo test -p run-it-back-level` |
| Wasm = deployed contract | 37 cases simulated, 3 real transactions, one of them 3,600 ticks | `node scripts/parity.mjs --testnet` |
| Level and hub contracts | done | `cargo test -p run-it-back-hub`: 34 tests |
| Upgrade gate cost, full hub | 185M instructions at worst, budget 250M | `cargo test -p run-it-back-hub --test gate_cost -- --nocapture` |
| Whole story on testnet, CAP-85 upgrade included | done, from a clean clone | `node scripts/demo-live.mjs` |
| Wasm files match the source | on one machine (Apple silicon, macOS) | `scripts/build.sh --check` |
| Browser build in Chromium | all 67 vectors identical | by hand: served the folder, replayed `tests/vectors.txt` with `engine.mjs` |
| Browser game | not in this repository yet | |

## Not verified

- Whether the Wasm files build to the same bytes on Linux.
- The engine in Safari or Firefox, and the hub client in any browser.
- How the game feels to play. The physics constants were chosen on paper and
  checked by tests and a solver, not by a person with a keyboard.
- The gate with a full hub on testnet. The 185M figure is from the test host;
  on testnet the gate has run with four open levels.
- Security, by anyone but the author.

## Known limits

See [SECURITY.md](SECURITY.md). Two are worth repeating for clients:

- Two `create_level` calls simulated at the same time get the same level id, so
  one of them fails and has to be simulated again.
- A level that is not valid fails in simulation with a generic host error.
  Check it with `engine.validate` first, which says what is wrong.
