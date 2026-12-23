// "How long from here to there?", for every place the player can get to.
//
// explore() plays every button combination from the spawn, a few ticks at a
// time, keeping one representative per small box of position and speed. That
// gives a graph of the level as the physics allows it: springs, one-way
// platforms and jump heights included, moving hazards left out. Searching it
// backwards from a target gives the time to go, which steers the solver and
// tells the linter which places are dead ends.
//
// The boxes make it approximate. It guides searches; it does not prove runs.
import { BUTTON, encodeLevel, decodeLevel } from "../../engine-web/engine.mjs";
import { STATUS, TILE, find, patched, read, starsOf, sweeps } from "./snapshot.mjs";

const { LEFT, RIGHT, JUMP } = BUTTON;
export const MOVES = [RIGHT, RIGHT | JUMP, LEFT, LEFT | JUMP, 0, JUMP];
export const HOLD = 4;
const DEAD = -1;
const FAR = 1e6;

const key = ({ x, y, vx, vy, flags }) =>
  ((((((x >> 10) * 256 + ((y >> 10) + 64)) * 8 + (vx >> 8) + 3) * 8) + (vy >> 9) + 4) * 8) + (flags & 7);
const AROUND = [0, 256 * 512, -256 * 512, 512, -512]; // the same key one box right, left, down, up
const cell = ({ x, y }) => (x >> 11) * 256 + (y >> 11) + 64;

export function explore(engine, level, { limit = 1_500_000 } = {}) {
  const still = encodeLevel({ ...decodeLevel(level), hazards: [] });
  const sim = engine.play(still);
  const snaps = [sim.save()];
  const at = [read(snaps[0])];
  const index = new Map([[key(at[0]), 0]]);
  const next = []; // MOVES.length entries per node: a node, or DEAD
  for (let node = 0; node < snaps.length; node++) {
    if (snaps.length > limit) throw new Error("the level has too many states to explore");
    for (const move of MOVES) {
      sim.load(snaps[node]);
      const status = sim.step(move, HOLD);
      if (status === STATUS.DEAD) {
        next.push(DEAD);
        continue;
      }
      // Go on past the goal and the clock: this is a map, not a run.
      const snap = patched(sim.save(), { status: 0, stars: 0 });
      new Uint32Array(snap.buffer)[6] = 0;
      const state = read(snap);
      const id = key(state);
      let to = index.get(id);
      if (to === undefined) {
        to = snaps.length;
        index.set(id, to);
        snaps.push(snap);
        at.push(state);
      }
      next.push(to);
    }
  }
  return { at, snaps, index, next: Int32Array.from(next), reverse: reversed(next, snaps.length) };
}

/** Incoming edges of every node, as one flat list with offsets. */
function reversed(next, count) {
  const start = new Int32Array(count + 1);
  for (const to of next) if (to >= 0) start[to + 1]++;
  for (let i = 0; i < count; i++) start[i + 1] += start[i];
  const fill = start.slice();
  const from = new Int32Array(start[count]);
  next.forEach((to, edge) => {
    if (to >= 0) from[fill[to]++] = Math.floor(edge / MOVES.length);
  });
  return { start, from };
}

/** Steps from every node to any of `sources` (node numbers), or -1. */
export function stepsTo(graph, sources) {
  const steps = new Int32Array(graph.at.length).fill(-1);
  const queue = Array.from(sources);
  for (const node of queue) steps[node] = 0;
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    for (let e = graph.reverse.start[node]; e < graph.reverse.start[node + 1]; e++) {
      const from = graph.reverse.from[e];
      if (steps[from] >= 0) continue;
      steps[from] = steps[node] + 1;
      queue.push(from);
    }
  }
  return steps;
}

