// Dependency-free wrapper around engine.wasm for browsers and Node.
//
//   import { loadEngine, levelFromArt, Recorder, BUTTON } from "./engine.mjs";
//   const engine = await loadEngine();
//   const sim = engine.play(levelBytes);
//   sim.step(BUTTON.RIGHT);          // one tick, 60 per second
//   sim.state.x / engine.constants.SUBPIXEL   // pixels
//
// The formats are specified in SPEC.md. Error codes match engine/src/lib.rs.

export const BUTTON = Object.freeze({ LEFT: 1, RIGHT: 2, JUMP: 4 });
export const TILE = Object.freeze({
  EMPTY: 0, SOLID: 1, SPIKE: 2, GOAL: 3, SPAWN: 4, ONE_WAY: 5, SPRING: 6, STAR: 7,
});
export const STATUS = Object.freeze({ RUNNING: 0, CLEARED: 1, DEAD: 2, TIMED_OUT: 3 });
export const DEATHS = Object.freeze(["none", "spike", "hazard", "fall"]);
export const FLAG = Object.freeze({ GROUNDED: 1, JUMP_HELD: 2, CUTTABLE: 4, FACING_LEFT: 8 });
export const LIMITS = Object.freeze({
  MIN_WIDTH: 4, MAX_WIDTH: 96, MIN_HEIGHT: 4, MAX_HEIGHT: 24,
  MAX_HAZARDS: 8, MAX_STARS: 8, MAX_NAME: 24, MAX_TICKS: 3600,
  MAX_LEVEL_BYTES: 2397, MAX_INPUT_BYTES: 3600,
});
const LEVEL_VERSION = 1;

const ERRORS = {
  1: ["LevelLength", "The level data is cut short or has extra bytes."],
  2: ["LevelVersion", "Unknown level format version."],
  3: ["LevelSize", "A level is 4 to 96 tiles wide and 4 to 24 tiles high."],
  4: ["BadHazard", "At most 8 hazards, inside the level, with an even period of 2 to 3600 ticks."],
  5: ["BadName", "A name is at most 24 printable ASCII characters."],
  6: ["BadTile", "Unknown tile."],
  7: ["SpawnCount", "A level needs exactly one spawn."],
  8: ["NoGoal", "A level needs a goal."],
  9: ["TooManyStars", "A level has at most 8 stars."],
  10: ["NoInputs", "The run is empty."],
  11: ["InputsTooLong", "A run is at most 3600 ticks (60 seconds)."],
};

export class EngineError extends Error {
  constructor(code) {
    const [name, message] = ERRORS[code] ?? ["Unknown", `Engine error ${code}`];
    super(message);
    this.name = "EngineError";
    this.code = code;
    this.kind = name;
  }
}

function check(code) {
  if (code !== 0) throw new EngineError(code);
}

/** Load the engine. Pass Wasm bytes or a URL if engine.wasm is not next to this file. */
export async function loadEngine(source = new URL("./engine.wasm", import.meta.url)) {
  return new Engine(await WebAssembly.compile(await readBytes(source)));
}

