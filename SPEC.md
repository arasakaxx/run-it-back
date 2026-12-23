# Engine specification, format version 1

This document is normative: a second implementation that follows it must give
the same result, bit for bit, as `engine/`. There is one: an independent reviewer
wrote `tests/spec-reference.mjs` from this text alone, and `npm test` compares it
with the engine on the shared vectors (`tests/vectors.txt`) and on 4,000 random
runs. The numbers live in `engine/src/constants.rs`.

## 1. Numbers

- All values are integers. Positions and lengths are in **subpixels**, 1/256 of
  a pixel. A tile is 16 px = 4,096 subpixels. x grows to the right, y grows
  **down**.
- Velocities are subpixels per tick. There are 60 ticks per second.
- Signed values are 32-bit two's complement and wrap on overflow. (No valid
  level reaches an overflow; the rule exists so that behaviour is defined.)
- `>>` on signed values is arithmetic (rounds towards minus infinity); `/`
  rounds towards zero. All multi-byte numbers are little-endian.

## 2. Level format

| Offset | Size | Field |
|---|---|---|
| 0 | 1 | version, must be 1 |
| 1 | 1 | width in tiles, 4 to 96 |
| 2 | 1 | height in tiles, 4 to 24 |
| 3 | 1 | number of hazards `H`, 0 to 8 |
| 4 | 1 | length of the name `N`, 0 to 24 |
| 5 | N | name, printable ASCII (0x20 to 0x7e); not used by the simulation |
| 5+N | 8·H | hazards |
| 5+N+8·H | width·height | tiles, one byte each, row by row from the top left |

The length must match exactly. The largest level is 2,397 bytes.

A hazard is `ax, ay, bx, by` (one byte each, in **half tiles**, so 8 px),
`period` (u16) and `phase` (u16), in ticks. `ax, bx <= 2·width`,
`ay, by <= 2·height`; the period is even, 2 to 3,600; `phase < period`.

| Code | Tile | Effect |
|---|---|---|
| 0 | empty | none |
| 1 | solid | blocks from every side |
| 2 | spike | kills inside its middle 8×8 px |
| 3 | goal | clears the level once every star is collected; at least one |
| 4 | spawn | where the player starts; exactly one |
| 5 | one-way | blocks only feet coming down from above it |
| 6 | spring | throws the player up |
| 7 | star | must be collected; at most eight |

Columns outside the level are solid at every height. Rows above and below it
are empty.

Validation checks, in this order: header length, version, size, hazard count,
name length, name, total length, each hazard, then the tiles in order (unknown
code, second spawn, ninth star), then that a goal exists, then that a spawn
exists. The first failure gives the error code (`engine/src/lib.rs`, `Error`).

## 3. Input log

One byte is one run of equal ticks: the low 3 bits are the buttons (1 left,
2 right, 4 jump), the high 5 bits are the number of ticks minus one (1 to 32
ticks). The ticks add up to at least 1 and at most 3,600 (60 seconds), and the
log has at most 3,600 bytes. Any split into runs is allowed and means the same.

The run stops at the first tick that ends it; later input is ignored. A log
that ends first is a valid run that did not clear.

## 4. One tick

State: `x, y` (top left of the hitbox), `vx, vy`, `tick`, `stars` (bit mask),
`coyote`, `buffer`, and the flags grounded, jump-held, cuttable, facing-left.
The hitbox is 10×14 px. It starts centred in the spawn tile with its feet on
the tile's bottom edge; everything else starts at zero.

The hitbox covers tile columns `x >> 12` to `(x + 2559) >> 12` and rows
`y >> 12` to `(y + 3583) >> 12`: at most two of each.

Each tick first adds 1 to `tick`, then does these phases in order.

**4.1 Steer.** Direction is -1 for left, 1 for right, 0 for neither or both.
If the
direction is not 0, facing-left becomes whether it is -1. `vx` moves towards
`direction · 640`, without passing it, by:

| | on the ground | in the air |
|---|---|---|
| no direction | 96 | 24 |
| against the current `vx` | 160 | 96 |
| otherwise | 64 | 48 |

"On the ground" is the grounded flag from the previous tick.

