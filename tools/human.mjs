#!/usr/bin/env node
// Runs a person could play.
//
//   node tools/human.mjs                 every shipped level
//   node tools/human.mjs "First Lantern" one of them
//
// humanRun() searches like the solver, but every candidate drags along its own
// mistakes: for each button change so far, a copy of the run in which that one
// change came `margin` ticks early, and one in which it came late. A candidate
// survives only while all of its copies are alive and keeping up. So whatever
// comes out clears the level with any single change off by that much. Presses
// are also kept apart, and a jump is only pressed after standing for a moment.
//
// windows() then measures each jump of a run, and playAttempts() plays the run
// the way people replay a route: press at the same place, not at the same tick,
// with random timing errors. That gives a success rate, a measure of difficulty.
//
// None of this is a person. It is a yardstick for comparing levels.
import { pathToFileURL } from "node:url";
import { BUTTON, decodeInputs, encodeInputs, loadEngine } from "../engine-web/engine.mjs";
import { MOVES, planner } from "./lib/field.mjs";
import { STATUS, hazardCycle, random, read } from "./lib/snapshot.mjs";

const { JUMP } = BUTTON;
const HOLD = 4; // ticks per search step; margins must be smaller
const PER_TILE = 10; // candidates kept per tile, so that detours survive
const BEHIND = 60; // ticks a copy may lag before it counts as lost, such as in a pit
const LONGEST = 2700; // give up on runs of 45 seconds and more
const TAIL = 45; // ticks a late copy may take to finish after the run itself

/**
 * How people play. Times are in ticks: `margin` how far off any press may be,
 * `between` the least time between two button changes, `settle` the least time
 * on the ground before a jump. The clock starts with the first press, so a run
 * never begins with waiting, and that first press cannot be early or late.
 */
export const STYLES = {
  // Somebody seeing the level for the first time, who still gets it right.
  opening: { margin: 3, between: 8, settle: 16 },
  // Somebody who has learned the level.
  confident: { margin: 2, between: 8, settle: 0 },
};

/**
 * One mask per tick, or null. `route` is a list of [column, row] tiles to visit
 * in order, to make the run take the way a newcomer would. If there is no run,
 * `trouble` (an object) is filled with the furthest state the search got to.
 */
export function humanRun(engine, level, style = STYLES.confident, { route = [], beam = 250, plan, trouble } = {}) {
  plan ??= planner(engine, level, route);
  const sim = engine.play(level);
  const cycle = hazardCycle(level);
  const { margin, between, settle } = style;

  /** Play one mask from a copy's state; null if it dies or, later, falls behind. */
  const go = (copy, mask, ticks) => {
    if (!copy || copy.cleared || ticks === 0) return copy;
    sim.load(copy.snap);
    const status = sim.step(mask, ticks);
    if (status === STATUS.CLEARED) return { ...copy, cleared: true };
    if (status !== STATUS.RUNNING) return null;
    const snap = sim.save();
    const state = read(snap);
    return { snap, state, stop: plan.advance(copy.state, state, copy.stop) };
  };
  const finishes = (copy, mask) => {
    for (let t = 0; copy && !copy.cleared && t < TAIL; t += HOLD) copy = go(copy, mask, HOLD);
    return copy?.cleared === true;
  };

  const snap = sim.save();
  const spawn = { snap, state: read(snap), stop: 0 };
  let front = [{ main: spawn, before: spawn, copies: [], mask: 0, lag: 0, since: 99, stood: 0, edges: 0, from: null }];
  const seen = new Map();
  for (let tick = 0; tick < LONGEST && front.length; tick += HOLD) {
    // First where the run itself can go, best first; the copies cost far more.
    const options = [];
    for (const from of front) {
      for (const mask of MOVES) {
        const change = mask !== from.mask;
        if (tick === 0 && mask === 0) continue;
        if (change) {
          if (from.since < between) continue;
          if (mask & JUMP & ~from.mask && (!from.main.state.grounded || from.stood < settle)) continue;
        }
        const main = go(from.main, mask, HOLD);
        if (!main) continue;
        const edges = from.edges + (change ? 1 : 0);
        const left = main.cleared ? 0 : plan.ticksToGo(main.state, main.stop);
        if (left >= 1e6) continue; // cannot finish from here
        options.push({ from, mask, change, main, edges, left, score: left + 3 * edges + from.lag }); // few presses, small mistakes
      }
    }
    options.sort((a, b) => a.score - b.score);

    const next = [];
    const crowd = new Map();
    for (const { from, mask, change, main, edges, left, score } of options) {
      if (next.length === beam) break;
      const { state } = main;
      const stood = state.grounded ? from.stood + HOLD : 0;
      const since = change ? HOLD : from.since + HOLD;
      const waiting = Math.abs(state.vx) < 128 ? 0.5 : 0; // or those hurrying on crowd out those who wait
      const place = (state.x >> 12) * 65536 + ((state.y >> 12) + 64) * 256 + state.stars + waiting;
      const id = `${state.x >> 9},${state.y >> 9},${state.vx >> 7},${state.vy >> 8},${mask},${state.stars},${main.stop},${Math.min(stood, settle)},${Math.min(since, between)},${tick % cycle}`;
      if (!main.cleared && ((crowd.get(place) ?? 0) >= PER_TILE || (seen.get(id) ?? 0) >= 2)) continue;
      const all = mistakes(from, mask, change, main, left);
      if (!all) continue;
      const { copies, lag } = all;
      if (main.cleared) {
        if (!copies.every((copy) => finishes(copy, mask))) continue;
        const run = trace({ mask, from });
        if (tolerance(engine, level, run, margin) >= margin) return centred(engine, level, run, margin);
        continue;
      }
      seen.set(id, (seen.get(id) ?? 0) + 1);
      crowd.set(place, (crowd.get(place) ?? 0) + 1);
      next.push({ main, before: from.main, copies, lag, mask, edges, stood, since, from });
      if (trouble && !(trouble.ticksToGo <= left)) Object.assign(trouble, { ticksToGo: left, tick, state });
    }
    front = next;
  }
  return null;

  /** The copies one step on, with new ones if the buttons change, and how far the last is behind; null if one is lost. */
  function mistakes(from, mask, change, main, left) {
    const copies = [];
    if (change && from.from) {
      for (let by = margin; by > 0; by--) {
        const early = go(go(go(from.before, from.mask, HOLD - by), mask, by), mask, HOLD);
        if (!early) return null;
        const late = go(go(from.main, from.mask, by), mask, HOLD - by);
        if (!late) return null;
        copies.push(early, late);
      }
    }
    for (const copy of from.copies) {
      const moved = go(copy, mask, HOLD);
      if (!moved) return null;
      copies.push(moved);
    }
    if (main.cleared) return { copies, lag: 0 };
    const kept = distinct(copies);
    const lag = Math.max(0, ...kept.map((copy) => plan.ticksToGo(copy.state, copy.stop) - left));
    return lag > BEHIND ? null : { copies: kept, lag };
  }
}

