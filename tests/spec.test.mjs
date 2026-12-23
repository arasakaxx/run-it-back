// SPEC.md is enough to rebuild the engine: an implementation written from it
// alone gives the same answers as engine.wasm. `npm test`
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadEngine } from "../engine-web/engine.mjs";
import { randomCases } from "../scripts/lib/cases.mjs";
import { replay } from "./spec-reference.mjs";

const engine = await loadEngine();

function replayInWasm(level, inputs) {
  try {
    const { cleared, ticks, death, stateHash } = engine.replay(level, inputs);
    return `${Number(cleared)} ${ticks} ${death} ${stateHash.toString(16).padStart(16, "0")}`;
  } catch (error) {
    assert.equal(error.name, "EngineError");
    return `error ${error.code}`;
  }
}

test("the spec reference replays every shared vector", () => {
  const lines = readFileSync(new URL("vectors.txt", import.meta.url), "utf8").trimEnd().split("\n");
  for (const line of lines.slice(1)) {
    const [name, level, inputs, expected] = line.split("|");
    assert.equal(replay(Buffer.from(level, "hex"), Buffer.from(inputs, "hex")), expected, name);
  }
});

for (const [what, options] of [
  ["large open levels", { seed: 11 }],
  ["small rooms", { seed: 12, small: true }],
]) {
  test(`the spec reference and engine.wasm agree on 2,000 random runs in ${what}`, () => {
    const endings = new Set();
    for (const { name, level, inputs } of randomCases(2_000, options)) {
      const answer = replayInWasm(level, inputs);
      assert.equal(replay(level, inputs), answer, name);
      const [cleared, , death] = answer.split(" ");
      endings.add(cleared === "error" ? "error" : `${cleared} ${death}`);
    }
    // The cases reach a clear, a run that just ends, all three deaths and errors.
    assert.deepEqual([...endings].sort(), ["0 0", "0 1", "0 2", "0 3", "1 0", "error"]);
  });
}
