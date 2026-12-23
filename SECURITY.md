# Security model

Run It Back is a hackathon project on Stellar **testnet**. It has not been
audited. This file says what the contracts guarantee, what they do not, and why.

## Who can do what

| Who | Can | Cannot |
|---|---|---|
| Creator | publish a level with a pot, once they clear it | withdraw early, change the level, compete for their own pot from the same address |
| Player | commit and reveal runs | take a record without a run that replays |
| Admin | propose an engine, cancel a proposal | touch pots, records or levels, skip the timelock or the gate |
| Anyone | settle after the deadline, activate a proposed engine after its timelock, re-verify any record | |

## Where the money is

Every pot is held by the hub. The hub has no upgrade function, no withdraw
function and no admin transfer; its only outgoing payment is `settle`, which
pays one level's recorded pot to that level's record holder, once, after the
deadline. The level is marked as settled before the token is called.

The code that *can* change, the engine inside the level contracts, never holds
a token and is never given an authorization by the hub. What it can influence
is the hub's opinion of a run: whether it cleared, and in how many ticks.

## What the upgrade gate guarantees

`activate_engine` moves the shared CAP-85 tag to the proposed engine and then,
in the same transaction, asks **every open level contract itself**, now running
the new code on its own storage, for two things:

1. its level bytes, which must hash to the value recorded at creation;
2. a replay of its standing record, which must clear with the same number of
   ticks **and** the same state hash, a fingerprint of the full state after
   every tick.

If one answer differs, or a call fails, the transaction fails and the tag
moves back with it. So after any successful upgrade, every open level still
serves its data, and every standing record still holds on the engine in use.

This always fits in a transaction. The number of open levels and the sum of
their opening times are capped, records only get shorter, and
`contracts/hub/tests/gate_cost.rs` measures the worst mix we know how to build
against a budget of 250M instructions (the network allows 400M).

## What the gate does not guarantee

- **It does not prove the new engine honest.** An engine could replay old
  records correctly and still accept a fake run later, or refuse a real one.
  The admin is trusted not to propose that. The mitigation is time: a proposal
  is public (`EngineProposed`, `pending_engine`) for the whole timelock before
  it can be activated, and the Wasm hash can be checked against a build from
  source. Creators cannot withdraw during that window; they can only choose
  not to publish.
- **It checks the paths that records use, not all behaviour.** A physics change
  that no open record touches passes. If no level is open, there is nothing to
  check and any engine passes.
- **A run that is committed but not yet revealed is not checked**, because
  nobody can see it. If an upgrade changed physics that only this run used, it
  could stop clearing. Reveal before an announced upgrade if that worries you.
- **Settled levels are not checked** and do not block upgrades. Anyone can call
  `verify_record` on them at any time.

## Commit and reveal

A run is secret until it is revealed, and its commitment binds it to the player
and the level. A revealed run is public, but a copy has a later commitment and
the same time, and ties go to the earlier commitment, so copying never wins.
A run can be revealed from the ledger after its commitment, never in the same
one; ties within one ledger keep the standing record.

Someone can still study a revealed run, improve it and commit the improvement.
That is the sport. To keep it from happening in the last seconds, commitments
close before the deadline (60 ledgers, or a quarter of a short bounty) while
reveals stay open, so a player who waits for that window reveals when nobody
can answer. A player who misses the reveal window has no claim.

The salt must be random and secret until the reveal: with it, a guess of the
inputs can be checked. Do not send it to an RPC server early.

## Fairness limits we know about

- Replay proves that a run is valid, **not that a human played it**.
  Tool-assisted runs are allowed, and the rules say so.
- A creator can keep a faster run in their pocket and use it from a second
  address to win their own pot back. Nothing on-chain can tell. Refusing the
  creator's own address only makes the intent of the rules clear.
- Open level slots are limited, so someone willing to lock enough pots can fill
  them. `MIN_POT` and the settle call (open to anyone) limit this.

## Authorization

`create_level`, `commit` and `reveal` need the acting address's signature, and
`propose_engine` and `cancel_engine` the admin's. In `create_level` the creator
also signs the token transfer of exactly the pot.

Level code runs inside `create_level` and `reveal`. A hostile engine could ask
there for the user's authorization of something else, such as a token transfer,
and a wallet might show it as part of one signature. `client/hub.mjs` refuses to
sign any authorization tree that holds more than the hub call and the pot
transfer. A client that does not use it should check the same.

## Re-entrancy

Soroban does not allow a contract to be called again while it is running, so a
level that calls back into the hub fails; `upgrades.rs` has a test with an
engine that tries to `settle` during activation. The hub finishes its own
writes before it calls the token.

## Hostile input

The engine never panics: it is `no_std`, has no `unsafe`, and lints forbid
unchecked indexing, arithmetic and unwrapping. Tests feed it random bytes and
random states. Malformed levels and logs are errors. A run is capped at 3,600
ticks, and the most expensive one we know costs about 30M instructions.

## Storage lifetime

Every call that creates or changes a level extends the hub, the engine tag, the
engine's code, the level contract and its records to at least 45 days, and to
60 when they fall below that. The longest bounty is 30 days, so nothing an open
level needs can expire before it ends, with at least 15 days to spare; a new
level has at least 45. After that, entries are archived, not deleted, and can
be restored. Commitments are temporary entries that end with the deadline.

## Not covered

If the pot token refused a payment to the winner, `settle` would fail and could
be tried again later; the pot stays in the hub. The scripts use the native
asset, which cannot be refused by an existing account.