/** Nodes from which one move touches one of the tiles. */
function touching(graph, tiles) {
  const nodes = [];
  graph.at.forEach((state, node) => {
    for (let m = 0; m < MOVES.length; m++) {
      const to = graph.next[node * MOVES.length + m];
      if (to >= 0 && tiles.some((tile) => sweeps(state, graph.at[to], tile))) {
        nodes.push(node);
        return;
      }
    }
  });
  return nodes;
}

/** Time-to-go lookups for one set of target tiles. */
function fieldTo(graph, tiles) {
  const sources = touching(graph, tiles);
  const steps = stepsTo(graph, sources);
  const nearby = new Map();
  graph.at.forEach((state, node) => {
    if (steps[node] < 0) return;
    const id = cell(state);
    nearby.set(id, Math.min(nearby.get(id) ?? FAR, steps[node]));
  });
  return {
    reachable: sources.length > 0,
    sources,
    ticks(state) {
      // The best of the box and its neighbours: one representative per box
      // makes a single box unreliable, most of all high up in the air.
      const own = key(state);
      let best = FAR;
      for (const step of AROUND) {
        const node = graph.index.get(own + step);
        if (node !== undefined && steps[node] >= 0 && steps[node] < best) best = steps[node];
      }
      return HOLD * (best < FAR ? best : (nearby.get(cell(state)) ?? FAR) + 2);
    },
  };
}

/**
 * The estimate the searches use. Without a route: collect the missing stars in
 * the best order, then the goal. With one (a list of [column, row] tiles): visit
 * those in order first, then whatever is still missing.
 *
 * Progress is `{ stars, stop }`; `advance` updates `stop`, the number of route
 * tiles already visited.
 */
export function planner(engine, level, route = [], graph = explore(engine, level)) {
  const stars = starsOf(level);
  const toStar = stars.map((tile) => fieldTo(graph, [tile]));
  const toGoal = fieldTo(graph, find(level, TILE.GOAL));
  const toStop = route.map((tile) => fieldTo(graph, [tile]));
  const all = 2 ** stars.length - 1;

  const between = (from, to) => Math.min(FAR, ...from.sources.map((node) => to.ticks(graph.at[node])));
  const starToStar = toStar.map((a) => toStar.map((b) => between(a, b)));
  const starToGoal = toStar.map((a) => between(a, toGoal));

  /** Best time from star `from` through the stars not in `mask`, then the goal. */
  const memo = new Map();
  const tour = (from, mask) => {
    if (mask === all) return starToGoal[from];
    const id = mask * 8 + from;
    if (!memo.has(id)) {
      memo.set(id, Math.min(...missing(mask).map((s) => starToStar[from][s] + tour(s, mask | (1 << s)))));
    }
    return memo.get(id);
  };
  const missing = (mask) => stars.flatMap((_, s) => (mask & (1 << s) ? [] : [s]));
  const free = (state, mask) => (mask === all
    ? toGoal.ticks(state)
    : Math.min(...missing(mask).map((s) => toStar[s].ticks(state) + tour(s, mask | (1 << s)))));

  /** After stop i: the later stops, then the stars the route itself does not visit, then the goal. */
  const onRoute = stars.reduce((mask, [c, r], s) =>
    (route.some(([col, row]) => col === c && row === r) ? mask | (1 << s) : mask), 0);
  const legs = [];
  for (let i = toStop.length - 1; i >= 0; i--) {
    legs[i] = i === toStop.length - 1
      ? Math.min(FAR, ...toStop[i].sources.map((node) => free(graph.at[node], onRoute)))
      : between(toStop[i], toStop[i + 1]) + legs[i + 1];
  }
  return {
    graph, toStar, toGoal, toStop,
    advance: (from, to, stop) => {
      while (stop < route.length && sweeps(from, to, route[stop])) stop++;
      return stop;
    },
    /** Estimated ticks to finish. */
    ticksToGo: (state, stop) => (stop < route.length
      ? toStop[stop].ticks(state) + legs[stop]
      : free(state, state.stars)),
  };
}
