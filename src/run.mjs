// A run in progress, and a finished run laid out tick by tick.
import { DEATHS, Recorder, STATUS, TILE, decodeInputs, decodeLevel } from "../vendor/engine.mjs";

const JUMP_SPEED = -1100; // subpixels per tick; a jump leaves the ground faster than this
const SPRING_SPEED = -1900;

/** What happened between two states, for effects and sounds. Never used by the rules. */
function eventsBetween(before, after) {
  const events = [];
  if (after.vy < SPRING_SPEED && before.vy >= 0) events.push({ type: "spring" });
  else if (after.vy < JUMP_SPEED && before.vy > JUMP_SPEED) events.push({ type: "jump" });
  if (after.grounded && !before.grounded) events.push({ type: "land", speed: before.vy });
  const collected = after.stars & ~before.stars;
  for (let n = 0; n < 8; n++) if (collected & (1 << n)) events.push({ type: "star", n });
  if (after.status === STATUS.DEAD) events.push({ type: "dead", cause: DEATHS[after.death] });
  if (after.status === STATUS.CLEARED) events.push({ type: "cleared" });
  if (after.status === STATUS.TIMED_OUT) events.push({ type: "timeout" });
  return events;
}

/** One attempt after another on the same level. */
export class Attempt {
  #recorder = new Recorder();
  constructor(engine, level) {
    this.sim = engine.play(level);
    this.restart();
  }
  restart() {
    this.sim.reset();
    this.#recorder.clear();
    this.now = this.sim.state;
    this.before = this.now;
  }
  /** Hold `buttons` for one tick. Returns what happened. */
  tick(buttons) {
    this.#recorder.push(buttons);
    this.sim.step(buttons);
    this.before = this.now;
    this.now = this.sim.state;
    return eventsBetween(this.before, this.now);
  }
  get running() {
    return this.now.status === STATUS.RUNNING;
  }
  get inputs() {
    return this.#recorder.bytes();
  }
}

/** A whole input log played once and kept, so it can be drawn at any moment. */
export class Track {
  constructor(engine, level, inputs) {
    const sim = engine.play(level);
    this.sim = sim;
    this.inputs = inputs;
    this.masks = decodeInputs(inputs);
    this.states = [sim.state];
    this.events = [[]];
    for (const mask of this.masks) {
      if (this.states.at(-1).status !== STATUS.RUNNING) break;
      sim.step(mask);
      this.states.push(sim.state);
      this.events.push(eventsBetween(this.states.at(-2), this.states.at(-1)));
    }
    this.end = this.states.at(-1);
    this.masks.length = this.end.tick;
  }
  get cleared() {
    return this.end.status === STATUS.CLEARED;
  }
  get ticks() {
    return this.end.tick;
  }
  /** The states on both sides of a moment, for drawing in between. */
  around(tick) {
    const last = this.states.length - 1;
    const at = Math.min(Math.max(Math.floor(tick), 0), last);
    return { before: this.states[at], now: this.states[Math.min(at + 1, last)] };
  }
  /** The tick at which this run had `count` stars, or undefined. */
  tickOfStar(count) {
    let seen = 0;
    const at = this.events.findIndex((events) => {
      seen += events.filter(({ type }) => type === "star").length;
      return seen >= count;
    });
    return at < 0 ? undefined : at;
  }
}

/** Level bytes with everything the site wants to know about them. */
export function openLevel(bytes) {
  const level = decodeLevel(bytes);
  const stars = level.tiles.flatMap((tile, i) => (tile === TILE.STAR ? [i] : []));
  return { ...level, bytes, stars };
}
