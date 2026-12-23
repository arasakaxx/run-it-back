// The levels the game ships with, and the tools that made them. `npm test`
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  BUTTON, LIMITS, decodeInputs, encodeInputs, levelFromArt, loadEngine,
} from "../engine-web/engine.mjs";
import { SHIPPED } from "../levels/shipped.mjs";
import { SOURCE } from "../levels/source.mjs";
import { STYLES, humanRun, playAttempts, tolerance, windows } from "../tools/human.mjs";
import { RULES, lint } from "../tools/lint.mjs";
import { render } from "../tools/render.mjs";
import { solve, tidyRun } from "../tools/solver.mjs";

const engine = await loadEngine();
const { RIGHT, JUMP } = BUTTON;
const art = (rows, hazards) => levelFromArt(rows, { hazards });

test("the shipped levels are what source.mjs says", () => {
  assert.equal(SHIPPED.length, 8);
  assert.deepEqual(SHIPPED.map(({ slug }) => slug), SOURCE.map(({ slug }) => slug));
  SOURCE.forEach(({ name, rows, hazards }, i) => {
    engine.validate(SHIPPED[i].level);
    assert.deepEqual(SHIPPED[i].level, levelFromArt(rows, { name, hazards }), name);
    assert.ok(name.length <= LIMITS.MAX_NAME);
  });
});

test("all three runs of every level clear it, in the promised order", () => {
  for (const { name, level, opening, confident, best, openingTicks, bestTicks, report } of SHIPPED) {
    const [slow, middle, top] = [opening, confident, best].map((log) => engine.replay(level, log));
    assert.ok(slow.cleared && middle.cleared && top.cleared, name);
    assert.deepEqual([slow.ticks, middle.ticks, top.ticks], [openingTicks, report.confident, bestTicks], name);
    assert.ok(top.ticks <= middle.ticks && middle.ticks < slow.ticks, name);
    assert.ok(slow.ticks >= RULES.margin * top.ticks, name);
    assert.notEqual(opening[0] & 7, 0, `${name}: the clock starts with the first press`);
  }
});

test("the linter finds nothing wrong with the shipped levels, and its report is current", () => {
  for (const level of SHIPPED) {
    const { errors, report } = lint(engine, level.level, level);
    assert.deepEqual(errors, [], level.name);
    assert.deepEqual(report, level.report, level.name);
  }
});

test("the README has the numbers of the shipped levels", () => {
  const readme = readFileSync(new URL("../levels/README.md", import.meta.url), "utf8");
  for (const { name, slug, report } of SHIPPED) {
    const row = readme.split("\n").find((line) => line.startsWith("|") && line.includes(` ${name} `));
    assert.ok(row?.includes(` ${report.best} `) && row.includes(` ${report.opening} `), name);
    assert.ok(readme.includes(`images/${slug}.png`));
  }
});

test("the linter catches unfair levels", () => {
  const errorsOf = (...level) => lint(engine, art(...level)).errors.join("; ");
  assert.equal(errorsOf(["......", "......", "S....G", "######"]), "");
  const wall = ["..#...", "..#...", "..#...", "..#...", "..#...", "S.#..G", "######"];
  assert.match(errorsOf(wall), /goal cannot be reached/);
  assert.match(errorsOf(["*.....", "......", "......", "......", "......", "S....G", "######"]), /star 1 cannot/);
  assert.match(errorsOf(["......", "......", "S....G", "######"], [{ a: [1, 5], b: [1, 1], period: 60 }]), /deadly within a second/);
  const pit = [".........", ".........", "S.......G", "##....###", "##....###", "##....###", "##....###", "##....###", "#########"];
  assert.match(lint(engine, art(pit)).warnings.join(), /stuck alive/);
});

test("windows, tolerance and attempts agree on a single jump", () => {
  const gap = art(["............", "............", "S..........G", "#####...####", "............"]);
  const run = humanRun(engine, gap, STYLES.confident);
  assert.ok(run && engine.replay(gap, encodeInputs(run)).cleared);
  assert.ok(tolerance(engine, gap, run) >= STYLES.confident.margin);
  const [jump] = windows(engine, gap, run);
  assert.equal(jump.window, jump.early + 1 + jump.late);
  assert.ok(jump.window >= 5);
  assert.equal(playAttempts(engine, gap, run, { spreadTicks: 0, attempts: 3 }).rate, 1);
  const sloppy = playAttempts(engine, gap, run, { spreadTicks: 12 });
  assert.ok(sloppy.rate < 1);
  assert.deepEqual(sloppy, playAttempts(engine, gap, run, { spreadTicks: 12 }));
});

test("a human-like run is reproducible and slower than the solver's", () => {
  const { level } = SHIPPED[7];
  const run = humanRun(engine, level, STYLES.confident);
  assert.deepEqual(encodeInputs(run), SHIPPED[7].confident);
  assert.ok(run.length > engine.replay(level, solve(engine, level)).ticks);
});

test("tidying drops presses that do nothing", () => {
  const flat = art(["............", "............", "S..........G", "############"]);
  const run = Array.from({ length: 90 }, (_, t) => (t > 20 && t < 24 ? RIGHT | JUMP : RIGHT));
  const { ticks } = engine.replay(flat, encodeInputs(run));
  assert.deepEqual(tidyRun(engine, flat, run.slice(0, ticks)), Array(ticks).fill(RIGHT));
});

test("pictures are PNG files of the right size", () => {
  const { level, opening } = SHIPPED[0];
  const png = Buffer.from(render(engine, level, [opening]));
  assert.equal(png.toString("latin1", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [level[1] * 16, (level[2] + 1) * 16]);
  assert.ok(decodeInputs(opening).length > 0);
});
