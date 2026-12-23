# The levels

A night walk with a Formosan black bear cub: down from the ridge, through the tea
rows, over the roofs of the town and up to the summit.

- `source.mjs`: the levels as art, with hazards and intent. Edit this one.
- `shipped.mjs`: generated. Level bytes, three input logs each, and the numbers below.
- `images/`: generated. Orange is the opening record, blue the best run; rings
  are jump presses, numbers count the seconds, and hazards are drawn at tick 0.
- `levels.mjs`: small older levels used by the demo script, the parity check and
  the tests. They are not part of the game's set.

```sh
node tools/build-levels.mjs    # source.mjs -> everything generated, a few minutes
node tools/lint.mjs            # check the shipped levels
```

## How a level is meant to work

The creator's clear is the first record, and it takes the obvious, careful way.
There is a faster line that the player can see from the slow one. Every opening
record is at least 15% slower than the best run.

## Numbers

No person has played these levels. Every number comes from the tools:

- **Best**: the fastest run the solver found, in ticks (60 per second). It is close
  to optimal, not proven to be.
- **Opening record** and **Confident**: from `tools/human.mjs`. Any single button
  change in them can be off by 3 or 2 ticks and the run still clears. The opening
  run also spends a moment on the ground before each jump and may follow a given
  route. No run starts with waiting: the clock starts with the first press.
- **Tightest jump**: on the opening route, the number of consecutive ticks in
  which the press works, with everything after it replayed blindly.
- **Best run below full speed**: how much of the best run is not spent at top
  speed, the start aside. It is the room left for skill: in a level where it is 0,
  every good player ends up with the same time.
- **Longest exposed**: the most ticks in a row on the opening route without a spot
  where one could stand forever.
- **Clears**: simulated attempts that clear, when every press has a random timing
  error with a standard deviation of 4 ticks (newcomer, on the opening route) or 2
  ticks (confident, on the confident run). The simulated player never corrects a
  bad landing, so people should do better. Use it to compare levels, not to
  predict anything.

- **Newcomer beats the record**: simulated attempts at the confident run with a
  newcomer's timing (4 ticks) that finish faster than the opening record.

<!-- numbers:start -->
| | Level | Best | Confident | Opening record | Opening is slower by | Jumps | Tightest jump | Longest exposed | Best run below full speed | Clears: newcomer / confident | Newcomer beats the record |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | First Lantern | 515 (8.6 s) | 534 (8.9 s) | 626 (10.4 s) | 22% | 9 | 20 ticks | 33 ticks | 16 ticks | 60% / 96% | 56% |
| 2 | Thorns in the Tea Rows | 586 (9.8 s) | 629 (10.5 s) | 714 (11.9 s) | 22% | 11 | 8 ticks | 40 ticks | 22 ticks | 55% / 64% | 21% |
| 3 | Water Tower Row | 652 (10.9 s) | 660 (11.0 s) | 820 (13.7 s) | 26% | 7 | 10 ticks | 84 ticks | 18 ticks | 48% / 72% | 33% |
| 4 | Firefly Errand | 593 (9.9 s) | 667 (11.1 s) | 718 (12.0 s) | 21% | 7 | 12 ticks | 75 ticks | 72 ticks | 19% / 92% | 33% |
| 5 | Cable Car at Midnight | 599 (10.0 s) | 629 (10.5 s) | 747 (12.4 s) | 25% | 9 | 10 ticks | 56 ticks | 22 ticks | 45% / 66% | 24% |
| 6 | Tin Roof Shortcut | 398 (6.6 s) | 402 (6.7 s) | 812 (13.5 s) | 104% | 10 | 12 ticks | 69 ticks | 23 ticks | 57% / 86% | 57% |
| 7 | Night Market Alley | 388 (6.5 s) | 441 (7.3 s) | 817 (13.6 s) | 111% | 10 | 7 ticks | 46 ticks | 60 ticks | 18% / 60% | 18% |
| 8 | One Breath to the Peak | 456 (7.6 s) | 492 (8.2 s) | 646 (10.8 s) | 42% | 10 | 9 ticks | 42 ticks | 18 ticks | 15% / 42% | 7% |

All opening records together: 5900 ticks.

### 1. First Lantern

Running and jumping, without a word. Nothing here can kill you: a missed jump only drops you into a valley you have to climb out of, and the lantern hangs over the way back.
The faster line is in plain sight: the blocks floating over the valleys.

![First Lantern](images/01-first-lantern.png)

### 2. Thorns in the Tea Rows

Spikes on their own first, then a spiked ditch under one-way planks, then planks as a ladder up to the lantern.
The terrace has a safe way over the top and a faster tunnel underneath, with spikes and a low ceiling.

![Thorns in the Tea Rows](images/02-thorns-in-the-tea-rows.png)

### 3. Water Tower Row

Springs, and the first real drops. The last spring throws you up and back, so you learn to turn in the air.
From the last wide roof, one long jump reaches the plank. Miss it and you land on a low yard with a spring that sends you back up, a second or two later.

![Water Tower Row](images/03-water-tower-row.png)

### 4. Firefly Errand

Four fireflies, two on each side of the start, and the lantern above it. Nothing says which side to do first.
The order is the puzzle: the same runner needs anything from 11 to 14 seconds, depending on it.

![Firefly Errand](images/04-firefly-errand.png)

### 5. Cable Car at Midnight

The first things that move. Every car stays on its cable and the cycle is four seconds. The last one passes just over your head: walk under it, and mind when you hop the spikes.
The last firefly is behind the lantern, so the run ends with a turn, and turning well is worth time.

![Cable Car at Midnight](images/05-cable-car-at-midnight.png)

### 6. Tin Roof Shortcut

A long walk around the roof, down the far side and back underneath. It is safe and it takes twice as long.
Or drop through the skylight, past the moving blade, and steer off the spikes below it.

![Tin Roof Shortcut](images/06-tin-roof-shortcut.png)

### 7. Night Market Alley

Three storeys: along the street, back over the awnings to the firefly, and out across the roofs.
The spring between the two spikes in the street goes straight up to the firefly, if you can land on one tile.

![Night Market Alley](images/07-night-market-alley.png)

### 8. One Breath to the Peak

The finale. The summit is right above your head at the start: run out, let the spring throw you up, and come back along the ledges.
A try takes seconds. A run that never stops meets every blade on its way out; stopping to look is safer, and slower.

![One Breath to the Peak](images/08-one-breath-to-the-peak.png)
<!-- numbers:end -->

## What we are not sure about

- **How it feels.** Nobody has played with these physics. The tools say what is
  possible and how exact it has to be, not what is fun.
- **Three-tile steps.** A held jump rises 3.14 tiles (measured), so a step of three
  tiles needs the button held for about 16 ticks. Such steps are in levels 2,
  4, 5 and 7, where a miss costs time and not a life. If
  people keep missing them, lower them first.
- **Levels 5 and 6 may be in the wrong order.** By the simulated attempts, Tin Roof
  Shortcut is easier than Cable Car at Midnight on its slow route. That is
  intended (its difficulty is in the shortcut), but a person should confirm it.
- **Best runs are not proven best.** Four searches with different step sizes and
  the confident run are all polished, and the fastest is kept. A person or a longer
  search may still beat it.
- **Night Market Alley's left side** (a spring and a small roof) is a second way
  up that neither recorded run uses. It is there for exploring.
