#!/usr/bin/env node
// Finds fast runs. Deterministic: same level, same options, same answer.
//
//   node tools/solver.mjs                      solve every level in levels/
//   node tools/solver.mjs "Tin Roof Shortcut"  solve one of them
//   node tools/solver.mjs --quick              one search instead of several
//
// 1. Map the level (tools/lib/field.mjs): how long is it from anywhere to each
//    star and to the goal, with these physics.
// 2. Beam search. All candidates advance together, a few ticks at a time, and
//    try each button combination. The ones closest to finishing are kept, a few
//    per tile. They share one clock, so hazards are where they really are and
//    the first to finish is about the fastest seen.
// 3. Shaving. Small edits to the winning run (drop some ticks, press other
//    buttons for some ticks, move a press) are kept when the run still clears
//    and is faster.
//
// The result is a good run, not a proof: "near-optimal" in the reports means
// "the best this tool found".
import { pathToFileURL } from "node:url";
import { decodeLevel, encodeInputs, loadEngine } from "../engine-web/engine.mjs";
import { MOVES, planner } from "./lib/field.mjs";
import { STATUS, hazardCycle, read } from "./lib/snapshot.mjs";

const PER_TILE = 24;

/**
 * Returns an input log that clears the level, or null. `wait` makes the player
 * stand still for that many ticks first, for a run that is easy to beat; use it
 * without shaving.
 */
export function solve(engine, level, { beam = 1000, hold = 4, shave = true, wait = 0 } = {}) {
  const found = search(engine, level, { beam, hold, wait });
  if (!found) return null;
  return encodeInputs(shave ? shaveRun(engine, level, found) : found);
}

/**
 * Several searches at different step sizes, and any known clears (`from`, one
 * mask per tick), all shaved; the best one wins, without its needless presses.
 */
export function solveBest(engine, level, { beam = 3000, from = [] } = {}) {
  const plan = planner(engine, level);
  let best = null;
  for (const start of [...from, 4, 3, 5, 2]) {
    const found = Array.isArray(start) ? start : search(engine, level, { beam, hold: start, plan });
    if (!found) continue;
    const run = shaveRun(engine, level, found);
    if (!best || run.length < best.length) best = run;
  }
  return best && encodeInputs(tidyRun(engine, level, best));
}

/** Fewer button changes at no cost in time: a fast run should not hop about for nothing. */
export function tidyRun(engine, level, masks) {
  const runs = [];
  for (const mask of masks) {
    if (runs.at(-1)?.mask === mask) runs.at(-1).ticks++;
    else runs.push({ mask, ticks: 1 });
  }
  const flat = (list) => list.flatMap(({ mask, ticks }) => Array(ticks).fill(mask));
  for (let i = 0; i < runs.length; i++) {
    for (const mask of [runs[i - 1]?.mask, runs[i + 1]?.mask]) {
      if (mask === undefined) continue;
      const edit = flat(runs.map((run, j) => (j === i ? { ...run, mask } : run)));
      const { cleared, ticks } = engine.replay(level, encodeInputs(edit));
      if (cleared && ticks <= masks.length) return tidyRun(engine, level, edit.slice(0, ticks));
    }
  }
  return masks;
}

