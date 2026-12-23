// The world behind and under the level: first light over a mountain trail,
// the rock and moss of the ground, and everything that does not move.
import { TILE } from "../vendor/engine.mjs";
import { COLOR, canvasOf, drawPlank, drawSpikes } from "./sprites.mjs";

const TILE_PX = 16;
export const MARGIN = Object.freeze({ x: 26, top: 18, bottom: 16 }); // tiles painted around the level

/**
 * The walk goes through one night. Colours from the top of the sky down; then the
 * three mountain ranges, far to near, each with its lighter edge. The nearest one
 * stays clearly lighter than the rock of the level.
 */
const SCENES = [
  { // dusk
    sky: ["#34406e", "#474f82", "#625f94", "#8571a0", "#ab86a4", "#d09ca0", "#ecb497", "#f8cb92", "#fde0a4"],
    ranges: [["#a893b0", "#cbb3bd"], ["#8079a3", "#9a90b3"], ["#5f6390", "#7277a2"]],
    light: ["#fff0c4", "#ffd996"], stars: 0,
  },
  { // night
    sky: ["#172045", "#1c2751", "#23305d", "#2b3b6a", "#354877", "#415784", "#4f6790", "#60799c", "#748ba7"],
    ranges: [["#7389b0", "#90a4c4"], ["#5d749e", "#7389b0"], ["#4c628d", "#5f76a1"]],
    light: ["#f6f3e0", "#dfe3dc"], stars: 60,
  },
  { // midnight
    sky: ["#0f2038", "#132845", "#183253", "#1f3e60", "#294c6d", "#355b79", "#446c85", "#567e91", "#6b929d"],
    ranges: [["#6b919c", "#88abb2"], ["#557c8c", "#6b929f"], ["#456a7d", "#587e90"]],
    light: ["#eef4ea", "#d2ded9"], stars: 90,
  },
  { // first light
    sky: ["#38517c", "#44618d", "#54759d", "#6b8bab", "#8aa4b8", "#adbcc0", "#d3cfbd", "#efd6ae", "#f8cf9d"],
    ranges: [["#9db0bd", "#c3ccca"], ["#768fa3", "#8ca3b3"], ["#54708a", "#66839b"]],
    light: ["#fff1c9", "#ffe3a8"], stars: 0,
  },
];
const WALK = [0, 0, 1, 1, 2, 2, 2, 3];
/** The time of night for the hub's n-th level: every eight levels are one night. */
export const sceneOf = (id) => WALK[id % WALK.length];
export const skyColor = (scene) => SCENES[scene].sky[6];

/** Shapes of the ranges: `base` is relative to the horizon. */
const RANGES = [
  { base: -49, height: 46, seed: 3, speed: 0.06, trees: 0 },
  { base: -25, height: 38, seed: 8, speed: 0.12, trees: 0 },
  { base: 4, height: 30, seed: 5, speed: 0.22, trees: 1 },
];
const RANGE_WIDTH = 512;
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

/** A repeatable number from 0 to 1 for a place. */
export function noise(x, y, salt = 0) {
  let n = Math.imul(x + 311, 374761393) ^ Math.imul(y + 947, 668265263) ^ Math.imul(salt + 13, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1103515245);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

/** Sky and mountains for a view of this size, in art pixels. `horizon` is where they meet the ground. */
export class Backdrop {
  constructor(width, height, horizon, scene) {
    const { sky, ranges, light, stars } = SCENES[scene];
    this.light = light;
    this.horizon = horizon;
    this.width = width;
    this.height = height;
    this.sky = canvasOf(8, height);
    const context = this.sky.getContext("2d");
    const band = (horizon * 1.09) / sky.length;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < 8; x++) {
        // Ordered dither between bands keeps the gradient in the pixel style.
        const dither = (BAYER[y % 4][x % 4] / 16 - 0.5) * 0.6;
        const index = Math.min(sky.length - 1, Math.max(0, Math.round(y / band - 0.5 + dither)));
        context.fillStyle = sky[index];
        context.fillRect(x, y, 1, 1);
      }
    }
    this.ranges = RANGES.map((range, n) => ({ ...range, canvas: mountains(range, ranges[n], height, horizon) }));
    this.stars = Array.from({ length: stars }, (_, n) => ({
      x: Math.floor(noise(n, 1) * width), y: Math.floor(noise(n, 2) ** 1.4 * horizon * 0.7), size: noise(n, 3) > 0.85 ? 2 : 1,
    }));
  }

  draw(context, camera) {
    context.fillStyle = context.createPattern(this.sky, "repeat-x");
    context.fillRect(0, 0, this.width, this.height);
    context.fillStyle = this.light[0];
    for (const { x, y, size } of this.stars) context.fillRect(x, y, size, size);
    this.#light(context);
    for (const { canvas, speed } of this.ranges) {
      const shift = -(((camera.x * speed) % RANGE_WIDTH) + RANGE_WIDTH) % RANGE_WIDTH;
      const drop = -camera.y * speed * 0.5;
      for (let x = shift; x < this.width; x += RANGE_WIDTH) context.drawImage(canvas, x, drop);
    }
  }

  /** The sun or the moon. */
  #light(context) {
    const [x, y, r] = [Math.round(this.width * 0.74), Math.round(this.horizon - 70), 17];
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.round(Math.sqrt(r * r - dy * dy));
      context.fillStyle = dy < 2 ? this.light[0] : this.light[1];
      if (dy > 3 && dy % 4 === 0) continue; // thin mist across the lower half
      context.fillRect(x - half, y + dy, half * 2, 1);
    }
  }
}