/** Copies that have met again (same position, speed and memory) stay together from there. */
function distinct(copies) {
  const known = new Map();
  for (const copy of copies) {
    if (copy.cleared) continue;
    const { x, y, vx, vy, flags, stars } = copy.state;
    const [coyote, buffer] = copy.snap.subarray(29, 31);
    known.set(`${x},${y},${vx},${vy},${flags},${stars},${coyote},${buffer},${copy.stop}`, copy);
  }
  return [...known.values()];
}

function trace(node) {
  const masks = [];
  for (; node.from; node = node.from) masks.push(node.mask);
  return masks.reverse().flatMap((mask) => Array(HOLD).fill(mask));
}

/** Ticks at which the buttons change. */
export const changes = (masks) => masks.flatMap((mask, t) => (mask !== (masks[t - 1] ?? 0) ? [t] : []));

/** The run with the changes numbered `from` to `to` moved by `by` ticks. */
function shifted(masks, by, from, to = from) {
  const at = changes(masks);
  const when = at.map((t, i) => (i >= from && i <= to ? Math.max(0, t + by) : t));
  const out = [];
  let mask = 0;
  for (let t = 0; t < masks.length + TAIL; t++) {
    when.forEach((moment, i) => {
      if (moment === t) mask = masks[at[i]];
    });
    out.push(mask);
  }
  return out;
}

const clearsShifted = (engine, level, masks, ...how) =>
  engine.replay(level, encodeInputs(shifted(masks, ...how))).cleared;

/** For every jump: the numbers of the changes that press and let go of it, and its slack each way. */
function jumps(engine, level, masks) {
  const at = changes(masks);
  return at.flatMap((t, from) => {
    if (!(masks[t] & JUMP) || masks[t - 1] & JUMP) return [];
    let to = from;
    while (to + 1 < at.length && masks[at[to]] & JUMP) to++;
    const reach = (sign) => {
      let n = 0;
      while (n < 30 && clearsShifted(engine, level, masks, sign * (n + 1), from, to)) n++;
      return n;
    };
    return [{ tick: t, from, to, early: reach(-1), late: reach(1) }];
  });
}

/**
 * People aim for the middle of what works, searches for the edge of it. Moves
 * each jump towards the middle of its window while the run stays as tolerant.
 */
function centred(engine, level, masks, margin) {
  const trimmed = (run) => run.slice(0, engine.replay(level, encodeInputs(run)).ticks);
  let run = trimmed(masks);
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < jumps(engine, level, run).length; j++) {
      const { from, to, early, late } = jumps(engine, level, run)[j];
      for (let by = Math.trunc((late - early) / 2); Math.abs(by) >= 1; by = Math.trunc(by / 2)) {
        const moved = shifted(run, by, from, to);
        if (!engine.replay(level, encodeInputs(moved)).cleared) continue;
        if (changes(moved).length !== changes(run).length) continue; // ran into its neighbour
        if (tolerance(engine, level, trimmed(moved), margin) < margin) continue;
        run = trimmed(moved);
        break;
      }
    }
  }
  return run;
}

