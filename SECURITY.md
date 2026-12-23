# Security model

Run It Back is a hackathon project on Stellar **testnet**. It has not been
audited. This file says what the contracts guarantee, what they do not, and why.

## Who can do what

| Who | Can | Cannot |
|---|---|---|
| Creator | publish a level with a large enough pot, once they clear it | withdraw early, change the level, compete for their own pot from the same address |
| Player | commit and reveal runs | take a record without a run that replays |
| Admin | propose an engine, cancel a proposal | move a pot, write or delete a record, skip the timelock or the gate. An engine they get through the gate does decide which *later* runs count: see below |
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

Then it checks that every open level still takes its code from the hub's tag.

If one answer differs, or a call fails, the transaction fails and the tag
moves back with it. So after any successful upgrade, every open level still
serves its data, and every standing record still holds on the engine in use.

An upgrade has to fit in one transaction even when the hub is full. The hub caps
the open levels at 30 and the sum of their opening times at 18,000 ticks, no hub
can be created with more, and records only get shorter. The worst mix we know, 30
of the most expensive levels with ten-second records, took FULLCPUM instructions on
testnet ([EVIDENCE.md](EVIDENCE.md), "Upgrading a full hub"), of the 400M the
network allows. `contracts/hub/tests/gate_cost.rs` measures this and two other
mixes in the test host against every network limit. This assumes an engine about
as fast as this one. One that needs twice as many instructions would not fit in
a full hub; its activation would fail, change nothing, and have to wait until
levels settle.

## A level only counts while it runs the hub's engine

A contract can replace its own code, so an engine that passed the gate could make
a level leave the shared tag and run code that no timelock ever covered. The hub
checks for that:

- **Before** every call to a level, its code must be the Wasm the tag names. An
  answer the hub acts on therefore never comes from code that did not go through
  `propose_engine`, the timelock and `activate_engine`.
- **After** the calls in `create_level`, `reveal` and `activate_engine`, the level
  must still follow the tag, or the transaction fails with `LevelDetached`.

`Address::executable`, the way SDK 30 lets a contract see another's code, resolves
a reference to the Wasm behind it. It cannot tell a level that follows our tag
from one that names the same Wasm directly. So the second check moves the tag to
another Wasm for a moment, the hub's own, sees whether the level's answer moves
with it, moves it back and looks again. No other code runs in between.
`upgrades.rs` has an engine that tries four ways out, including naming the
current Wasm and following someone else's tag that points at the same Wasm.

What this cannot stop: such an engine could detach a level when somebody calls the
level directly, without the hub. The hub then refuses the level's answers. Its
record can no longer be beaten, it holds back upgrades until its deadline, and
then it pays out normally, because `settle` never calls a level.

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
- **It protects a record that exploits a physics bug like any other.** An engine
  that fixes the bug is refused while an open level's record depends on it.
  Anyone can publish such a level, so a fix can be held up for as long as they
  keep a pot locked: up to 30 days a time, and again if they publish a new one
  before the old one settles.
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
- **Room for open levels is limited, and someone with money can fill it.** Every
  level needs a pot in proportion to the room it takes, in slots or in ticks,
  whichever is the larger share: 30 XLM for an opening run of up to ten seconds
  and 3 XLM for each second more (`min_pot`). Taking all the room therefore locks
  about 900 XLM, whether with 30 short levels or with five padded to a minute
  (897 XLM; `bounties.rs` has both). While it lasts nobody else can publish; open
  levels are not affected. The attacker gets the money back at settlement if
  nobody beats their runs, and can start again, so this is a price, not a
  prevention. Padded runs are easy to beat, and then the pot is lost.

## Calls that have to be repeated

A Soroban transaction names in advance the ledger entries it will use. If
someone else's call lands first, that list can be wrong and the call fails
without changing anything:

- two levels published at the same moment want the same id;
- a level published just before `activate_engine` lands is one more to check.

`client/hub.mjs` recognises this, simulates again and asks for a new signature, up
to five times. Someone could publish levels again and again to hold up an
activation, at the price of a pot of 30 XLM or more locked for each try, and only
until the room for open levels runs out.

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

The engine never panics: it is `no_std`, has no `unsafe`, and Clippy lints forbid
unchecked indexing, arithmetic and unwrapping (`scripts/check.sh` runs Clippy with
warnings as errors). Tests feed it random bytes and
random states. Malformed levels and logs are errors. A run is capped at 3,600
ticks, and the most expensive one we know costs about 30M instructions.

## Storage lifetime

Every call that creates or changes a level extends the hub, the engine tag, the
engine's code, the level contract and its records to at least 45 days, and to
60 when they fall below that. The longest bounty is 30 days, so nothing an open
level needs can expire before it ends, with at least 15 days to spare; a new
level has at least 45. After that, entries are archived, not deleted, and can
be restored. Commitments are temporary entries that end with the deadline.

## The hub is for the native asset

The pot floor is counted in its units, and it pays any account. With a token that
can refuse a payment, `settle` could fail; the pot would stay in the hub and the
level would keep its slot until the token accepts.

## Parameters of a hub

`config` shows them. A hub refuses to be created with more than the measured
limits or with a timelock under 12 ledgers (about a minute). That floor only rules
out having none: the demo uses it to be quick, the standing deployment waits 720
ledgers (about an hour), and a hub holding real money should wait days.
