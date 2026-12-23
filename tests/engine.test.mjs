// The browser build of the engine, run in Node. `npm test`
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  BUTTON, EngineError, LIMITS, Recorder, STATUS, decodeInputs, decodeLevel, encodeInputs,
  encodeLevel, levelFromArt, levelToArt, loadEngine,
} from "../engine-web/engine.mjs";
import { solve } from "../tools/solver.mjs";
import { LEVELS } from "../levels/levels.mjs";

const engine = await loadEngine();
const { RIGHT, JUMP } = BUTTON;
const room = levelFromArt(["......", "......", "S....G", "######"], { name: "Room" });

const vectors = readFileSync(new URL("vectors.txt", import.meta.url), "utf8")
  .trimEnd().split("\n").slice(1)
  .map((line) => {
    const [name, level, inputs, expected] = line.split("|");
    return { name, level: Buffer.from(level, "hex"), inputs: Buffer.from(inputs, "hex"), expected };
  });

test("every shared test vector replays to the expected outcome", () => {
  assert.ok(vectors.length > 60);
  for (const { name, level, inputs, expected } of vectors) {
    if (expected.startsWith("error")) {
      const code = Number(expected.split(" ")[1]);
      assert.throws(() => engine.replay(level, inputs), { name: "EngineError", code }, name);
      continue;
    }
    const { cleared, ticks, death, stateHash } = engine.replay(level, inputs);
    const hash = stateHash.toString(16).padStart(16, "0");
    assert.equal(`${Number(cleared)} ${ticks} ${death} ${hash}`, expected, name);
  }
});

test("playing tick by tick gives the same result as replaying", () => {
  for (const { level, inputs, expected } of vectors.slice(0, 8)) {
    if (expected.startsWith("error")) continue;
    const sim = engine.play(level);
    for (const buttons of decodeInputs(inputs)) sim.step(buttons);
    const batch = engine.replay(level, inputs);
    assert.equal(sim.state.stateHash, batch.stateHash);
    assert.equal(sim.state.tick, batch.ticks);
  }
});

test("a recorded session is a valid input log", () => {
  const sim = engine.play(room);
  const recorder = new Recorder();
  while (sim.state.status === STATUS.RUNNING) {
    recorder.push(RIGHT);
    sim.step(RIGHT);
  }
  assert.equal(sim.state.status, STATUS.CLEARED);
  assert.deepEqual(engine.replay(room, recorder.bytes()).ticks, recorder.ticks);
});

test("snapshots rewind a run exactly, and sims do not share state", () => {
  const sim = engine.play(room);
  const other = engine.play(LEVELS[2].bytes);
  sim.step(RIGHT, 10);
  const snapshot = sim.save();
  sim.step(RIGHT | JUMP, 10);
  const first = sim.state;
  other.step(RIGHT, 30);
  sim.load(snapshot);
  sim.step(RIGHT | JUMP, 10);
  assert.deepEqual(sim.state, first);
  sim.reset();
  assert.equal(sim.state.tick, 0);
  assert.equal(other.state.tick, 30);
  assert.equal(other.hazards().length, 3);
});

test("levels and inputs survive encoding and decoding", () => {
  for (const { bytes } of LEVELS) {
    engine.validate(bytes);
    assert.deepEqual(encodeLevel(decodeLevel(bytes)), bytes);
  }
  assert.deepEqual(levelToArt(room), ["......", "......", "S....G", "######"]);
  const masks = [...Array(70).fill(2), 6, 6, 0, ...Array(33).fill(1)];
  assert.deepEqual(decodeInputs(encodeInputs(masks)), masks);
});

test("bad input is an EngineError with a readable message", () => {
  const kind = (run) => {
    try {
      run();
    } catch (error) {
      assert.ok(error instanceof EngineError && error.message.length > 10);
      return error.kind;
    }
  };
  assert.equal(kind(() => engine.validate(new Uint8Array())), "LevelLength");
  assert.equal(kind(() => engine.validate(new Uint8Array(LIMITS.MAX_LEVEL_BYTES + 1))), "LevelLength");
  assert.equal(kind(() => engine.play(room.slice(0, -1))), "LevelLength");
  assert.equal(kind(() => engine.replay(room, [])), "NoInputs");
  assert.equal(kind(() => engine.replay(room, new Uint8Array(3601))), "InputsTooLong");
});

test("the solver clears every hand-made level, the same way each time", () => {
  for (const { name, bytes } of LEVELS) {
    const run = solve(engine, bytes);
    assert.ok(run && engine.replay(bytes, run).cleared, name);
  }
  assert.deepEqual(solve(engine, LEVELS[0].bytes), solve(engine, LEVELS[0].bytes));
});
