// Deterministic random levels and input logs, plus hand-made ones, for the
// parity check. The same seed always gives the same cases.
import { BUTTON, STATUS, TILE, encodeLevel, levelFromArt } from "../../engine-web/engine.mjs";
import { LEVELS } from "../../levels/levels.mjs";
import { SHIPPED } from "../../levels/shipped.mjs";

/** mulberry32: returns a function giving integers in 0..n-1. */
export function generator(seed) {
  return (n) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

/** Mostly open space; `small` rooms make every run meet more tiles. */
function randomLevel(rand, small) {
  const width = 4 + rand(small ? 13 : 93);
  const height = 4 + rand(small ? 7 : 21);
  const tiles = Array.from({ length: width * height }, (_, i) => {
    if (i >= width * (height - 1) && rand(12) !== 0) return TILE.SOLID;
    const roll = rand(100);
    if (roll < 12) return TILE.SOLID;
    if (roll < 14) return TILE.SPIKE;
    if (roll < 18) return TILE.ONE_WAY;
    if (roll < 20) return TILE.SPRING;
    return TILE.EMPTY;
  });
  const cells = Array.from(tiles.keys());
  const place = (code) => {
    tiles[cells.splice(rand(cells.length), 1)[0]] = code;
  };
  place(TILE.SPAWN);
  place(TILE.GOAL);
  for (let n = rand(5); n > 0; n--) place(TILE.STAR);
  const hazards = Array.from({ length: rand(9) }, () => {
    const point = () => [rand(2 * width + 1), rand(2 * height + 1)];
    const period = 2 * (1 + rand(1800));
    return { a: point(), b: point(), period, phase: rand(period) };
  });
  return encodeLevel({ width, height, tiles, hazards });
}

function randomInputs(rand) {
  const target = rand(4) === 0 ? 3600 : 1 + rand(3600);
  const log = [];
  for (let ticks = 0; ticks < target; ) {
    const run = Math.min(1 + rand(32), target - ticks);
    const buttons = rand(3) === 0 ? rand(8) : 2 | (rand(2) << 2);
    log.push(buttons | ((run - 1) << 3));
    ticks += run;
  }
  return Uint8Array.from(log);
}

/** `count` random cases: mostly valid, one in 20 with a damaged byte. */
export function randomCases(count, { seed = 2026, small = false } = {}) {
  const rand = generator(seed);
  return Array.from({ length: count }, (_, i) => {
    const level = randomLevel(rand, small);
    if (i % 20 === 19) level[rand(Math.min(level.length, 64))] = rand(256);
    return { name: `random ${i}`, level, inputs: randomInputs(rand) };
  });
}

/** Runs that clear the small levels in levels/levels.mjs, found by tools/solver.mjs. */
const SMALL_LEVEL_RUNS = {
  "First Steps": "fa7a1efa7a1c1e1c1eda1efa9a",
  "Star Hop": "362c1eba9e9abefa5abe5a7eda1eba",
  "Saw Alley": "fa9a1eda1c1d4a180918befa1eba1eca",
  "Spring Shaft": "fa3a7efa18191a38799d797d59181a5e181a181a181e1c7e3a3e92",
  "Overhang": "fafafafa028e1a3e3a0efa0a",
};

/** Runs that clear: one for each small level, and three for each level of the game. */
export function clearingCases() {
  return [
    ...LEVELS.map(({ name, bytes }) => ({
      name, level: bytes, inputs: Uint8Array.from(Buffer.from(SMALL_LEVEL_RUNS[name], "hex")),
    })),
    ...SHIPPED.flatMap(({ name, level, opening, confident, best }) => [
      { name: `${name}, opening`, level, inputs: opening },
      { name: `${name}, confident`, level, inputs: confident },
      { name: `${name}, best`, level, inputs: best },
    ]),
  ];
}

/**
 * The most expensive clear we know how to build: the largest level, eight
 * hazards that always share the player's column (so both of their coordinates
 * are computed), a different input byte on every tick, and a player who bounces
 * across eight star tiles, the slowest tiles to check. Two cases leave for the
 * goal, after 10 and after 59 seconds; the last never leaves and times out.
 */
export function heaviestCases(engine) {
  const width = 96;
  const rows = Array.from({ length: 24 }, () => ".".repeat(width));
  const put = (y, x, art) => {
    rows[y] = rows[y].slice(0, x) + art + rows[y].slice(x + art.length);
  };
  for (let y = 17; y < 22; y++) put(y, 40, "#..#");
  for (let y = 18; y < 22; y++) put(y, 40, "#**#");
  put(22, 40, "#S....G");
  put(23, 0, "#".repeat(width));
  const hazards = Array.from({ length: 8 }, (_, i) => ({
    a: [84, 9], b: [84, 1 + i], period: 3600, phase: i,
  }));
  const level = levelFromArt(rows, { name: "Heaviest run, 60 seconds", hazards });

  const { LEFT, RIGHT, JUMP } = BUTTON;
  const { TILE: tile } = engine.constants;
  const play = (name, leaveAt, expected) => {
    const sim = engine.play(level);
    const log = [];
    for (let status = STATUS.RUNNING; status === STATUS.RUNNING; ) {
      const { x, y } = sim.state;
      const leaving = log.length > leaveAt;
      // Drift left and right inside the shaft, and mash jump.
      const drifting = x > 42.5 * tile || y > 21 * tile || log.length % 14 < 7;
      const buttons = leaving ? RIGHT : (drifting ? LEFT : RIGHT) | (log.length % 26 < 25 ? JUMP : 0);
      log.push(buttons);
      status = sim.step(buttons);
    }
    if (sim.state.status !== expected) throw new Error(`${name} no longer ends as intended`);
    return { name, level, inputs: Uint8Array.from(log) };
  };
  return [
    play("heavy 600", 566, STATUS.CLEARED),
    play("heaviest clear", 3520, STATUS.CLEARED),
    play("heaviest 3600", Infinity, STATUS.TIMED_OUT),
  ];
}
