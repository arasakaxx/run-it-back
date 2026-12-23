# Run It Back

Speedrun bounties for player-made platformer levels, on Stellar: a contract
replays every run before it counts and pays the winner by itself. We think this
is for level creators and communities who already post bounties by hand.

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
- A faster run, replayed by the contract, takes the record: [`bd43f3e5…`](https://stellar.expert/explorer/testnet/tx/bd43f3e58e0085c65bfef66bfac91792813c3f3ba92a7e99e9bb61e8f5762264)
- A copy of somebody's run is refused: [`241904b0…`](https://stellar.expert/explorer/testnet/tx/241904b0257d866da8fb67bfa2a6d3833c722081e8e6414b46f46ccf6f43d533)
- An engine that would change a standing record is refused: [`c1026c28…`](https://stellar.expert/explorer/testnet/tx/c1026c281a75bdb03f562dbf245a5c1318fbd16e48c99ee6bbebe00b9ed06acd)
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
| Eight levels, and an editor for your own | | Playtesting by people, and any proof that people want this |

## How it works

Draw a level, beat it yourself, and lock a pot. Players race your time. A run is
just the buttons held on each tick, so a claim is not a claimed time: the
contract plays the whole run again, with the same integer engine that runs in the
browser, and only a run that really clears the level faster takes the record. At
the deadline the pot goes to the record holder, or back to you if nobody beat you.

- **One engine, three homes.** `engine/` is a `no_std`, integer-only simulation at
  60 ticks per second. It is compiled into the browser module (`engine-web/`) and
  into every level contract (`contracts/level`). [SPEC.md](SPEC.md) defines it
  exactly: a second implementation, written from SPEC.md alone, agrees on every
  shared vector and on 4,000 random runs.
- **The hub** (`contracts/hub`) creates levels, holds the pots, keeps the records
  and pays out. It cannot be upgraded.
- **A fleet of levels.** Each level is its own contract, deployed with a Protocol
  28 external executable reference (CAP-85) to the hub's `engine` tag. One
  transaction moves the tag and every level runs the new engine.
- **A patch cannot break a standing record.** That transaction first replays the
  record of every open level on the new code and fails if anything differs.
- **Copying does not pay.** Players commit a hash first and reveal the run later;
  a copied run ties, and ties go to the earlier commitment.

[ARCHITECTURE.md](ARCHITECTURE.md) follows one run and one upgrade through the
code. [SECURITY.md](SECURITY.md) says what is guaranteed and what is not.

## Why this matters

**People already put money on runs.** In 2026 a Super Mario 64 speedrunner offered
a bounty to anyone who could beat one of his records; others added to it until it
passed 7,900 dollars [1]. A Bitcoin wallet company has a prize pool for a
perfect Super Mario Bros. run; it asks for video evidence and has the last word on
disputes [2]. Both rely on a leaderboard's moderators to verify the run and on an
organiser to pay.

**Judging is manual.** Leaderboards are usually checked by moderators who review
the submissions [3], and well-known records have fallen years later or needed
a statistical investigation [4][5].

**Proving that a level can be beaten is an old rule that can be got around.**
Super Mario Maker asks creators to clear their own course before they upload it
[6]. The last uncleared course of the first game took more than 280,000 attempts
before its author said that the upload had been cleared with tools; a person
finished it only days before the servers closed [7][8].

**Replaying recorded input is a proven idea.** Doom, TrackMania and tool-assisted
speedrun archives have relied on it for years [9][10]. A deterministic engine
inside a contract lets the same idea decide who gets paid.

This does not solve all of the above. A replay shows that these buttons clear this
level in this time. It does not show who or what pressed them, a creator can clear
a level with tools here too, and it says nothing about other games.

**What a bounty here buys.** The fastest verified sequence of buttons for a level,
found by hand or with tools, as in a tool-assisted speedrun. This repository ships
the search tools we used (`tools/`), and the best runs we found for the eight
levels are in `levels/`, so anyone can take those records on testnet. A creator who
wants a contest between hands cannot get one from a replay alone; that would need
something outside the contract, such as trusted hardware or a referee, and we
have not built it.

### Others who check games on-chain

We are not the first to do it. [Orbit Merge](https://github.com/mumuAP/orbit-merge)
rebuilds a merge puzzle inside a Stellar contract and rejects illegal moves.
[Chickenz](https://github.com/ashfrancis/chickenz) and
[xray.games](https://github.com/fredericrezeau/xray-games) verify zero-knowledge
proofs of matches on Stellar. [ReplayRef](https://github.com/sharonbasovich/replayref)
re-simulates a landing game's inputs in an Arbitrum contract and is as plain as we
are that this does not prove a human played. What we put together here is
frame-by-frame platformer physics run directly in the contract, creators who must
clear their own level to publish it, a pot that pays itself out, and engine
upgrades that have to replay every standing record first.

## What it costs

Measured on testnet; the transactions are in [EVIDENCE.md](EVIDENCE.md).

| | CPU instructions | Fee |
|---|---|---|
| Replay First Lantern at its best time (8.6 s), alone | 3.04M | |
| Replay One Breath to the Peak at its best time (7.6 s), alone | 3.27M | |
| Replay the most expensive 60 s run we could build | 30.7M | |
| Publish a level of the game | 5.7M to 6.3M | 0.28 XLM, mostly 60 days of storage |
| Commit a run | 0.8M | 0.0006 XLM |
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

Read on 2026-12-23.

1. [Dexerto on the Super Mario 64 bounty](https://www.dexerto.com/gaming/mario-speedrunner-offers-thousands-to-beat-his-records-because-hes-bored-of-being-the-best-3321091/)
2. [Wallet of Satoshi, Mario bounty](https://www.walletofsatoshi.com/mario-bounty)
3. [Wikipedia, Speedrunning](https://en.wikipedia.org/wiki/Speedrunning)
4. [Kotaku on a Minecraft record that moderators could not verify](https://kotaku.com/minecraft-megastar-admits-to-cheating-after-months-of-d-1847009623)
5. [Kotaku on an Atari record removed after decades](https://kotaku.com/infamous-atari-player-gets-world-record-removed-after-3-1822511777)
6. [Nintendo, Super Mario Maker manual](https://microsite.nintendo-europe.com/super-mario-maker-manual/enGB/page_05.html)
7. [Automaton on the author's statement](https://automaton-media.com/articles/newsjp/20240406-288816/) (Japanese), and [GamesRadar on the attempts](https://gamesradar.com/after-280000-attempts-the-final-level-of-super-mario-maker-turns-out-to-be-a-fake-and-now-players-can-start-celebrating-a-victory-they-already-achieved-a-week-ago)
8. [Shacknews on the first human clear](https://www.shacknews.com/article/139418/mario-maker-trimming-the-herbs-sanyx91smm2)
9. [Wikipedia, Game replay](https://en.wikipedia.org/wiki/Game_replay)
10. [TASVideos, emulator requirements](https://tasvideos.org/EmulatorResources/Requirements)

## License

MIT
