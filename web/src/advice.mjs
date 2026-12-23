// What a creator should know before publishing.
//
// The hint about ties: Nothing in the engine is faster than running, and jumping
// costs no speed. So where the best line never slows down, good players all end
// up with the same time, and a tie does not take the record.
import { TILE } from "../vendor/engine.mjs";
import { Track } from "./run.mjs";
import { dateTime } from "./text.mjs";

const TOP_SPEED = 640; // SPEC.md section 4.1
const FEW_TICKS = 6; // slower than this much is a slip, not a turn
const CLIMB = 4; // tiles; a jump and a half

export const TIE_HINT =
  "Runs on this level may tie at the top: it can be run at full speed from start to end, and a tie does not take the record. A turn, a climb or a risky shortcut gives fast players something to win.";

/** TIE_HINT if it fits this level and its creator's clear, or null. Never a reason to refuse. */
export function tieHint(engine, level, inputs) {
  const run = new Track(engine, level.bytes, inputs);
  const neverSlow = ticksBelowTopSpeed(run) <= FEW_TICKS;
  // A slow clear says little about the level, so look at the level too.
  return neverSlow || (isStraight(level) && !turnsBack(run)) ? TIE_HINT : null;
}

/** Ticks of a run spent slower than top speed, once it has reached it. */
export function ticksBelowTopSpeed({ states }) {
  const start = states.findIndex(({ vx }) => Math.abs(vx) === TOP_SPEED);
  return start < 0 ? Infinity : states.slice(start).filter(({ vx }) => Math.abs(vx) < TOP_SPEED).length;
}

function turnsBack({ states }) {
  return states.some(({ vx }) => vx > 0) && states.some(({ vx }) => vx < 0);
}

/** Everything lies on one side of the start, the lantern last, with no real climb. */
export function isStraight({ width, tiles }) {
  const places = (code) => tiles.flatMap((tile, i) => (tile === code ? [{ x: i % width, y: Math.floor(i / width) }] : []));
  const [start] = places(TILE.SPAWN);
  const goals = places(TILE.GOAL);
  const stops = [...places(TILE.STAR), ...goals].map(({ x, y }) => ({ away: x - start.x, up: start.y - y }));
  const side = Math.sign(goals[0].x - start.x);
  const last = Math.max(...goals.map(({ x }) => Math.abs(x - start.x)));
  return stops.every(({ away, up }) => away * side >= 0 && Math.abs(away) <= last && up < CLIMB);
}

/** Why the hub cannot take another level right now, or "". */
export function fullness(inUse, limits, ticks) {
  const noSlot = inUse.levels >= limits.levels;
  if (!noSlot && inUse.ticks + ticks <= limits.ticks) return "";
  const reason = noSlot
    ? `All ${limits.levels} places for open levels are taken.`
    : "The open levels together are as long as the contract allows. A shorter clear of yours may still fit.";
  const way = inUse.finished
    ? "Some of them have ended: open the level list and press Pay out on one, and its place is free."
    : `The next one ends about ${dateTime(inUse.nextEnd)}. Your draft is saved in this browser.`;
  return `${reason} ${way}`;
}
