// Draws one level on one canvas: whole-number pixel scale, smooth movement.
import { TILE } from "../vendor/engine.mjs";
import { BEAR, BURR, COLOR, GHOST, drawArrow, drawFirefly, drawLantern, drawSpring } from "./sprites.mjs";
import { Camera, LOW_SHARE, within } from "./camera.mjs";
import { Backdrop, MARGIN, paintGround } from "./scenery.mjs";

const TILE_PX = 16;
const UNIT = 1 / 256; // one subpixel, in art pixels
/** The part of a level that should fit on screen; the scale is chosen for it. */
const WANTED_VIEW = { width: 304, height: 176 };
const WANTED_UPRIGHT = { width: 226, height: 176 }; // a phone held upright: closer, or the cub is tiny
const WANTED_LOW = { width: 304, height: 215 }; // a phone held sideways: farther, or a drop does not fit
const LOW_SCREEN = 480; // CSS pixels
const PLAYER = { width: 10, height: 14 };
/** From the middle of the bear to the middle of the guide's arrow: past the bear, however it stretches. */
const ARROW_AWAY = { level: { x: 26, y: 0 }, up: { x: 21, y: 20 } };
const ARROW_HALF = 6;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d", { alpha: false });
    this.camera = new Camera();
    this.side = 0;
    this.scene = 0;
    this.startFeet = 0;
    this.covered = { top: 72, bottom: 0 }; // CSS pixels of the canvas that lie under numbers and controls
    this.resize();
  }

  /** Match the canvas to its size on the page. Call when that changes. */
  resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    const low = window.innerHeight <= LOW_SCREEN;
    const wanted = low ? WANTED_LOW : height > width ? WANTED_UPRIGHT : WANTED_VIEW;
    this.scale = Math.max(1, Math.floor(Math.min(width / wanted.width, height / wanted.height)));
    this.view = { width: width / this.scale, height: height / this.scale };
    this.screen = {
      width: this.view.width - (this.side * ratio) / this.scale,
      free: this.view.height - (this.covered.bottom * ratio) / this.scale,
      hud: (this.covered.top * ratio) / this.scale,
    };
    this.#paintBackdrop();
    this.camera.jump();
  }
  /** The result card covers this many CSS pixels on the right; the view glides aside for it. */
  setSide(pixels) {
    this.side = pixels;
    this.screen.width = this.view.width - (pixels * (window.devicePixelRatio || 1)) / this.scale;
  }
  /** Keep the bear clear of what covers the top and the bottom of the canvas. */
  setCovered({ top, bottom }) {
    if (this.covered.top === top && this.covered.bottom === bottom) return;
    this.covered = { top, bottom };
    this.resize();
  }
  /**
   * The mountains stand a little below the ground the bear starts on when the
   * whole level is in view, and otherwise near the bottom of the screen.
   */
  #paintBackdrop() {
    const high = (this.level?.height ?? 10) * TILE_PX;
    const { free } = this.screen;
    const horizon = high <= free ? (this.startFeet + high - TILE_PX) / 2 - within(0, high, free, LOW_SHARE) : free * 0.84;
    this.backdrop = new Backdrop(Math.ceil(this.view.width), Math.ceil(this.view.height), Math.round(horizon), this.scene);
  }

  /** `level` as made by openLevel; `scene` is the time of night, see scenery.mjs. */
  setLevel(level, scene = 0) {
    this.level = level;
    this.scene = scene;
    this.startFeet = (Math.floor(level.tiles.indexOf(TILE.SPAWN) / level.width) + 1) * TILE_PX;
    this.ground = paintGround(level);
    this.#paintBackdrop();
    const placed = (code) => level.tiles.flatMap((tile, i) =>
      tile === code ? [{ i, x: (i % level.width) * TILE_PX, y: Math.floor(i / level.width) * TILE_PX }] : []);
    this.springs = placed(TILE.SPRING);
    this.goals = placed(TILE.GOAL);
    this.stars = placed(TILE.STAR);
    this.camera.jump();
  }

  /** Move the camera with the hero (art pixels). */
  follow(hero, dt) {
    this.camera.follow(hero, this.level, this.screen, dt);
  }

  /**
   * scene: { starsTaken, hazards: [{x, y}], hero, ghosts: [], effects, time, arrow }
   * hero and ghosts: { x, y (feet, art pixels), pose, left, alpha }. arrow: see guide.mjs.
   */
  draw({ starsTaken, hazards, hero, ghosts, effects, time, arrow }) {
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

    const missing = this.stars.filter((_, n) => !(starsTaken & (1 << n))).length;
    for (const { x, y } of this.goals) drawLantern(context, x, y, missing, time);
    for (const { i, x, y } of this.springs) drawSpring(context, x, y, effects.springStretch(i));
    this.stars.forEach(({ x, y, i }, n) => {
      if (starsTaken & (1 << n)) return;
      const bob = Math.round(Math.sin(time * 3 + i) * 1.4);
      drawFirefly(context, x, y + bob, time, n);
    });
    this.#paths();
    for (const { x, y } of hazards) {
      context.drawImage(BURR[Math.floor(time * 9) % 2], snap(x) - 10, snap(y) - 10);
    }
    for (const ghost of ghosts) this.#bear(GHOST, ghost, { x: 1, y: 1 }, snap);
    if (hero) this.#bear(BEAR, hero, effects.scale, snap);
    if (hero && arrow) this.#arrow(hero, arrow, effects.calm ? 0 : Math.sin(time * 5) * 1.5, snap);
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

  /** Beside the bear, and always below the numbers over the level. `nudge` moves it along its direction. */
  #arrow(hero, arrow, nudge, snap) {
    const { context, camera, screen } = this;
    const away = arrow.up ? ARROW_AWAY.up : ARROW_AWAY.level;
    const y = Math.max(hero.y - 8 - away.y - (arrow.up ? nudge : 0), camera.y + screen.hud + ARROW_HALF);
    context.globalAlpha = arrow.alpha;
    drawArrow(context, snap(hero.x + (arrow.left ? -1 : 1) * (away.x + nudge)), snap(y), arrow);
    context.globalAlpha = 1;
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
