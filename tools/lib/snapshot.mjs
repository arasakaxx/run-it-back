// Reads and edits engine snapshots (SPEC.md section 6) without building objects,
// which is what makes searching a few million states practical.
import { FLAG, LIMITS, STATUS, TILE, decodeLevel } from "../../engine-web/engine.mjs";

export const T = 4096; // one tile, in subpixels
export const PLAYER_W = 2560;
export const PLAYER_H = 3584;

const X = 2, Y = 3, VX = 4, VY = 5, TICK = 6; // indices into an Int32Array
const STARS = 28, COYOTE = 29, FLAGS = 31, STATUS_AT = 32;

/** The fields a search looks at. `snap` is what sim.save() returned. */
export function read(snap) {
  const words = new Int32Array(snap.buffer, snap.byteOffset, 10);
  const flags = snap[FLAGS];
  return {
    x: words[X], y: words[Y], vx: words[VX], vy: words[VY], tick: words[TICK],
    stars: snap[STARS], coyote: snap[COYOTE], flags,
    grounded: (flags & FLAG.GROUNDED) !== 0, status: snap[STATUS_AT],
  };
}

/** A copy with some fields changed. For analysis only: such a state may be unreachable. */
export function patched(snap, { vx, stars, status } = {}) {
  const copy = snap.slice();
  if (vx !== undefined) new Int32Array(copy.buffer)[VX] = vx;
  if (stars !== undefined) copy[STARS] = stars;
  if (status !== undefined) copy[STATUS_AT] = status;
  return copy;
}

/** Whether the hitbox, swept from one position to the next, touches a tile. */
export function sweeps(from, to, [col, row]) {
  return Math.min(from.x, to.x) < (col + 1) * T && Math.max(from.x, to.x) + PLAYER_W > col * T
    && Math.min(from.y, to.y) < (row + 1) * T && Math.max(from.y, to.y) + PLAYER_H > row * T;
}

/** Tile positions, as [column, row], of one kind of tile in reading order. */
export function find(level, code) {
  const { width, tiles } = decodeLevel(level);
  return tiles.flatMap((tile, i) => (tile === code ? [[i % width, Math.floor(i / width)]] : []));
}

export const starsOf = (level) => find(level, TILE.STAR);

/** Ticks after which all hazards are back where they were; 1 without hazards. */
export function hazardCycle(level) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  return decodeLevel(level).hazards.reduce((all, { period }) => (all * period) / gcd(all, period), 1);
}

/** Same generator as scripts/lib/cases.mjs, giving numbers in [0, 1). */
export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export { LIMITS, STATUS, TILE };
