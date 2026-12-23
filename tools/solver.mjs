#!/usr/bin/env node
// Finds a run that clears a level. Deterministic: same level, same answer.
//
//   node tools/solver.mjs                      solve every level in levels/
//   node tools/solver.mjs "Saw Alley"          solve one of them
//
// 1. Beam search. All candidates advance together, a few ticks at a time,
//    trying each useful button combination. After every round the candidates
//    closest to the next target (a star, then the goal) are kept, a few per tile.
//    They share one clock, so the first to finish is about the fastest seen.
// 2. Shaving. Small edits to the winning run (drop some ticks, or press
//    different buttons for some ticks) are kept whenever the run still clears
//    and is faster.
//
// It is a tool for making test runs and creator clears, not a proof: it can
// miss a solution, and the runs it finds are not claimed to be optimal.
import { pathToFileURL } from "node:url";
import {
  BUTTON, STATUS, TILE, decodeLevel, encodeInputs, loadEngine,
} from "../engine-web/engine.mjs";

const { LEFT, RIGHT, JUMP } = BUTTON;
const MOVES = [RIGHT, RIGHT | JUMP, LEFT, LEFT | JUMP, 0, JUMP];
const TILE_PX = 16;
const PER_TILE = 12;

/**
 * Returns an input log that clears the level, or null. `wait` makes the player
 * stand still for that many ticks first, for a run that is easy to beat; use it
 * without shaving.
 */
export function solve(engine, level, { beam = 1500, hold = 4, shave = true, wait = 0 } = {}) {
  const found = search(engine, level, beam, hold, wait);
  if (!found) return null;
  return encodeInputs(shave ? shaveRun(engine, level, found) : found);
}

function search(engine, level, beam, hold, wait) {
  const sim = engine.play(level);
  sim.step(0, wait);
  const score = scorer(engine, level);
  let front = [{ snapshot: sim.save(), move: 0, from: null }];
  for (let tick = wait; tick < engine.constants.MAX_TICKS && front.length; tick += hold) {
    const seen = new Set();
    const next = [];
    for (const from of front) {
      for (const move of MOVES) {
        sim.load(from.snapshot);
        const status = sim.step(move, hold);
        if (status === STATUS.CLEARED) {
          return [...Array(wait).fill(0), ...trace({ move, from }, hold)];
        }
        if (status !== STATUS.RUNNING) continue;
        const { state } = sim;
        const key = [state.x >> 9, state.y >> 9, state.vx >> 6, state.vy >> 7,
          state.grounded, state.stars, move & JUMP].join();
        if (seen.has(key)) continue;
        seen.add(key);
        const place = [state.x >> 12, state.y >> 12, state.stars].join();
        next.push({ snapshot: sim.save(), move, from, place, score: score(state) });
      }
    }
    next.sort((a, b) => a.score - b.score); // stable, so ties stay deterministic
    front = spread(next, beam);
  }
  return null;
}

/**
 * The best candidates, but only a few per tile. Without this the whole beam
 * piles up right below a target that has to be reached by a detour.
 */
function spread(sorted, beam) {
  const crowd = new Map();
  return sorted
    .filter(({ place }) => {
      const count = crowd.get(place) ?? 0;
      crowd.set(place, count + 1);
      return count < PER_TILE;
    })
    .slice(0, beam);
}

function trace(node, hold) {
  const moves = [];
  for (; node.from; node = node.from) moves.push(node.move);
  return moves.reverse().flatMap((move) => Array(hold).fill(move));
}

/** Lower is better: stars still missing, then walking distance to the next target. */
function scorer(engine, level) {
  const { width, height, tiles } = decodeLevel(level);
  const { SUBPIXEL, PLAYER_W, PLAYER_H } = engine.constants;
  const indicesOf = (code) => tiles.flatMap((tile, i) => (tile === code ? [i] : []));
  const toGoal = distances(indicesOf(TILE.GOAL));
  const toStar = indicesOf(TILE.STAR).map((i) => distances([i]));

  function distances(targets) {
    const distance = Array(width * height).fill(Infinity);
    for (const i of targets) distance[i] = 0;
    for (let queue = targets, at = 0; at < queue.length; at++) {
      const i = queue[at];
      const x = i % width;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = i + dx + dy * width;
        if (x + dx < 0 || x + dx >= width || j < 0 || j >= tiles.length) continue;
        if (distance[j] < Infinity || tiles[j] === TILE.SOLID || tiles[j] === TILE.SPIKE) continue;
        distance[j] = distance[i] + 1;
        queue.push(j);
      }
    }
    return distance;
  }

  /** Pixels to go from a point, smooth across tile borders. */
  function remaining(distance, x, y) {
    const col = Math.floor(x / TILE_PX);
    const row = Math.floor(y / TILE_PX);
    let best = 1e6;
    for (let r = row - 1; r <= row + 1; r++) {
      for (let c = col - 1; c <= col + 1; c++) {
        if (r < 0 || r >= height || c < 0 || c >= width) continue;
        const reach = Math.hypot((c + 0.5) * TILE_PX - x, (r + 0.5) * TILE_PX - y);
        best = Math.min(best, distance[r * width + c] * TILE_PX + reach);
      }
    }
    return best;
  }

  return ({ x, y, stars }) => {
    const cx = (x + PLAYER_W / 2) / SUBPIXEL;
    const cy = (y + PLAYER_H / 2) / SUBPIXEL;
    const missing = toStar.filter((_, i) => !(stars & (1 << i)));
    if (missing.length === 0) return remaining(toGoal, cx, cy);
    return missing.length * 1e7 + Math.min(...missing.map((d) => remaining(d, cx, cy)));
  };
}

function shaveRun(engine, level, masks) {
  const time = (run) => {
    const { cleared, ticks } = engine.replay(level, encodeInputs(run));
    return cleared ? ticks : Infinity;
  };
  let best = masks.slice(0, time(masks));
  for (let improved = true; improved; ) {
    improved = false;
    for (const edit of edits(best)) {
      const ticks = time(edit);
      if (ticks < best.length) {
        best = edit.slice(0, ticks);
        improved = true;
        break;
      }
    }
  }
  return best;
}

function* edits(run) {
  for (const size of [16, 8, 4, 2, 1]) {
    for (let at = 0; at + size <= run.length; at += Math.max(1, size >> 1)) {
      yield [...run.slice(0, at), ...run.slice(at + size)];
      for (const move of MOVES) {
        yield [...run.slice(0, at), ...Array(size).fill(move), ...run.slice(at + size)];
      }
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { LEVELS } = await import("../levels/levels.mjs");
  const engine = await loadEngine();
  const wanted = LEVELS.filter(({ name }) => !process.argv[2] || name === process.argv[2]);
  if (wanted.length === 0) {
    console.error(`No level named "${process.argv[2]}". Try: ${LEVELS.map((l) => l.name).join(", ")}`);
    process.exit(1);
  }
  for (const { name, bytes } of wanted) {
    const started = performance.now();
    const log = solve(engine, bytes);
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
