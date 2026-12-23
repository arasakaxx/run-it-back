#!/usr/bin/env node
// Is a level fair, and how hard is it?
//
//   node tools/lint.mjs                    every shipped level
//   node tools/lint.mjs "First Lantern"    one of them
//
// errors: the level should not ship. warnings: look at it. The rules about runs
// need the runs (opening, confident, best), so they are optional.
import { pathToFileURL } from "node:url";
import { decodeInputs, loadEngine } from "../engine-web/engine.mjs";
import { planner, stepsTo, MOVES } from "./lib/field.mjs";
import { STATUS, T, hazardCycle, patched, read } from "./lib/snapshot.mjs";
import { playAttempts, record, tolerance, windows } from "./human.mjs";

export const RULES = {
  margin: 1.15, // the opening record is at least this much slower than the best run
  window: 3, // ticks, the tightest jump on the opening route
  drop: 10, // tiles; the smallest view is 11 tiles high
};

export function lint(engine, level, { opening, best, confident } = {}) {
  const errors = [];
  const warnings = [];
  try {
    engine.validate(level);
  } catch (error) {
    return { errors: [error.message], warnings, report: null };
  }
  const plan = planner(engine, level);
  if (!reaches(plan.toGoal)) errors.push("the goal cannot be reached");
  plan.toStar.forEach((field, i) => {
    if (!reaches(field)) errors.push(`star ${i + 1} cannot be reached`);
  });
  for (const { col, row, what } of traps(plan)) {
    warnings.push(`stuck alive at column ${col}, row ${row}: no way to ${what}, and nothing to die on`);
  }

  const idle = engine.play(level);
  if (idle.step(0, 60) === STATUS.DEAD) errors.push("standing still at the spawn is deadly within a second");
  else if (idle.step(0, 3540) === STATUS.DEAD) warnings.push(`standing still at the spawn is deadly after ${idle.state.tick} ticks`);

  const report = { bytes: level.length };
  if (best) report.best = clears(engine, level, best, "the best run", errors);
  if (confident) report.confident = clears(engine, level, confident, "the confident run", errors);
  if (opening) {
    report.opening = clears(engine, level, opening, "the opening record", errors);
    const masks = decodeInputs(opening);
    if (masks[0] === 0) errors.push("the opening record starts with waiting, but the clock starts with the first press");
    const jumps = windows(engine, level, masks);
    report.jumps = jumps.length;
    report.tightest = Math.min(...jumps.map(({ window }) => window));
    report.tolerance = tolerance(engine, level, masks);
    report.exposed = longestExposed(engine, level, masks);
    report.drop = biggestDrop(engine, level, masks);
    report.firstTry = rate(engine, level, masks, 4);
    if (report.tightest < RULES.window) errors.push(`the opening route has a jump with a ${report.tightest} tick window`);
    if (report.tolerance < 2) errors.push("the opening record fails when one press is 2 ticks off");
    if (report.drop > RULES.drop) warnings.push(`the opening route falls ${report.drop} tiles, further than the smallest screen shows`);
    if (best && report.opening < RULES.margin * report.best) {
      errors.push(`the opening record is only ${(100 * (report.opening / report.best - 1)).toFixed(0)}% slower than the best run`);
    }
    if (confident && report.confident >= report.opening) errors.push("the confident run does not beat the opening record");
  }
  if (best) report.slack = turning(engine, level, decodeInputs(best));
  if (confident) {
    const masks = decodeInputs(confident);
    report.confidentTightest = Math.min(...windows(engine, level, masks).map(({ window }) => window));
    report.confidentRate = rate(engine, level, masks, 2);
    // A newcomer who has spotted the faster line, still with a newcomer's timing.
    const { times } = playAttempts(engine, level, masks, { spreadTicks: 4 });
    if (opening) report.beats = Math.round((times.filter((ticks) => ticks < report.opening).length / 300) * 100) / 100;
  }
  return { errors, warnings, report };

  function reaches(field) {
    return field.reachable && field.ticks(plan.graph.at[0]) < 1e6;
  }
}

function clears(engine, level, log, what, errors) {
  const { cleared, ticks } = engine.replay(level, log);
  if (!cleared) errors.push(`${what} does not clear the level`);
  return ticks;
}

/** Share of simulated attempts at a run that clear, to two digits. */
const rate = (engine, level, masks, spreadTicks) =>
  Math.round(100 * playAttempts(engine, level, masks, { spreadTicks }).rate) / 100;

/**
 * Standing places from which something needed is out of reach for good and where
 * the player cannot die either. (There is always the restart button, and the 60
 * second limit.) Hazards are not counted as a way to die. A star that was taken
 * on the way in may be reported although it no longer matters.
 */
function traps({ graph, toGoal, toStar }) {
  const deadly = graph.at.flatMap((_, node) => {
    const moves = graph.next.subarray(node * MOVES.length, (node + 1) * MOVES.length);
    return moves.includes(-1) ? [node] : [];
  });
  const canDie = stepsTo(graph, deadly);
  const found = new Map();
  for (const [what, field] of [["reach the goal", toGoal], ...toStar.map((f, i) => [`reach star ${i + 1}`, f])]) {
    const canReach = stepsTo(graph, field.sources);
    graph.at.forEach((state, node) => {
      if (!state.grounded || canReach[node] >= 0 || canDie[node] >= 0) return;
      const place = { col: (state.x + 1280) >> 12, row: (state.y + 1792) >> 12, what };
      found.set(`${place.col},${place.row}`, place);
    });
  }
  return [...found.values()];
}

/** Most ticks in a row without a spot where one could stand still through a whole hazard cycle. */
function longestExposed(engine, level, masks) {
  const cycle = hazardCycle(level);
  const sim = engine.play(level);
  const probe = engine.play(level);
  let longest = 0;
  let since = 0;
  for (const mask of masks) {
    if (sim.step(mask) !== STATUS.RUNNING) break;
    const snap = sim.save();
    longest = Math.max(longest, ++since);
    if (!read(snap).grounded) continue;
    probe.load(patched(snap, { vx: 0 }));
    if (probe.step(0, cycle + 1) === STATUS.RUNNING) since = 0;
  }
  return longest;
}

/**
 * Ticks the best run spends below full speed, the start aside. A level where
 * this is 0 is won by never stopping: everybody good ends up with the same time.
 */
function turning(engine, level, masks) {
  return record(engine, level, masks).slice(12).filter(({ vx }) => Math.abs(vx) < 600).length;
}

/** Most tiles between two places the run stands on, one below the other. */
function biggestDrop(engine, level, masks) {
  let from = Infinity;
  let most = 0;
  for (const { y, grounded } of record(engine, level, masks)) {
    if (!grounded) continue;
    most = Math.max(most, (y - from) / T);
    from = y;
  }
  return Math.round(most * 10) / 10;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { SHIPPED } = await import("../levels/shipped.mjs");
  const engine = await loadEngine();
  for (const level of SHIPPED.filter((l) => !process.argv[2] || l.name === process.argv[2])) {
    const { errors, warnings, report } = lint(engine, level.level, level);
    console.log(`${level.name}: ${errors.length ? "FAIL" : "ok"}`);
    console.log(`  ${Object.entries(report ?? {}).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    for (const error of errors) console.log(`  error: ${error}`);
    for (const warning of warnings) console.log(`  warning: ${warning}`);
    if (errors.length) process.exitCode = 1;
  }
}