**4.2 Jump.** If jump is held now and was not on the previous tick, `buffer`
becomes 6; otherwise it drops by 1, not below 0. Then remember jump-held.

- If `buffer > 0` and `coyote > 0`: `vy = -1312`, both become 0, set cuttable.
- Otherwise, if cuttable is set: when `vy >= 0`, clear it; when `vy < 0` and
  jump is not held, `vy = vy / 2` and clear it.

**4.3 Fall.** Add gravity to `vy`: 32 if cuttable is set and `|vy| < 128`,
otherwise 64 if `vy < 0`, otherwise 80. Then limit `vy` to at most 1536.

**4.4 Move sideways.** If `vx` is not 0, move `x` by `vx`. If the leading edge
is now in a solid tile, in either row the hitbox covers, place the hitbox flush
against that tile and set `vx = 0`.

**4.5 Move vertically.** Move `y` by `vy`.

- `vy >= 0`: look at the row of the new bottom edge. If in either covered
  column that tile is solid, or is one-way and the old feet (`y + 3584` before
  the move) were at or above its top, stand on it: `vy = 0`, grounded.
- `vy < 0`: look at the row of the new top edge. If neither covered column is
  solid there, move. If exactly one of two covered columns is solid, that
  column can be left by moving away from it by at most 4 px, and `vx` does not
  point into it, then set `x` so the hitbox just leaves that column, and move.
  Otherwise stop below the tile and set `vy = 0`.

If standing, `coyote = 6`; otherwise grounded is cleared and `coyote` drops by
1, not below 0.

**4.6 Touch.** For every tile the hitbox covers:

- spike: death if the hitbox overlaps the tile shrunk by 4 px on every side;
- goal: remember it for 4.8;
- star: collect it. Star number *n* in reading order is bit *n*;
- spring: if `vy >= 0` and the feet are more than 8 px below the tile's top, it
  fires. After all tiles, a fired spring sets `vy = -2048`, `coyote = 0`, and
  clears grounded and cuttable.

**4.7 Hazards.** A hazard is at `A + (B - A) · u / (period / 2)` per axis, with
`t = (tick + phase) mod period` and `u = min(t, period - t)`. A and B are first
converted to subpixels (half tiles · 2,048); the product is then divided,
rounding towards zero. Death if the
distance between its centre and the hitbox's centre is less than 11 px
horizontally and less than 13 px vertically.

**4.8 End.** Death by falling if `y >= height · 4096`. Then the first that
applies: dead; cleared, if the goal was touched and every star is collected;
timed out, if `tick` is 3,600; otherwise the run goes on. If several things
kill on one tick, the reported cause is the last of spike, hazard, fall.

**4.9 Hash.** See section 5.

## 5. State hash

`mix(h, w) = rotate_left((h XOR w) · 0x9e3779b97f4a7c15, 29)` on 64-bit
unsigned values. The hash starts at `0x52554e4241434b31`. Every tick, including
the last, mixes in three words, each written low part first:

1. `x`, `y` (32 bits each)
2. `vx`, `vy` (32 bits each)
3. `stars`, `coyote`, `buffer`, `flags`, `status`, `death` (8 bits each), 0

Flags: 1 grounded, 2 jump-held, 4 cuttable, 8 facing-left. Status: 0 running,
1 cleared, 2 dead, 3 timed out. Death: 0 none, 1 spike, 2 hazard, 3 fall.

It is a fingerprint for comparing two replays of the same inputs, not a
cryptographic hash. Nothing in the contracts trusts one that a user supplies.

## 6. State in memory

`engine.wasm` exposes the state as 40 bytes, which can be copied to save and
restore a run: `hash` u64 at 0, `x` i32 at 8, `y` at 12, `vx` at 16, `vy` at 20,
`tick` u32 at 24, then one byte each from 28: `stars`, `coyote`, `buffer`,
`flags`, `status`, `death`, and six zero bytes.

## 7. Commitment

The value given to the hub's `commit` is
`sha256("run-it-back/run1" | player | level | salt | inputs)`: 16 ASCII bytes,
the two addresses as XDR `ScVal`s, a 32-byte random salt, and the input log.
