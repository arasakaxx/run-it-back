# Changelog

All on 2026-12-23. The contracts on testnet are from the version at the top.

## Third version

- `npm run demo` tells the whole story in minutes, reads everything back from the
  network and prints a table; it replaces the ten-minute script.
- `npm run verify` checks every transaction and contract in EVIDENCE.md.
- Scripts reach testnet through three public RPC servers and retry; errors are one
  sentence.
- The standing hub has the eight levels of the game. Scripts use stored runs
  instead of searching for them. The levels' runs are test vectors too.
- The client simulates again when a transaction fails for a reason other than a
  refusal by the contract.
- `ARCHITECTURE.md`, `AGENTS.md` and this file.

## Second version

- Hub: the smallest pot depends on the room a level takes (`min_pot`).
- Hub: a level counts only while it takes its code from the hub's tag.
- Hub: at most 30 open levels and 18,000 ticks; larger limits, and timelocks under
  12 ledgers, are refused. A full hub was upgraded on testnet.
- A second implementation of the engine, written from SPEC.md, as a test.
- `scripts/check.sh`.

## First version

- Engine, level and hub contracts, browser build, solver, parity check.
