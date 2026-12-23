#!/usr/bin/env node
// Proves that the engine gives the same answer everywhere it runs.
//
//   node scripts/parity.mjs                 1,000 random cases + clearing runs:
//                                           native Rust against Wasm in Node
//   node scripts/parity.mjs --count 5000    more random cases
//   node scripts/parity.mjs --write         also rewrite tests/vectors.txt
//   node scripts/parity.mjs --testnet       also replay cases on the deployed
//                                           contract (reads deployment.json)
//                                           and update EVIDENCE.md
//
// `cargo test` replays tests/vectors.txt on the contract Wasm in the Soroban
// test host, and `npm test` replays it on the browser build.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadEngine } from "../engine-web/engine.mjs";
import { SHIPPED } from "../levels/shipped.mjs";
import { clearingCases, heaviestCases, randomCases } from "./lib/cases.mjs";
import { guard } from "./lib/cli.mjs";
import { link, saveEvidence } from "./lib/evidence.mjs";
import { pathOf } from "./lib/paths.mjs";

guard({ minutes: 15 });

const { values: options } = parseArgs({
  options: {
    count: { type: "string", default: "1000" },
    write: { type: "boolean", default: false },
    testnet: { type: "boolean", default: false },
  },
});

const engine = await loadEngine();
const handmade = [...clearingCases(), ...heaviestCases(engine)];
for (const { name, level, inputs } of clearingCases()) {
  if (!engine.replay(level, inputs).cleared) throw new Error(`the stored run of ${name} does not clear`);
}
const cases = [...handmade, ...randomCases(Number(options.count))];
const wasm = cases.map(replayInWasm);

const native = replayNatively(cases);
compare("native Rust", native);
const tally = Object.groupBy(wasm, (answer) => answer.split(" ")[0]);
console.log(
  `native Rust = Wasm in Node on ${cases.length} cases ` +
  `(${tally["1"].length} clear, ${tally["0"].length} do not, ${tally.error.length} are refused as malformed)`,
);

if (options.write) {
  // Everything hand-made, and a sample of the random ones that shows variety.
  const sample = cases.slice(0, handmade.length + 60);
  const lines = sample.map((c, i) => [c.name, hex(c.level), hex(c.inputs), wasm[i]].join("|"));
  const header = "# name|level|inputs|cleared ticks death state_hash (or: error code)\n";
  writeFileSync(pathOf("tests/vectors.txt"), `${header}${lines.join("\n")}\n`);
  console.log(`wrote ${sample.length} cases to tests/vectors.txt`);
}

if (options.testnet) await replayOnTestnet();

function replayInWasm({ level, inputs }) {
  try {
    const { cleared, ticks, death, stateHash } = engine.replay(level, inputs);
    return `${Number(cleared)} ${ticks} ${death} ${stateHash.toString(16).padStart(16, "0")}`;
  } catch (error) {
    if (error.name !== "EngineError") throw error;
    return `error ${error.code}`;
  }
}

function replayNatively(list) {
  const run = spawnSync(
    "cargo",
    ["run", "--release", "--quiet", "--locked", "-p", "run-it-back-engine", "--example", "replay"],
    {
      cwd: pathOf("."),
      input: list.map((c) => `${hex(c.level)} ${hex(c.inputs)}\n`).join(""),
      encoding: "utf8",
      maxBuffer: 1 << 28,
      stdio: ["pipe", "pipe", "inherit"],
    },
  );
  if (run.error?.code === "ENOENT") throw new Error("this check needs Rust: cargo is not on the PATH");
  if (run.error || run.status !== 0) throw run.error ?? new Error("the native engine failed");
  return run.stdout.trimEnd().split("\n");
}

function compare(who, answers) {
  answers.forEach((answer, i) => {
    if (answer !== wasm[i]) {
      throw new Error(`${cases[i].name}: ${who} says "${answer}", Wasm says "${wasm[i]}"`);
    }
  });
  if (answers.length > cases.length) throw new Error(`${who} gave too many answers`);
}

async function replayOnTestnet() {
  const { accounts, explorer, levelCaller, metricsOf } = await import("./lib/testnet.mjs");
  const file = pathOf("deployment.json");
  if (!existsSync(file)) throw new Error("no deployment.json: run scripts/deploy.mjs first");
  const level = levelCaller(JSON.parse(readFileSync(file, "utf8")).levels[0].address);
  const format = (o) =>
    `${Number(o.cleared)} ${o.ticks} ${o.death} ${o.state_hash.toString(16).padStart(16, "0")}`;

  // Simulated by the RPC server: the deployed Wasm, no transaction.
  const simulated = [];
  for (const { level: bytes, inputs } of cases.slice(0, handmade.length + 30)) {
    const answer = await level.view("replay_with", { level: bytes, inputs }).then(format, (error) => {
      if (!error.code) throw error;
      return `error ${error.code}`;
    });
    simulated.push(answer);
  }
  compare("the testnet contract (simulated)", simulated);
  console.log(`testnet contract = Wasm in Node on ${simulated.length} cases (simulated)`);

  // Real transactions: two of the game's levels and the 3,600-tick run.
  const { runner } = await accounts(["runner"]);
  const chosen = [
    cases.findIndex(({ name }) => name === `${SHIPPED[0].name}, best`),
    cases.findIndex(({ name }) => name === `${SHIPPED.at(-1).name}, best`),
    handmade.length - 1,
  ];
  const report = [
    `- Native Rust and Wasm in Node agree on ${cases.length} cases.`,
    `- The deployed contract agrees on ${simulated.length} of them, simulated by the RPC server.`,
  ];
  for (const i of chosen) {
    const { level: bytes, inputs, name } = cases[i];
    const sent = await level.send("replay_with", { level: bytes, inputs }, runner.signer);
    const answer = format(sent.value);
    if (answer !== wasm[i]) throw new Error(`${name}: testnet says "${answer}", Wasm says "${wasm[i]}"`);
    const cpu = (metricsOf(sent.response).cpu_insn / 1e6).toFixed(2);
    console.log(`testnet transaction: ${name}, ${sent.value.ticks} ticks, ${cpu}M instructions`);
    console.log(`  ${explorer.tx(sent.txHash)}`);
    report.push(
      `- Transaction: ${name}, ${sent.value.ticks} ticks, ${cpu}M instructions charged: ` +
      link(sent.txHash, explorer.tx(sent.txHash)),
    );
  }
  saveEvidence("parity", "node scripts/parity.mjs --testnet", report);
}

function hex(bytes) {
  return Buffer.from(bytes).toString("hex");
}
