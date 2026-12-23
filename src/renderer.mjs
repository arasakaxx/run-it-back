// Draws one level on one canvas: whole-number pixel scale, smooth movement.
import { TILE } from "../vendor/engine.mjs";
import { BEAR, BURR, COLOR, GHOST, STAR, drawFlag, drawSpring } from "./sprites.mjs";
import { Backdrop, MARGIN, paintGround } from "./scenery.mjs";

const TILE_PX = 16;
const UNIT = 1 / 256; // one subpixel, in art pixels
/** The part of a level that should fit on screen; the scale is chosen for it. */
const WANTED_VIEW = { width: 304, height: 176 };
const WANTED_UPRIGHT = { width: 226, height: 176 }; // a phone held upright: closer, or the cub is tiny
const LOW_SHARE = 0.62;
const HUD_HEIGHT = 72; // CSS pixels at the top of the canvas that hold the numbers
const HEADROOM = 34; // art pixels kept above the hero, who may jump out of the top of a level
const PLAYER = { width: 10, height: 14 };

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d", { alpha: false });
    this.camera = { x: 0, y: 0, lead: 0, fresh: true };
    this.covered = 0; // CSS pixels at the bottom of the canvas that lie under controls
    this.resize();
  }

  /** Match the canvas to its size on the page. Call when that changes. */
  resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    const wanted = height > width ? WANTED_UPRIGHT : WANTED_VIEW;
    this.scale = Math.max(1, Math.floor(Math.min(width / wanted.width, height / wanted.height)));
    this.view = { width: width / this.scale, height: height / this.scale };
    this.free = this.view.height - (this.covered * ratio) / this.scale;
    this.hud = (HUD_HEIGHT * ratio) / this.scale;
    this.#paintBackdrop();
    this.camera.fresh = true;
  }
  /** Keep the level clear of controls that cover the bottom of the canvas. */
  setCovered(pixels) {
    if (this.covered === pixels) return;
    this.covered = pixels;
    this.resize();
  }
  /** The mountains stand on the level's ground when the whole height is in view. */
  #paintBackdrop() {
    const high = (this.level?.height ?? 10) * TILE_PX;
    const horizon = high <= this.free ? high - TILE_PX - this.#inside(0, high, this.free, LOW_SHARE) : this.free * 0.84;
    this.backdrop = new Backdrop(Math.ceil(this.view.width), Math.ceil(this.view.height), Math.round(horizon));
  }

  /** `level` as made by openLevel. */
  setLevel(level) {
    this.level = level;
    this.ground = paintGround(level);
    this.#paintBackdrop();
    const placed = (code) => level.tiles.flatMap((tile, i) =>
      tile === code ? [{ i, x: (i % level.width) * TILE_PX, y: Math.floor(i / level.width) * TILE_PX }] : []);
    this.springs = placed(TILE.SPRING);
    this.goals = placed(TILE.GOAL);
    this.stars = placed(TILE.STAR);
    this.camera.fresh = true;
  }

  /** Move the camera towards the hero (art pixels), staying inside the level. */
  follow(hero, dt) {
    const { camera, view, level } = this;
    const ease = (rate) => (camera.fresh ? 1 : 1 - Math.exp(-rate * dt));
    camera.lead += (hero.vx * 14 - camera.lead) * ease(2.2);
    const target = {
      x: this.#inside(hero.x + camera.lead - view.width / 2, level.width * TILE_PX, view.width, 0.5),
      // A level lower than the view stands on the lower part of the screen.
      y: this.#inside(hero.y - this.free * 0.55, level.height * TILE_PX, this.free, LOW_SHARE, -this.hud),
    };
    target.y = Math.min(target.y, hero.y - HEADROOM - this.hud);
    camera.x += (target.x - camera.x) * ease(9);
    camera.y += (target.y - camera.y) * ease(7);
    camera.fresh = false;
  }
  /** Keep `at` within a level of this size; one smaller than the view stays put. */
  #inside(at, size, view, share, lowest = 0) {
    return size <= view ? (size - view) * share : Math.min(Math.max(at, lowest), size - view);
  }

  /**
   * scene: { starsTaken, goalOpen, hazards: [{x, y}], hero, ghosts: [], effects, time }
   * hero and ghosts: { x, y (feet, art pixels), pose, left, alpha }.
   */
  draw({ starsTaken, goalOpen, hazards, hero, ghosts, effects, time }) {
    const { context, camera, scale, view } = this;
    const { shake } = effects;
    // Snapping to screen pixels, not art pixels, keeps slow movement smooth.
    const snap = (value) => Math.round(value * scale) / scale;
    const left = snap(camera.x + shake.x);
    const top = snap(camera.y + shake.y);

    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.imageSmoothingEnabled = false;
    this.backdrop.draw(context, camera);
    context.translate(-left, -top);
    context.drawImage(this.ground, -MARGIN.x * TILE_PX, -MARGIN.top * TILE_PX);

    for (const { x, y } of this.goals) drawFlag(context, x, y, goalOpen, time);
    for (const { i, x, y } of this.springs) drawSpring(context, x, y, effects.springStretch(i));
    this.stars.forEach(({ x, y, i }, n) => {
      if (starsTaken & (1 << n)) return;
      const bob = Math.round(Math.sin(time * 3 + i) * 1.4);
      context.drawImage(STAR, x + 1, y + 1 + bob);
    });
    this.#paths();
    for (const { x, y } of hazards) {
      context.drawImage(BURR[Math.floor(time * 9) % 2], snap(x) - 10, snap(y) - 10);
    }
    for (const ghost of ghosts) this.#bear(GHOST, ghost, { x: 1, y: 1 }, snap);
    if (hero) this.#bear(BEAR, hero, effects.scale, snap);
    for (const p of effects.particles) {
      context.globalAlpha = Math.min(1, (1 - p.age / p.life) * 2);
      context.fillStyle = p.color;
      context.fillRect(snap(p.x - p.size / 2), snap(p.y - p.size / 2), p.size, p.size);
    }
    context.globalAlpha = 1;
  }

  #bear(frames, { x, y, pose, left, alpha = 1 }, stretch, snap) {
    const { context } = this;
    const frame = frames[pose];
    context.save();
    context.globalAlpha = alpha;
    context.translate(snap(x), snap(y));
    context.scale(left ? -stretch.x : stretch.x, stretch.y);
    context.drawImage(frame, -9, -17);
    context.restore();
  }

  /** Dotted lines show where each burr is going. */
  #paths() {
    const { context } = this;
    context.fillStyle = COLOR.redLight;
    for (const { a, b } of this.level.hazards) {
      const [ax, ay, bx, by] = [...a, ...b].map((half) => half * 8);
      const length = Math.hypot(bx - ax, by - ay);
      const dots = Math.floor(length / 8);
      context.globalAlpha = 0.65;
      for (let n = 0; n <= dots; n++) {
        const t = dots ? n / dots : 0;
        context.fillRect(Math.round(ax + (bx - ax) * t) - 1, Math.round(ay + (by - ay) * t) - 1, 2, 2);
      }
    }
    context.globalAlpha = 1;
  }

  /** Where a point of the page is in the level, in tiles (not rounded). */
  tileAt({ clientX, clientY }) {
    const box = this.canvas.getBoundingClientRect();
    const perCss = this.canvas.width / box.width / this.scale;
    return {
      x: ((clientX - box.left) * perCss + this.camera.x) / TILE_PX,
      y: ((clientY - box.top) * perCss + this.camera.y) / TILE_PX,
    };
  }
}

/** Feet and centre of a state, in art pixels. */
export function feetOf(state) {
  return { x: state.x * UNIT + PLAYER.width / 2, y: state.y * UNIT + PLAYER.height };
}

/** A drawable bear between two states. */
export function bearBetween(before, now, fraction, pose, alpha = 1) {
  const [from, to] = [feetOf(before), feetOf(now)];
  return {
    x: from.x + (to.x - from.x) * fraction,
    y: from.y + (to.y - from.y) * fraction,
    vx: now.vx * UNIT, pose, left: now.facingLeft, alpha,
  };
}

export const hazardsBetween = (before, now, fraction) =>
  now.map((to, i) => ({
    x: (before[i].x + (to.x - before[i].x) * fraction) * UNIT,
    y: (before[i].y + (to.y - before[i].y) * fraction) * UNIT,
  }));