/** The largest m such that every single button change may be off by up to m ticks. */
export function tolerance(engine, level, masks, most = 10) {
  const at = changes(masks);
  for (let m = 1; m <= most; m++) {
    for (let i = at[0] === 0 ? 1 : 0; i < at.length; i++) {
      if (!clearsShifted(engine, level, masks, m, i) || !clearsShifted(engine, level, masks, -m, i)) return m - 1;
    }
  }
  return most;
}

/**
 * For every jump: how many consecutive ticks would have worked for the press,
 * with the length of the press and everything else unchanged. Counting stops at
 * 30 on each side. The rest of the run is replayed blindly, so this is a lower
 * bound: a person corrects on the way.
 */
export function windows(engine, level, masks) {
  const states = record(engine, level, masks);
  return jumps(engine, level, masks).map(({ tick, early, late }) => ({
    tick, x: states[tick].x, y: states[tick].y, early, late, window: early + 1 + late,
  }));
}

/** States before each tick, and after the last one. */
export function record(engine, level, masks) {
  const sim = engine.play(level);
  const states = [read(sim.save())];
  for (const mask of masks) {
    if (sim.step(mask) !== STATUS.RUNNING) {
      states.push(read(sim.save()));
      break;
    }
    states.push(read(sim.save()));
  }
  return states;
}

/**
 * Plays a run `attempts` times with timing errors (normally distributed,
 * `spreadTicks` standard deviation). A change made while moving happens at the
 * same place as in the run; one made while standing or in a jump happens after
 * the same delay; one made after waiting for a hazard happens at the same phase.
 */
export function playAttempts(engine, level, masks, { spreadTicks, attempts = 300, seed = 1 }) {
  const rand = random(seed);
  const noise = () => spreadTicks * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const at = changes(masks);
  const states = record(engine, level, masks);
  const cycle = hazardCycle(level);
  const times = [];
  const deaths = [];
  const sim = engine.play(level);
  for (let n = 0; n < attempts; n++) {
    sim.reset();
    let mask = 0;
    let status = STATUS.RUNNING;
    let last = 0;
    let state = states[0];
    for (let i = 0; i <= at.length && status === STATUS.RUNNING; i++) {
      const error = at[i] === 0 ? 0 : noise(); // the clock starts with the first press
      const wanted = i < at.length ? states[at[i]] : null;
      const press = wanted && (masks[at[i]] & JUMP) !== 0 && !(mask & JUMP);
      const delay = i < at.length ? at[i] - (at[i - 1] ?? 0) : Infinity;
      const waited = wanted && Math.abs(wanted.vx) < 128 && delay > 12 && cycle > 1;
      const inPlace = wanted && wanted.grounded && Math.abs(wanted.vx) >= 128;
      while (status === STATUS.RUNNING) {
        const since = state.tick - last;
        if (!wanted) {
          if (since > masks.length - last + 120) break;
        } else if (since > delay + 60 && !(waited && since < delay + cycle)) {
          break;
        } else if (inPlace && Math.sign(state.vx) === Math.sign(wanted.vx)) {
          const ahead = (state.x - wanted.x) * Math.sign(wanted.vx) - error * Math.abs(wanted.vx);
          if (ahead > -320 && (!press || state.coyote > 0 || ahead > 6 * 640)) break;
        } else if (waited) {
          const phase = (((state.tick - at[i]) % cycle) + cycle) % cycle;
          const off = phase > cycle / 2 ? phase - cycle : phase;
          if (since > 6 && Math.abs(off - Math.round(error)) <= 1) break;
        } else if (since >= delay + error && (!press || state.coyote > 0 || since > delay + error + 20)) {
          break;
        }
        status = sim.step(mask);
        state = read(sim.save());
      }
      if (i < at.length) mask = masks[at[i]];
      last = state.tick;
      if (status === STATUS.RUNNING) {
        status = sim.step(mask);
        state = read(sim.save());
      }
    }
    if (status === STATUS.CLEARED) times.push(state.tick);
    else deaths.push({ x: state.x, y: state.y, status });
  }
  times.sort((a, b) => a - b);
  return { rate: times.length / attempts, times, deaths };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { SHIPPED } = await import("../levels/shipped.mjs");
  const engine = await loadEngine();
  for (const { name, level, opening } of SHIPPED.filter((l) => !process.argv[2] || l.name === process.argv[2])) {
    const masks = decodeInputs(opening);
    const { ticks } = engine.replay(level, opening);
    console.log(`${name}: opening ${ticks} ticks, any one change may be off by ${tolerance(engine, level, masks)}`);
    for (const { tick, x, window } of windows(engine, level, masks)) {
      console.log(`  jump at tick ${tick}, column ${(x / 4096).toFixed(1)}: ${window} ticks wide`);
    }
  }
}