async function readBytes(source) {
  if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) return source;
  const url = new URL(source, import.meta.url);
  if (url.protocol === "file:") {
    const { readFile } = await import("node:fs/promises");
    return readFile(url);
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}: HTTP ${response.status}`);
  return response.arrayBuffer();
}

/** One Wasm instance and its fixed buffers. The memory never grows. */
class Instance {
  constructor(module) {
    this.exports = new WebAssembly.Instance(module).exports;
    const { memory } = this.exports;
    this.bytes = new Uint8Array(memory.buffer);
    this.view = new DataView(memory.buffer);
  }
  writeLevel(level) {
    if (level.length > LIMITS.MAX_LEVEL_BYTES) throw new EngineError(1);
    this.bytes.set(level, this.exports.level_buffer());
    return level.length;
  }
  writeInputs(inputs) {
    if (inputs.length > LIMITS.MAX_INPUT_BYTES) throw new EngineError(11);
    this.bytes.set(inputs, this.exports.input_buffer());
    return inputs.length;
  }
}

export class Engine {
  #module;
  #main;
  constructor(module) {
    this.#module = module;
    this.#main = new Instance(module);
    const at = this.#main.exports.constants();
    const names = ["SUBPIXEL", "TILE", "PLAYER_W", "PLAYER_H", "HAZARD_HALF", "MAX_TICKS"];
    this.constants = Object.freeze(
      Object.fromEntries(names.map((name, i) => [name, this.#main.view.getInt32(at + 4 * i, true)])),
    );
  }

  /** Throws an EngineError if the level is not valid. */
  validate(level) {
    check(this.#main.exports.validate(this.#main.writeLevel(level)));
  }

  /** Play a whole input log. Same result as the contract's `replay`. */
  replay(level, inputs) {
    const { exports, view } = this.#main;
    check(exports.replay(this.#main.writeLevel(level), this.#main.writeInputs(inputs)));
    const at = exports.report();
    return {
      cleared: view.getUint32(at + 12, true) === 1,
      ticks: view.getUint32(at + 8, true),
      death: view.getUint32(at + 16, true),
      stateHash: view.getBigUint64(at, true),
    };
  }

  /** Start playing a level tick by tick. Independent of every other sim. */
  play(level) {
    return new Sim(new Instance(this.#module), level);
  }
}

export class Sim {
  #instance;
  #at;
  #size;
  #start;
  #hazardCount;
  constructor(instance, level) {
    this.#instance = instance;
    check(instance.exports.sim_init(instance.writeLevel(level)));
    this.#at = instance.exports.state();
    this.#size = instance.exports.state_size();
    this.#start = this.save();
    this.#hazardCount = level[3];
  }

  /** Hold `buttons` for `ticks` ticks (default one). Returns a STATUS value. */
  step(buttons, ticks = 1) {
    return this.#instance.exports.sim_step(buttons, ticks);
  }

  /** Back to the start of the level. */
  reset() {
    this.load(this.#start);
  }

  /** Snapshot of the full state, for rewinding, ghosts or searching. */
  save() {
    return this.#instance.bytes.slice(this.#at, this.#at + this.#size);
  }
  load(snapshot) {
    if (snapshot.length !== this.#size) throw new RangeError("not a snapshot of this engine");
    this.#instance.bytes.set(snapshot, this.#at);
  }

  /** The current state. Positions are in subpixels; x and y are the hitbox's top left. */
  get state() {
    const { view } = this.#instance;
    const at = this.#at;
    const flags = view.getUint8(at + 31);
    return {
      x: view.getInt32(at + 8, true),
      y: view.getInt32(at + 12, true),
      vx: view.getInt32(at + 16, true),
      vy: view.getInt32(at + 20, true),
      tick: view.getUint32(at + 24, true),
      stars: view.getUint8(at + 28),
      grounded: (flags & FLAG.GROUNDED) !== 0,
      facingLeft: (flags & FLAG.FACING_LEFT) !== 0,
      status: view.getUint8(at + 32),
      death: view.getUint8(at + 33),
      stateHash: view.getBigUint64(at, true),
    };
  }

  /** Centres of the moving hazards, in subpixels, at a tick (default: now). */
  hazards(tick = this.state.tick) {
    const { hazard_x, hazard_y } = this.#instance.exports;
    return Array.from({ length: this.#hazardCount }, (_, i) => ({
      x: hazard_x(i, tick),
      y: hazard_y(i, tick),
    }));
  }
}

/** Collects one button mask per tick and turns them into an input log. */
export class Recorder {
  #masks = [];
  push(buttons) {
    this.#masks.push(buttons & 7);
  }
  get ticks() {
    return this.#masks.length;
  }
  clear() {
    this.#masks = [];
  }
  bytes() {
    return encodeInputs(this.#masks);
  }
}

/** One button mask per tick -> run-length encoded input log. */
export function encodeInputs(masks) {
  const out = [];
  for (let i = 0; i < masks.length; ) {
    let run = 1;
    while (run < 32 && i + run < masks.length && masks[i + run] === masks[i]) run++;
    out.push(masks[i] | ((run - 1) << 3));
    i += run;
  }
  return Uint8Array.from(out);
}

/** Input log -> one button mask per tick. */
export function decodeInputs(log) {
  return Array.from(log).flatMap((byte) => Array((byte >> 3) + 1).fill(byte & 7));
}

/**
 * Level description -> level bytes. Hazard points are in half tiles.
 * { width, height, name, tiles: number[], hazards: [{ a: [x, y], b: [x, y], period, phase }] }
 * This only writes the format; use engine.validate to check the rules.
 */
export function encodeLevel({ width, height, name = "", tiles, hazards = [] }) {
  const u16 = (n) => [n & 255, n >> 8];
  return Uint8Array.from([
    LEVEL_VERSION, width, height, hazards.length, name.length,
    ...Array.from(name, (c) => c.charCodeAt(0)),
    ...hazards.flatMap(({ a, b, period, phase = 0 }) => [...a, ...b, ...u16(period), ...u16(phase)]),
    ...tiles,
  ]);
}

/** The inverse of encodeLevel, for a level that has passed engine.validate. */
export function decodeLevel(bytes) {
  const [, width, height, hazardCount, nameLength] = bytes;
  const name = String.fromCharCode(...bytes.slice(5, 5 + nameLength));
  let at = 5 + nameLength;
  const hazards = [];
  for (let i = 0; i < hazardCount; i++, at += 8) {
    const [ax, ay, bx, by, p0, p1, f0, f1] = bytes.slice(at, at + 8);
    hazards.push({ a: [ax, ay], b: [bx, by], period: p0 | (p1 << 8), phase: f0 | (f1 << 8) });
  }
  return { width, height, name, hazards, tiles: Array.from(bytes.slice(at)) };
}

const ART = ".#^GS-o*";

/** Rows of text -> level bytes: . empty, # solid, ^ spike, G goal, S spawn, - one-way, o spring, * star. */
export function levelFromArt(rows, { name = "", hazards = [] } = {}) {
  const width = rows[0].length;
  const tiles = rows.flatMap((row, y) => {
    if (row.length !== width) throw new Error(`row ${y} is ${row.length} wide, expected ${width}`);
    return Array.from(row, (c) => {
      const tile = ART.indexOf(c);
      if (tile < 0) throw new Error(`unknown tile "${c}" in row ${y}`);
      return tile;
    });
  });
  return encodeLevel({ width, height: rows.length, name, hazards, tiles });
}

/** Level bytes -> rows of text. */
export function levelToArt(bytes) {
  const { width, height, tiles } = decodeLevel(bytes);
  return Array.from({ length: height }, (_, y) =>
    tiles.slice(y * width, (y + 1) * width).map((t) => ART[t]).join(""),
  );
}
