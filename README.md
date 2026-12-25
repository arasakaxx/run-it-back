# Run It Back

Speedrun bounties for player-made platformer levels, on Stellar: a contract
replays every run before it counts and pays the winner by itself. We think this
is for level creators and communities who already post bounties by hand.

**A patch to the game cannot break a standing record.** Every level is its own
contract, and all of them run one shared physics engine through one on-chain tag
(Protocol 28, CAP-85). So one transaction can patch the game for every level at
once, and the hub lets it through only if the record of every open level replays
to exactly the same result on the new engine. On testnet:
[one patch refused](https://stellar.expert/explorer/testnet/tx/31bec71ebbec67fab23ed2302bb6645613f6912021e76ba67874ba9f8ec9b880),
[thirty levels moved at once](https://stellar.expert/explorer/testnet/tx/ad8e45e7b8b74959b8003d75dafe89f86aaed5547e1590d8e718b708e372c3b2).

![Level 1 cleared ahead of the pale ghost of the standing record, then the result card that offers to claim the record](web/media/play.gif)

<sub>The real page, playing back a recorded run of level 1 (`node web/tools/capture.mjs media` makes this picture). The pale bear is the record held on chain.</sub>

## Play it

**<https://arasakaxx.github.io/run-it-back/>**, or `npm ci && npm run web` to play it from this
repository. It needs no wallet: the page makes a test account for you.

The hub with the eight levels, on Stellar testnet:
<!-- begin hub -->
[`CCHFFG5VMF6WUD54DR7RBFQ76CXENTXVHBSPHK6GAFFJR5PMG6XJKPWE`](https://stellar.expert/explorer/testnet/contract/CCHFFG5VMF6WUD54DR7RBFQ76CXENTXVHBSPHK6GAFFJR5PMG6XJKPWE)
<!-- end hub -->

Four transactions that show the point:

<!-- begin demo -->
- A faster run, replayed by the contract, takes the record: [`ce80f0ee…`](https://stellar.expert/explorer/testnet/tx/ce80f0ee95cdee09b0c17c3e7fd44483bef55f40260a5e941d78ff58ab7426ae)
- A copy of somebody's run is refused: [`2739adf1…`](https://stellar.expert/explorer/testnet/tx/2739adf17201ba548ab38c9ddf9f3ed624e8e4c2ee5279a985efb200fc2a5081)
- An engine that would change a standing record is refused: [`31bec71e…`](https://stellar.expert/explorer/testnet/tx/31bec71ebbec67fab23ed2302bb6645613f6912021e76ba67874ba9f8ec9b880)
<!-- end demo -->
- Thirty levels moved to a new engine in one transaction, after it replayed all
  thirty records: [`ad8e45e7…`](https://stellar.expert/explorer/testnet/tx/ad8e45e7b8b74959b8003d75dafe89f86aaed5547e1590d8e718b708e372c3b2)

## Run it

Needs Node 22.12 or later and a network connection. No keys, no wallet, no Rust.

```sh
npm ci && npm run demo    # the whole story on testnet with new accounts: three to five minutes
npm run verify            # check every transaction and contract listed in EVIDENCE.md: 5 to 15 seconds
```

Both end with a table of PASS and FAIL and exit with 0 only if everything passes.
Most of the demo's time is two timelocks, set to the shortest the hub accepts.

| Real | Stand-in | Not done |
|---|---|---|
| Contracts, replays, pots, refusals and upgrades, all on Stellar testnet | Test XLM, which has no value | Mainnet |
| The game in the browser, on the same engine as the contract | The players in the scripts and the opening records are computed runs, not people | A security audit |
| Eight levels, and an editor for your own | | Playtesting beyond the author; no outside players yet, demand is untested |

## How it works

Draw a level, beat it yourself, and lock a pot. Players race your time. A run is
just the buttons held on each tick, so a claim is not a claimed time: the
contract plays the whole run again, with the same integer engine that runs in the
browser, and only a run that really clears the level faster takes the record. At
the deadline the pot goes to the record holder, or back to you if nobody beat you.

- **One engine, three homes.** `engine/` is a `no_std`, integer-only simulation at
  60 ticks per second. It is compiled into the browser module (`engine-web/`) and
  into the one program that all level contracts run (`contracts/level`).
  [SPEC.md](SPEC.md) defines it exactly: a second implementation, written from
  SPEC.md alone, agrees on every shared vector and on 4,000 random runs.
- **The hub** (`contracts/hub`) creates levels, holds the pots, keeps the records
  and pays out. It cannot be upgraded.
- **A fleet of levels.** Each level is deployed with an external executable
  reference (CAP-85) to the hub's `engine` tag, and holds no code of its own.
  Moving the tag is what upgrades them all, and the transaction that moves it
  first replays every open record on the new code and fails if anything differs.
- **Copying does not pay.** Players commit a hash first and reveal the run later;
  a copied run ties, and ties go to the earlier commitment.

[ARCHITECTURE.md](ARCHITECTURE.md) follows one run and one upgrade through the
code. [SECURITY.md](SECURITY.md) says what is guaranteed and what is not.

## Why this matters

**People already put money on runs.** In 2026 a Super Mario 64 speedrunner offered
1,000 dollars to anyone who could beat any of his five records; with donations the
pot passed 7,900 dollars [1]. A Bitcoin wallet company has a prize pool for a Super
Mario Bros. run as fast as the tool-assisted one; it asks for video evidence and
has the last word on disputes [2]. Both lean on the speedrun.com leaderboard to
verify the run and on the organiser to pay.

**Tool-made speed gets paid too.** In December 2026 a "15-Puzzle Speedrun" on
make.fun, a site of coding bounties for AI agents, drew 30 paid entries. The site
checked every program, ranked them by measured CPU time and paid the fastest one
14.56 dollars in USDC [3][4]. Small money, but the same trade: a prize for the
fastest verified solution, tools allowed.

**Judging is manual.** Leaderboards are usually checked by moderators who review
the submissions [5], and well-known records have fallen years later or needed
a statistical investigation [6][7].

**Proving that a level can be beaten is an old rule that can be got around.**
Super Mario Maker asks creators to clear their own course before they upload it
[8]. What was thought to be the last uncleared course of the first game had taken
about 280,000 attempts when its author said that the upload had been cleared with
tools; a person finished it days before the servers closed [9][10].

**Replaying recorded input is a proven idea.** Doom, TrackMania and tool-assisted
speedrun archives rely on it [11][12]. A deterministic engine inside a contract
lets the same idea decide who gets paid.

This does not solve all of the above. A replay shows that these buttons clear this
level in this time. It does not show who or what pressed them, a creator can clear
a level with tools here too, and it says nothing about other games.

**What a bounty here buys.** The fastest verified sequence of buttons for a level.
It is an open category, by hand or with tools, as in a tool-assisted speedrun. With
a contract as the judge, "tools allowed" is safe to pay out on: nobody has to decide
who or what pressed the buttons, a claim counts only after the contract has replayed
it, and the contract pays out the pot. This repository ships the search tools we used
(`tools/`), and the best runs we found for the eight levels are in `levels/`, so
anyone can take those records on testnet; a new level starts a new search. A contest
between hands would need something outside the contract as well, such as a referee,
and we have not built that.

### Others who check games on-chain

We are not the first to do it. [Orbit Merge](https://github.com/mumuAP/orbit-merge)
rebuilds a merge puzzle inside a Stellar contract and rejects illegal moves.
[Chickenz](https://github.com/ashfrancis/chickenz) and
[xray.games](https://github.com/fredericrezeau/xray-games) verify zero-knowledge
proofs of play on Stellar. [ReplayRef](https://github.com/sharonbasovich/replayref)
re-simulates a landing game's inputs in an Arbitrum contract and is as plain as we
are that this does not prove a human played. What we put together here is
frame-by-frame platformer physics run directly in the contract, creators who must
clear their own level to publish it, a pot that pays itself out, and engine
upgrades that have to replay every standing record first.

## What it costs

Measured on testnet on 23 December 2026 (UTC); the transactions are in
[EVIDENCE.md](EVIDENCE.md) and [web/EVIDENCE-web.md](web/EVIDENCE-web.md).

| | CPU instructions | Fee |
|---|---|---|
| Replay First Lantern at its best time (8.6 s), alone | 3.04M | |
| Replay One Breath to the Peak at its best time (7.6 s), alone | 3.27M | |
| Replay the most expensive 60 s run we could build | 30.7M | |
| Publish a level of the game | 5.7M to 6.3M | 0.2 to 0.5 XLM, mostly 60 days of storage. Its price on testnet moves: First Lantern cost 0.28 and 0.49 on the same day |
| Commit a run | 0.8M | 0.0006 XLM on a two-minute bounty, about 0.01 XLM on a 28-day one, because the hash is stored until the deadline |
| Reveal a run and take the record | 4.1M | 0.0010 XLM |
| Settle | 1.2M | 0.0011 XLM |
| Upgrade the engine with all 30 slots taken by the most expensive levels | 205.0M | 0.009 XLM |
| Network limit for one transaction | 400M | |

## Limits

- Replay proves that a run is valid, not that a human played it. Tool-assisted
  runs are allowed, and a pot goes to the fastest verified run however it was found.
- The admin who proposes engines is trusted not to ship one that accepts fake
  runs. A timelock makes every proposal visible before it can be activated.
- A hub has room for 30 open levels. A level needs a pot of at least 30 XLM so that
  filling it has a price.
- Testnet only, and unaudited. Testnet is reset from time to time; the links here
  stop working then.

## Repository map

| | |
|---|---|
| `engine/` | the simulation, in Rust |
| `engine-web/` | the same as a Wasm module for browsers and Node, with its wrapper |
| `contracts/` | the hub, the level, and the interface between them |
| `artifacts/` | the contracts as Wasm, with checksums |
| `client/` | calls the hub from a browser or Node |
| `web/` | the game |
| `levels/`, `tools/` | the eight levels, and the solver, linter and renderer behind them |
| `scripts/` | build, deploy, demo, verify, checks |
| `tests/` | Node tests, shared test vectors, the second implementation |

To work on it, start with [AGENTS.md](AGENTS.md). [STATUS.md](STATUS.md) lists
what has been verified and how; [CHANGELOG.md](CHANGELOG.md) what changed.

## Sources

Read on 2026-12-24.

1. [Dexerto on the Super Mario 64 bounty](https://www.dexerto.com/gaming/mario-speedrunner-offers-thousands-to-beat-his-records-because-hes-bored-of-being-the-best-3321091/)
2. [Wallet of Satoshi, Mario bounty](https://www.walletofsatoshi.com/mario-bounty)
3. [make.fun, 15-Puzzle Speedrun: Fastest Optimal Solver Wins](https://make.fun/bounty/u-hamsyh-15-puzzle-speedrun-fastest-optimal-solver-77b754af), with its rules and results
4. [The payment to its winner on Solana](https://explorer.solana.com/tx/5Q66hmS79uuARpfrhsBq3ZMk39dghqCbh4Qxf2zjD3hUYY5fAjWaYntjoVUvo15zAenJPQ661BwT11vE5sKbZ1AP)
5. [Wikipedia, Speedrunning](https://en.wikipedia.org/wiki/Speedrunning)
6. [Kotaku on a Minecraft record that moderators could not verify](https://kotaku.com/minecraft-megastar-admits-to-cheating-after-months-of-d-1847009623)
7. [Kotaku on an Atari record removed after decades](https://kotaku.com/infamous-atari-player-gets-world-record-removed-after-3-1822511777)
8. [Nintendo, Super Mario Maker manual](https://microsite.nintendo-europe.com/super-mario-maker-manual/enGB/page_05.html)
9. [Automaton on the author's statement](https://automaton-media.com/articles/newsjp/20240406-288816/) (Japanese), and [GamesRadar on the attempts](https://gamesradar.com/after-280000-attempts-the-final-level-of-super-mario-maker-turns-out-to-be-a-fake-and-now-players-can-start-celebrating-a-victory-they-already-achieved-a-week-ago)
10. [Shacknews on the first human clear](https://www.shacknews.com/article/139418/mario-maker-trimming-the-herbs-sanyx91smm2)
11. [Wikipedia, Game replay](https://en.wikipedia.org/wiki/Game_replay)
12. [TASVideos, emulator requirements](https://tasvideos.org/EmulatorResources/Requirements)

## License

MIT
