#!/usr/bin/env node
// Checks EVIDENCE.md against the network, in seconds and without sending
// anything.
//
//   npm run verify
//
// Every transaction it links to has to exist, to have succeeded (or failed, if
// the text says REJECTED), and to have called the function the text is about.
// Every contract has to run what we say: the hubs artifacts/hub.wasm, the
// levels whatever their hub's tag points at. Every record of the standing hub
// is replayed by its contract. Prints a table and exits with 0 only if all of
// it holds.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { TransactionBuilder } from "@stellar/stellar-sdk";
import { HUB_ERRORS, failureOf } from "../client/hub.mjs";
import { Checks, guard } from "./lib/cli.mjs";
import { readEvidence } from "./lib/evidence.mjs";
import { assertFollow, executablesOf } from "./lib/inspect.mjs";
import { horizon } from "./lib/network.mjs";
import { pathOf, readWasm } from "./lib/paths.mjs";
import { LEVELS } from "./lib/runs.mjs";
import { XLM, hubCaller, levelCaller, network, server } from "./lib/testnet.mjs";

guard({ minutes: 3 });

/** How each kind of line in EVIDENCE.md begins, and the contract function behind it. */
const FUNCTIONS = [
  ["Hub", "create contract"],
  ["Published", "create_level"],
  ["Committed", "commit"],
  ["Revealed", "reveal"],
  ["REJECTED activation", "activate_engine"],
  ["REJECTED", "reveal"],
  ["Proposed", "propose_engine"],
  ["ACCEPTED activation", "activate_engine"],
  ["Activation", "activate_engine"],
  ["Settled", "settle"],
  ["Transaction", "replay_with"],
];
/** The sections that have a hub, and the engine it should run now. */
const HUBS = { demo: "level_v2", "full hub": "level_v2", deployment: "level_v1" };

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const checks = new Checks();
const work = [];
const add = (what, check) => work.push(checks.run(what, check));

const linked = new Set();
for (const section of [...Object.keys(HUBS), "parity"]) {
  for (const line of readEvidence(section).split("\n").filter((text) => text.startsWith("- "))) {
    for (const [, hash] of line.matchAll(/\/tx\/([0-9a-f]{64})/g)) {
      linked.add(hash);
      add(`${section}: ${label(line)}`, () => transaction(hash, line));
    }
  }
}

for (const [section, engineName] of Object.entries(HUBS)) {
  const [hubId, ...levels] = [...new Set(readEvidence(section).match(/\bC[A-Z2-7]{55}\b/g))];
  add(`${section}: the hub runs artifacts/hub.wasm`, async () => {
    const wasm = sha256(readWasm("hub"));
    assert.equal((await executablesOf([hubId])).get(hubId)?.wasm, wasm, "it runs something else");
    return wasm.slice(0, 16);
  });
  add(`${section}: the hub's tag points at ${engineName}.wasm`, async () => {
    const wasm = Buffer.from(await hubCaller(hubId).view("engine")).toString("hex");
    assert.equal(wasm, sha256(readWasm(engineName)), "it points at something else");
    return wasm.slice(0, 16);
  });
  add(`${section}: every level takes its code from that tag`, async () => {
    // The full hub's levels are not listed one by one in EVIDENCE.md.
    const ids = levels.length ? levels : await hubCaller(hubId).view("open_levels");
    assertFollow(await executablesOf(ids), hubId, ids);
    return `${ids.length} levels`;
  });
}

const deployment = JSON.parse(readFileSync(pathOf("deployment.json"), "utf8"));
const hub = hubCaller(deployment.hub);
add("deployment.json and EVIDENCE.md name the same hub", () => {
  assert.ok(readEvidence("deployment").includes(deployment.hub), "they do not");
});
add("README.md links only to what is in EVIDENCE.md", () => {
  const readme = readFileSync(pathOf("README.md"), "utf8");
  const hashes = [...readme.matchAll(/\/tx\/([0-9a-f]{64})/g)].map(([, hash]) => hash);
  assert.deepEqual(hashes.filter((hash) => !linked.has(hash)), [], "other transactions");
  assert.ok(readme.includes(deployment.hub), "README.md names another hub");
  return `${hashes.length} transactions and the hub`;
});
deployment.levels.forEach(({ name, address }, i) => {
  add(`standing hub: "${name}" is the level in levels/, and its record replays`, async () => {
    const [data, holds, record, info] = await Promise.all([
      levelCaller(address).view("data"),
      hub.view("verify_record", { level: address }),
      hub.view("record", { level: address }),
      hub.view("level_info", { level: address }),
    ]);
    assert.equal(sha256(data), sha256(LEVELS[i].bytes), "the level differs");
    assert.equal(holds, true, "the record does not replay");
    return `${record.ticks} ticks, ${info.pot / XLM} XLM${info.settled ? ", settled" : ""}`;
  });
});

await Promise.all(work);
checks.report();

/** The words before the first link, number or explanation. */
function label(line) {
  return line.slice(2).split(/: \[|\(\d|;|, created|, published/)[0].replace(/[[\]`*]/g, "").slice(0, 72);
}

async function transaction(hash, line) {
  const found = await horizon(`/transactions/${hash}`);
  assert.ok(found, "it does not exist");
  const rejected = line.startsWith("- REJECTED");
  assert.equal(found.successful, !rejected, found.successful ? "it succeeded" : "it failed");

  const { hostFunction } = TransactionBuilder.fromXdr(found.envelope_xdr, network.passphrase)
    .toEnvelope().v1.tx.operations[0].body.invokeHostFunctionOp;
  const call = hostFunction.invokeContract;
  const called = call ? String(call.functionName) : "create contract";
  // In the deployment section, a line with a level's name is its publication.
  const [, expected] = FUNCTIONS.find(([start]) => line.startsWith(`- ${start}`)) ?? [, "create_level"];
  assert.equal(called, expected, `it calls ${called}`);

  if (!rejected) return `${called} succeeded`;
  // RPC servers keep the reason for about a week, Horizon only the failure.
  const kept = await server.getTransaction(hash);
  if (kept.status === "NOT_FOUND") return `${called} failed (the reason is no longer kept)`;
  const reason = HUB_ERRORS[failureOf(kept).code];
  assert.ok(reason && line.includes(reason), `it failed with ${reason}`);
  return `${called} failed with ${reason}`;
}