/** One beam search. Returns one button mask per tick, or null. */
export function search(engine, level, { beam = 1000, hold = 4, wait = 0, plan = planner(engine, level) } = {}) {
  const sim = engine.play(level);
  const cycle = decodeLevel(level).hazards.length ? hazardCycle(level) : 1;
  const seen = new Set(); // arriving somewhere later in the same hazard phase is never better
  if (wait) sim.step(0, wait);
  let front = [{ snap: sim.save(), move: 0, from: null }];
  for (let tick = wait; tick < engine.constants.MAX_TICKS && front.length; tick += hold) {
    const phase = Math.floor((tick % cycle) / 8);
    const next = [];
    for (const from of front) {
      for (const move of MOVES) {
        sim.load(from.snap);
        const status = sim.step(move, hold);
        if (status === STATUS.CLEARED) return [...Array(wait).fill(0), ...trace({ move, from }, hold)];
        if (status !== STATUS.RUNNING) continue;
        const snap = sim.save();
        const state = read(snap);
        const id = `${state.x >> 8},${state.y >> 8},${state.vx >> 6},${state.vy >> 7},${state.flags & 7},${state.stars},${phase}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const waiting = Math.abs(state.vx) < 128 ? 0.5 : 0; // or those hurrying on crowd out those who wait
        next.push({ snap, move, from,
          place: (state.x >> 12) * 65536 + ((state.y >> 12) + 64) * 256 + state.stars + waiting,
          score: plan.ticksToGo(state, 0) });
      }
    }
    front = spread(next, beam, PER_TILE);
  }
  return null;
}

/** The best candidates, but only a few per tile, so that detours survive. */
export function spread(candidates, beam, perPlace) {
  candidates.sort((a, b) => a.score - b.score); // stable, so ties stay deterministic
  const crowd = new Map();
  const kept = [];
  for (const candidate of candidates) {
    if (candidate.score >= 1e6) break; // cannot finish from here
    const count = crowd.get(candidate.place) ?? 0;
    if (count >= perPlace) continue;
    crowd.set(candidate.place, count + 1);
    kept.push(candidate);
    if (kept.length === beam) break;
  }
  return kept;
}

function trace(node, hold) {
  const moves = [];
  for (; node.from; node = node.from) moves.push(node.move);
  return moves.reverse().flatMap((move) => Array(hold).fill(move));
}

/** Local improvements until none is left. Takes and returns one mask per tick. */
export function shaveRun(engine, level, masks) {
  const time = (run) => {
    const { cleared, ticks } = engine.replay(level, encodeInputs(run));
    return cleared ? ticks : Infinity;
  };
  let best = masks.slice(0, time(masks));
  for (let improved = true; improved; ) {
    improved = false;
    for (const size of [16, 8, 4, 2, 1]) {
      for (let at = 0; at + 1 <= best.length; at += Math.max(1, size >> 1)) {
        for (const edit of edits(best, at, size)) {
          const ticks = time(edit);
          if (ticks >= best.length) continue;
          best = edit.slice(0, ticks);
          improved = true;
        }
      }
    }
  }
  return best;
}

function* edits(run, at, size) {
  const before = run.slice(0, at);
  const after = run.slice(at + size);
  yield [...before, ...after];
  for (const move of MOVES) yield [...before, ...Array(size).fill(move), ...after];
  if (at > 0 && run[at] !== run[at - 1]) { // a button changes here: move that moment
    yield [...run.slice(0, Math.max(0, at - size)), ...Array(Math.min(at, size)).fill(run[at]), ...run.slice(at)];
    yield [...before, ...Array(size).fill(run[at - 1]), ...after];
    // the same, but everything later moves along
    yield [...run.slice(0, Math.max(0, at - size)), ...run.slice(at), ...Array(size).fill(run.at(-1))];
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { LEVELS } = await import("../levels/levels.mjs");
  const shipped = await import("../levels/shipped.mjs").then(
    ({ SHIPPED }) => SHIPPED.map(({ name, level }) => ({ name, bytes: level })), () => []);
  const engine = await loadEngine();
  const args = process.argv.slice(2);
  const quick = args.includes("--quick");
  const [name] = args.filter((arg) => !arg.startsWith("--"));
  const every = [...shipped, ...LEVELS];
  const wanted = every.filter((level) => !name || level.name === name);
  if (wanted.length === 0) {
    console.error(`No level named "${name}". Try: ${every.map((l) => l.name).join(", ")}`);
    process.exit(1);
  }
  for (const { name, bytes } of wanted) {
    const started = performance.now();
    const log = quick ? solve(engine, bytes) : solveBest(engine, bytes);
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    if (!log) {
      console.log(`${name}: no run found (${seconds} s)`);
      process.exitCode = 1;
      continue;
    }
    const { ticks } = engine.replay(bytes, log);
    console.log(`${name}: ${ticks} ticks (${(ticks / 60).toFixed(2)} s of play), ${log.length} bytes, found in ${seconds} s`);
    console.log(`  ${Buffer.from(log).toString("hex")}`);
  }
}
