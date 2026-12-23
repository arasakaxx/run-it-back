// Where the view is. The rules, in order of strength: the bear is always in the
// clear part of the screen; a drop shows its floor before the bear gets there;
// the view stays inside the level; and otherwise it moves gently.
// Lengths are art pixels. No DOM, so tests/web.test.mjs can fly it over every level.
import { TILE } from "../vendor/engine.mjs";

const TILE_PX = 16;
export const LOW_SHARE = 0.62; // a level lower than the view stands on the lower part of the screen
const HEADROOM = 34; // wanted above the feet: the bear and a little air
const LEAST_HEADROOM = 22; // never less: the bear with its rim, stretched by a jump
const LEAST_FOOTROOM = 10;
const FLOOR_SHOWN = 20; // how much ground to show under a landing
const PROBES = [0, 1, 2, 3]; // tiles ahead in which to look for the floor

export class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.lead = 0;
    this.jump();
  }
  /** Go straight to the target next time, instead of easing there. */
  jump() {
    this.fresh = true;
  }

  /**
   * hero: { x, y (feet), vx } in art pixels, vx per tick. level: as from openLevel.
   * screen: { width, free (height not under controls), hud (height under the numbers) }.
   */
  follow(hero, level, screen, dt) {
    const ease = (rate) => (this.fresh ? 1 : 1 - Math.exp(-rate * dt));
    const [width, height] = [level.width * TILE_PX, level.height * TILE_PX];
    // A narrow screen needs relatively more of itself ahead of the runner.
    const reach = Math.min(20, 9 + screen.width * 0.045);
    this.lead += ((this.fresh ? 0 : hero.vx * reach) - this.lead) * ease(2.6);

    const x = within(hero.x + this.lead - screen.width / 2, width, screen.width, 0.5);
    const highest = hero.y - HEADROOM - screen.hud;
    let y = within(hero.y - screen.free * 0.6, height, screen.free, LOW_SHARE, -screen.hud);
    const floor = floorAhead(level, hero);
    const deep = floor !== null && floor + FLOOR_SHOWN - screen.free > y;
    if (deep) y = Math.max(y, Math.min(floor + FLOOR_SHOWN - screen.free, hero.y - LEAST_HEADROOM - screen.hud));
    else y = Math.min(y, highest);

    this.x += (x - this.x) * ease(9);
    this.y += (y - this.y) * ease(y > this.y ? 8 : 6);
    // Springs and long falls are faster than any gentle camera.
    this.y = Math.min(this.y, hero.y - LEAST_HEADROOM - screen.hud);
    this.y = Math.max(this.y, hero.y + LEAST_FOOTROOM - screen.free);
    this.x = Math.min(Math.max(this.x, hero.x + TILE_PX - screen.width), hero.x - TILE_PX);
    this.x = within(this.x, width, screen.width, 0.5);
    this.fresh = false;
  }
}

/** Keep `at` inside a level of this size; one smaller than the view stays put. */
export function within(at, size, view, share, lowest = 0) {
  return size <= view ? (size - view) * share : Math.min(Math.max(at, lowest), size - view);
}

/** The deepest floor under the next few tiles, or null over an open pit. */
export function floorAhead(level, { x, y, vx }) {
  const direction = Math.sign(vx);
  const floors = PROBES.map((n) => floorUnder(level, x + direction * n * TILE_PX, y)).filter((floor) => floor !== null);
  return floors.length ? Math.max(...floors) : null;
}

function floorUnder({ width, height, tiles }, x, y) {
  const column = Math.floor(x / TILE_PX);
  if (column < 0 || column >= width) return null;
  for (let row = Math.max(0, Math.floor((y + 4) / TILE_PX)); row < height; row++) {
    const tile = tiles[row * width + column];
    if (tile === TILE.SOLID || tile === TILE.ONE_WAY) return row * TILE_PX;
  }
  return null;
}
