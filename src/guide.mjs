// A small arrow for a newcomer who has run past the lantern. Several levels end
// with a turn: the lantern hangs over the way back, and whoever only holds right
// comes to a wall and may not see that they have to go back. No DOM here, so
// tests/web.test.mjs can walk whole runs past it.
import { TICKS_PER_SECOND } from "./clock.mjs";
import { TILE } from "../vendor/engine.mjs";

const TILE_PX = 16;
const PAST = 1.5 * TILE_PX; // this far behind the bear, the lantern was missed
const NEAR = 14 * TILE_PX; // farther away the level is still going somewhere
const ABOVE = 4 * TILE_PX; // as high as a jump goes; from higher up the way is down, not back
const CLOSER = TILE_PX / 2; // coming this much closer than ever before is progress
export const PATIENCE = 4 * TICKS_PER_SECOND; // half as long again as the slowest recorded run needs
const FADE = TICKS_PER_SECOND / 2;

export class Guide {
  #idle = 0; // ticks past the lantern without coming closer to it, over all attempts
  #closest = Infinity;
  #feet = null; // where the bear is, while it is past the lantern

  /** `level` as made by openLevel. */
  constructor({ width, tiles, stars }) {
    const at = (code) => {
      const i = tiles.indexOf(code);
      return { x: (i % width) * TILE_PX + TILE_PX / 2, y: (Math.floor(i / width) + 1) * TILE_PX };
    };
    this.lantern = at(TILE.GOAL);
    this.onward = Math.sign(this.lantern.x - at(TILE.SPAWN).x);
    this.allStars = 2 ** stars.length - 1;
    this.oneLantern = tiles.filter((tile) => tile === TILE.GOAL).length === 1; // with more there is no telling which
  }

  /** After every tick of an attempt: the bear's feet in art pixels, and its fireflies. */
  tick(feet, stars) {
    const { lantern, onward, allStars, oneLantern } = this;
    const past = (feet.x - lantern.x) * onward;
    const missed = oneLantern && stars === allStars && past > PAST && past < NEAR && lantern.y - feet.y < ABOVE;
    this.#feet = missed ? feet : null;
    if (!missed) return;
    const away = Math.hypot(feet.x - lantern.x, feet.y - lantern.y);
    this.#idle++;
    if (away < this.#closest - CLOSER) [this.#closest, this.#idle] = [away, 0];
  }

  /** { left, up, alpha } while the arrow should show, or null. */
  get arrow() {
    if (!this.#feet || this.#idle < PATIENCE) return null;
    const [across, above] = [this.lantern.x - this.#feet.x, this.#feet.y - this.lantern.y];
    return { left: across < 0, up: above > Math.abs(across) / 2, alpha: Math.min(1, (this.#idle - PATIENCE) / FADE) };
  }
}