function mountains({ base, height, seed, trees }, [color, edge], viewHeight, horizon) {
  const canvas = canvasOf(RANGE_WIDTH, viewHeight + 60);
  const context = canvas.getContext("2d");
  const wave = (x, turns, phase) => Math.sin((x / RANGE_WIDTH) * Math.PI * 2 * turns + phase);
  for (let x = 0; x < RANGE_WIDTH; x++) {
    const ridge =
      wave(x, 2, seed) * 0.5 + Math.abs(wave(x, 3, seed * 2)) * 0.6 + wave(x, 7, seed * 3) * 0.16 + wave(x, 17, seed) * 0.06;
    let top = Math.round(horizon + base - ridge * height);
    if (trees) {
      const cell = Math.floor(x / 7);
      const tall = 5 + Math.floor(noise(cell, seed) * 7);
      if (noise(cell, seed, 2) > 0.3) top -= Math.max(0, tall - Math.abs((x % 7) - 3) * 3);
    }
    context.fillStyle = color;
    context.fillRect(x, top, 1, canvas.height - top);
    context.fillStyle = edge;
    context.fillRect(x, top, 1, trees ? 1 : 2);
  }
  return canvas;
}

/**
 * The level's fixed tiles on one canvas, with the rock walls that close it on
 * both sides and the ground continued below, exactly as the engine has them.
 */
export function paintGround(level, margin = MARGIN) {
  const { width, height, tiles } = level;
  const canvas = canvasOf((width + 2 * margin.x) * TILE_PX, (height + margin.top + margin.bottom) * TILE_PX);
  const context = canvas.getContext("2d");
  const at = (x, y) => (y < 0 || y >= height || x < 0 || x >= width ? undefined : tiles[y * width + x]);
  const solid = (x, y) => {
    if (x < 0 || x >= width) return true;
    if (y < 0) return at(x, 0) === TILE.SOLID && fullRow(level, 0);
    return at(x, Math.min(y, height - 1)) === TILE.SOLID;
  };
  for (let y = -margin.top; y < height + margin.bottom; y++) {
    for (let x = -margin.x; x < width + margin.x; x++) {
      const px = (x + margin.x) * TILE_PX;
      const py = (y + margin.top) * TILE_PX;
      if (solid(x, y)) paintRock(context, px, py, x, y, solid);
      else if (y >= height) paintPit(context, px, py, y - height);
      const tile = at(x, y);
      if (tile === TILE.SPIKE) drawSpikes(context, px, py, !solid(x, y + 1) && solid(x, y - 1));
      if (tile === TILE.ONE_WAY) drawPlank(context, px, py, at(x - 1, y) !== tile, at(x + 1, y) !== tile);
    }
  }
  return canvas;
}

const fullRow = ({ width, tiles }, y) =>
  tiles.slice(y * width, (y + 1) * width).every((tile) => tile === TILE.SOLID);

function paintRock(context, px, py, x, y, solid) {
  const open = { up: !solid(x, y - 1), down: !solid(x, y + 1), left: !solid(x - 1, y), right: !solid(x + 1, y) };
  context.fillStyle = COLOR.rock;
  context.fillRect(px, py, TILE_PX, TILE_PX);
  context.fillStyle = COLOR.rockDark;
  for (let n = 0; n < 3; n++) {
    if (noise(x, y, n) < 0.45) continue;
    const w = 2 + Math.floor(noise(x, y, n + 5) * 4);
    context.fillRect(px + 2 + Math.floor(noise(x, y, n + 10) * 9), py + 4 + n * 4, w, 1);
  }
  context.fillStyle = COLOR.rockLight;
  if (noise(x, y, 20) > 0.7) context.fillRect(px + 3 + Math.floor(noise(x, y, 21) * 8), py + 6, 3, 2);
  if (open.left) context.fillRect(px, py, 1, TILE_PX);
  context.fillStyle = COLOR.rockDark;
  if (open.right) context.fillRect(px + 14, py, 2, TILE_PX);
  if (open.down) context.fillRect(px, py + 14, TILE_PX, 2);
  if (!open.up) return;
  for (let column = 0; column < TILE_PX; column++) {
    const depth = 3 + Math.floor(noise(x * TILE_PX + column, y, 30) * 3);
    context.fillStyle = COLOR.moss;
    context.fillRect(px + column, py, 1, depth);
    context.fillStyle = COLOR.mossDark;
    context.fillRect(px + column, py + depth, 1, 1);
  }
  context.fillStyle = COLOR.mossLight;
  context.fillRect(px, py, TILE_PX, 1);
}

/** Open air under the level fades into mist: falling in there is a fall. */
function paintPit(context, px, py, depth) {
  context.fillStyle = `rgba(36, 47, 69, ${Math.min(0.85, 0.35 + depth * 0.12)})`;
  context.fillRect(px, py, TILE_PX, TILE_PX);
}
