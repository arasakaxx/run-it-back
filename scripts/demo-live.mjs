#!/usr/bin/env node
// The whole story on Stellar testnet, from nothing, in about eight minutes.
//
//   node scripts/demo-live.mjs          run it and print links
//   node scripts/demo-live.mjs --save   also write them to EVIDENCE.md
//
// It makes fresh friendbot-funded accounts and a hub of its own with a very
// short timelock, checks every claim, and stops with an error if one is false.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { Address, xdr } from "@stellar/stellar-sdk";
import { HUB_ERRORS, commitmentFor, newSalt } from "../client/hub.mjs";
import { loadEngine } from "../engine-web/engine.mjs";
import { pathOf } from "./lib/paths.mjs";
import { levelsWithRuns } from "./lib/runs.mjs";
import {
  XLM, accounts, balanceOf, createHub, explorer, hubCaller, ledgerKey, levelCaller, metricsOf,
  sendRefused, untilLedger, upload,
} from "./lib/testnet.mjs";

const POT = 100n * XLM;
const TIMELOCK = 3;
/** Two bounties end during the demo, the others stay open for a day. */
const SHORT = 72;
const LONG = 17_280;

const report = [];
const engine = await loadEngine();

step("Fresh accounts, contracts uploaded, hub created");
const { admin, creator, ana, ben } = await accounts(["admin", "creator", "ana", "ben"]);
const hubWasm = await upload("hub", admin.signer);
const v1 = await upload("level_v1", admin.signer);
const v2 = await upload("level_v2", admin.signer);
const bad = await upload("level_bad_physics", admin.signer);
const created = await createHub({
  admin, hubHash: hubWasm.wasmHash, engineHash: v1.wasmHash, timelock: TIMELOCK,
});
const hub = hubCaller(created.id);
contract("Hub", hub.id);
tx("Hub created", created.txHash);

step("Four levels published, each with a pot of 100 XLM");
const levels = levelsWithRuns(engine).slice(0, 4);
for (const [i, level] of levels.entries()) {
  const sent = await hub.send(
    "create_level",
    {
      creator: creator.address,
      level: level.bytes,
      inputs: level.opening,
      pot: POT,
      duration_ledgers: i < 2 ? SHORT : LONG,
    },
    creator.signer,
  );
  level.id = sent.value;
  contract(level.name, level.id);
  tx(`Published "${level.name}"; the contract replayed its creator's clear`, sent.txHash, sent);
}
const [contested, unbeaten] = levels;
assert.equal(await balanceOf(hub.id), 4n * POT);
note("The hub holds 400 XLM");

step("A level nobody has cleared cannot be published");
await refusedLocally("NotCleared", "create_level", {
  creator: creator.address,
  level: contested.bytes,
  inputs: contested.opening.slice(0, 3),
  pot: POT,
  duration_ledgers: SHORT,
});

step("Ana beats the creator: commit, then reveal");
await commitAndReveal(ana, contested, contested.fast);
const record = await hub.view("record", { level: contested.id });
assert.equal(record.holder, ana.address);
assert.equal(record.ticks, engine.replay(contested.bytes, contested.fast).ticks);
note(`Ana holds the record: ${record.ticks} ticks, creator's time was ${ticksOf(contested, contested.opening)}`);

step("Ben copies Ana's published run, then forges one");
await refusedOnChain("NotFaster", ben, contested, record.inputs, "a copy of Ana's run, committed later");
const forged = contested.fast.slice(0, -1);
await refusedOnChain("NotCleared", ben, contested, forged, "a run that stops short of the goal");

step("An engine with different physics is proposed, and the gate refuses it");
await propose(bad, "the bad engine");
const activate = {
  levels: levels.map(({ id }) => id),
  reads: [ledgerKey.code(bad.wasmHash)],
  writes: [
    ledgerKey.instance(hub.id),
    ledgerKey.data(hub.id, xdr.ScVal.scvExecutableTag("engine"), "persistent"),
  ],
};
const refused = await sendRefused(hub, "activate_engine", {}, ben.signer, activate);
assert.equal(refused.code, 18);
tx("REJECTED activation of the bad engine: failed with EngineBreaksRecord (#18)", refused.txHash);
await expectVersion(1);

step("An engine with identical behaviour is accepted: one transaction, every level");
await propose(v2, "engine version 2");
const accepted = await hub.send("activate_engine", {}, ben.signer);
assert.equal(accepted.value, 4);
tx("ACCEPTED activation: four records replayed on the new engine, then all levels switched", accepted.txHash, accepted);
await expectVersion(2);
for (const { id } of levels) assert.equal(await hub.view("verify_record", { level: id }), true);
assert.equal(await balanceOf(hub.id), 4n * POT);
note("Every standing record still verifies, and the hub still holds 400 XLM");

