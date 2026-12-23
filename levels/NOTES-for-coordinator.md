# Notes for the coordinator

From building the levels. No engine bug was found.

## Switching the scripts to the shipped levels

`levels/shipped.mjs` exports `SHIPPED`, an array of
`{ slug, name, intent, level, opening, confident, best, openingTicks, bestTicks, report }`.
`level` and the three logs are `Uint8Array`s, nothing has to be solved, and the
file has no imports. `levels/levels.mjs` and `solve(engine, level, options)` still
work as before, so `scripts/` can change whenever you like. The contract test
`gate_cost.rs` looks up "First Steps" in `tests/vectors.txt`; keep that fixture
level in `levels.mjs` or rename it there too.

## Physics: what I would think about (nothing changed)

1. **Records can hit a ceiling.** Nothing makes the bear faster than 640
   subpixels per tick, and jumping costs no speed. In a level that only goes right, the best
   run is "never slow down", so every good player gets the same time, and a tie
   does not take a record. My first drafts of five levels had this: their best runs
   spent 0 or 1 ticks below full speed after the start. I fixed it with level design: every shipped
   level has a turn or a climb (column "Best run below full speed"). Player-made
   levels will run into it. Cheapest help: a hint in the editor when the
   creator's own run never drops below full speed. An engine change (for example a
   small boost for jumping on the tick of landing) would give more room, at the
   price of new vectors and a new spec.
2. **A held jump rises 3.14 tiles**, not 3.3 (measured with `engine.wasm`;
   `constants.rs` says "about 3.3"). A 3-tile step therefore needs the button held
   for 16 ticks (0.27 s): 12 ticks give 2.73 tiles. It may feel like a jump that
   "should have made it". The levels use 3-tile steps only where a miss costs time,
   not a life.
3. **Short hops are short on range**: 1 tick 0.97 tiles, 4 ticks 1.59, 8 ticks
   2.26, full 3.14. That looks healthy; a person should confirm it.

## For the web game

- Two levels go above row 0: the last spring of Water Tower Row and jumps on the
  roof of Night Market Alley. The camera should not lose the bear there.
- Tin Roof Shortcut's skylight drop is 9 tiles; the floor is off screen at the
  smallest view when the drop begins. The camera should look down while falling.
- The last firefly of Cable Car at Midnight is behind the goal, so a closed goal
  has to look closed.
