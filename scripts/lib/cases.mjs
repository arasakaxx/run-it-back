// Deterministic random levels and input logs, plus hand-made ones, for the
// parity check. The same seed always gives the same cases.
import { TILE, encodeLevel, levelFromArt } from "../../engine-web/engine.mjs";
import { solve } from "../../tools/solver.mjs";
import { LEVELS } from "../../levels/levels.mjs";

/** mulberry32: returns a function giving integers in 0..n-1. */
export function generator(seed) {
  return (n) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

function randomLevel(rand) {
  const width = 4 + rand(93);
  const height = 4 + rand(21);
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
export function randomCases(count, seed = 2026) {
  const rand = generator(seed);
  return Array.from({ length: count }, (_, i) => {
    const level = randomLevel(rand);
    if (i % 20 === 19) level[rand(Math.min(level.length, 64))] = rand(256);
    return { name: `random ${i}`, level, inputs: randomInputs(rand) };
  });
}

/** Every hand-made level with a run that clears it. */
export function clearingCases(engine) {
  return LEVELS.map(({ name, bytes }) => {
    const inputs = solve(engine, bytes);
    if (!inputs) throw new Error(`the solver found no run for ${name}`);
    return { name, level: bytes, inputs };
  });
}

/**
 * The most expensive run we know how to build: the largest level, eight
 * hazards, a full 3,600 ticks with a different input byte on every tick, and a
 * player who keeps bouncing across star tiles, which are the slowest to check.
 */
export function heaviestCase() {
  const width = 96;
  const rows = Array.from({ length: 24 }, () => ".".repeat(width));
  const put = (y, x, art) => {
    rows[y] = rows[y].slice(0, x) + art + rows[y].slice(x + art.length);
  };
  for (let y = 18; y < 22; y++) put(y, 40, "#**#");
  put(17, 40, "#..#");
  put(22, 40, "#S.#");
  put(23, 0, "#".repeat(width));
  put(0, 94, "G");
  const hazards = Array.from({ length: 8 }, (_, i) => ({
    a: [1 + i, 1], b: [191 - i, 9], period: 3598, phase: 1 + i,
  }));
  const level = levelFromArt(rows, { name: "Heaviest run, 3600 ticks", hazards });
  // Alternate the direction every few ticks and mash jump.
  const inputs = Uint8Array.from({ length: 3600 }, (_, t) => (t % 14 < 7 ? 2 : 1) | (t % 34 < 26 ? 4 : 0));
  return { name: "heaviest", level, inputs };
}