step("After the deadline anyone can settle");
const { deadline } = await hub.view("level_info", { level: unbeaten.id });
note(`Waiting for ledger ${deadline + 1}`);
await untilLedger(deadline + 1);
await settle(contested, ana, "Ana, the record holder");
await settle(unbeaten, creator, "the creator, whom nobody beat");
assert.equal(await balanceOf(hub.id), 2n * POT);
await refusedLocally("AlreadySettled", "settle", { level: contested.id });

console.log("\nEvery check passed.");
if (process.argv.includes("--save")) save();

// --- steps ---------------------------------------------------------------

async function commitAndReveal(player, level, inputs) {
  const { salt } = await commit(player, level, inputs);
  const sent = await hub.send(
    "reveal", { player: player.address, level: level.id, inputs, salt }, player.signer,
  );
  tx("Revealed; the contract replayed the run and moved the record", sent.txHash, sent);
}

async function commit(player, level, inputs) {
  const salt = newSalt();
  const run = { player: player.address, level: level.id };
  const commitment = commitmentFor({ ...run, salt, inputs });
  const sent = await hub.send("commit", { ...run, commitment }, player.signer);
  tx("Committed a hash of a run", sent.txHash);
  await untilLedger(sent.ledger + 1);
  return { salt };
}

/** The reveal is sent anyway, so that the refusal is on the ledger. */
async function refusedOnChain(reason, player, level, inputs, what) {
  const { salt } = await commit(player, level, inputs);
  const args = { player: player.address, level: level.id, inputs, salt };
  await assert.rejects(hub.simulate("reveal", args), new RegExp(reason));
  const key = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("Commitment"), new Address(player.address).toScVal(),
    new Address(level.id).toScVal(),
  ]);
  const { txHash, code } = await sendRefused(hub, "reveal", args, player.signer, {
    levels: [level.id],
    reads: [ledgerKey.data(hub.id, key, "temporary")],
  });
  assert.equal(HUB_ERRORS[code], reason);
  tx(`REJECTED ${what}: failed with ${reason} (#${code})`, txHash);
}

/** Refused in simulation, which is where a client normally finds out. */
async function refusedLocally(reason, method, args) {
  await assert.rejects(hub.simulate(method, args), new RegExp(reason));
  note(`${method} was refused in simulation: ${reason}`);
}

async function propose({ wasmHash }, what) {
  const sent = await hub.send("propose_engine", { wasm_hash: wasmHash }, admin.signer);
  tx(`Proposed ${what}`, sent.txHash);
  await untilLedger(sent.value.activate_after + 1);
}

async function expectVersion(version) {
  for (const { id, name } of levels) {
    assert.equal(await levelCaller(id).view("engine_version"), version, name);
  }
  note(`All ${levels.length} levels answer engine_version = ${version}`);
}

async function settle(level, winner, who) {
  const sent = await hub.send("settle", { level: level.id }, ben.signer);
  assert.equal(sent.value, winner.address);
  tx(`Settled "${level.name}": 100 XLM paid to ${who}`, sent.txHash, sent);
}

function ticksOf(level, inputs) {
  return engine.replay(level.bytes, inputs).ticks;
}

// --- reporting -----------------------------------------------------------

function step(title) {
  console.log(`\n${title}`);
  report.push(`\n## ${title}\n`);
}
function line(text, link) {
  console.log(`  ${text}${link ? `\n    ${link}` : ""}`);
}
function note(text) {
  line(text);
  report.push(`- ${text}.`);
}
function contract(name, id) {
  line(`${name}: ${id}`);
  report.push(`- ${name}: [\`${id}\`](${explorer.contract(id)})`);
}
function tx(text, hash, sent) {
  const cpu = sent && metricsOf(sent.response).cpu_insn;
  const cost = cpu ? ` (${(cpu / 1e6).toFixed(1)}M instructions)` : "";
  line(`${text}${cost}`, explorer.tx(hash));
  report.push(`- ${text}${cost}: [\`${hash}\`](${explorer.tx(hash)})`);
}
function save() {
  const intro = [
    "# Evidence on Stellar testnet",
    "",
    `Written by \`node scripts/demo-live.mjs --save\` on ${new Date().toISOString().slice(0, 10)}.`,
    "Every line below was checked by that script while it ran; run it again to get your own.",
    "The accounts are fresh and scripted, and the runs come from `tools/solver.mjs`: this shows",
    "that the contracts work, not that people used them. Testnet is reset from time to time, and",
    "then these links stop working.",
  ];
  writeFileSync(pathOf("EVIDENCE.md"), `${[...intro, ...report].join("\n")}\n`);
  console.log("wrote EVIDENCE.md");
}
