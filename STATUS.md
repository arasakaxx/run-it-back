# Status

Last updated 2026-12-24. "Verified" means the command was run and passed.

| Part | State | Verified with |
|---|---|---|
| Engine, `engine/` | done | `cargo test -p run-it-back-engine`: 37 mechanics tests, 6 property tests, 1 doc test |
| Browser build and wrapper, `engine-web/` | done | `npm test` |
| A second implementation, written from SPEC.md alone | agrees on all 92 vectors and 4,000 random runs | `npm test` |
| Native = Wasm | 1,032 of 1,032 cases identical | `node scripts/parity.mjs` |
| Native = contract Wasm in the test host | done, 92 vectors | `cargo test -p run-it-back-level` |
| Wasm = deployed contract | 62 cases simulated, 3 real transactions, one of them 3,600 ticks | `node scripts/parity.mjs --testnet` |
| Level and hub contracts | done | `cargo test -p run-it-back-hub`: 41 tests |
| Upgrading a full hub, worst mix, on testnet | 30 levels in one transaction, 205.0M of 400M instructions | `node scripts/fill-hub.mjs` |
| Upgrading a full hub, three mixes, test host | 199.4M at worst, inside every network limit | `cargo test -p run-it-back-hub --test gate_cost -- --nocapture` |
| A late sequence number on an upload or a new hub is survived | done, with a server that turns transactions down | `npm test` |
| The transactions linked in README.md are those in EVIDENCE.md | done | `npm test` |
| Whole story on testnet, CAP-85 upgrade included | done, from a clean clone | `npm run demo` |
| Every id and transaction in EVIDENCE.md, and the standing hub with its eight levels | done | `npm run verify` |
| Wasm files match the source | on one machine (Apple silicon, macOS) | `scripts/build.sh --check` |
| Browser build in Chromium | the 67 vectors of the first version identical | by hand: served the folder, replayed `tests/vectors.txt` with `engine.mjs` |
| Browser game, `web/` | done, see [web/STATUS.md](web/STATUS.md) | `npm run test:web` |

Everything above that needs no network account runs with `scripts/check.sh`, which also
checks formatting, Clippy with warnings as errors, and that no secret key is tracked.

## Not verified

- Whether the Wasm files build to the same bytes on Linux.
- The engine in Safari or Firefox.
- How the game feels to players. The physics constants were chosen on paper and
  checked by tests and a solver. Only the author has played it; no outside players yet.
- Security, by a professional auditor. An internal review, separate from the authoring,
  found no way to take a pot; what it did find is fixed.

## Known limits

See [SECURITY.md](SECURITY.md). Two are worth repeating for clients:

- Two `create_level` calls simulated at the same time get the same level id, so
  one of them fails and has to be simulated again. `client/hub.mjs` does that.
- A level that is not valid fails in simulation with a generic host error.
  Check it with `engine.validate` first, which says what is wrong.
