#!/usr/bin/env node
// The whole story on Stellar testnet, from nothing, in three to four minutes.
//
//   npm run demo                  needs Node and a network connection, no keys
//   npm run demo -- --save        also update EVIDENCE.md and the links in README.md
//
// Makes fresh accounts and a hub of its own, plays the story, then reads every
// transaction and balance back from the network and prints a table of checks.
// Exits with 0 only if all of them pass.
//
// Most of the time goes into two timelocks. They are the shortest the hub
// accepts (12 ledgers, about a minute each); a hub people rely on would have
// far longer ones. The bounties last 24 ledgers. The hub accepts 12, but that
// would not make this any faster and would leave little time on a slow day.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Address, scValToNative, xdr } from "@stellar/stellar-sdk";
import { HUB_ERRORS, commitmentFor, failureOf, newSalt } from "../client/hub.mjs";
import { DEATHS, loadEngine } from "../engine-web/engine.mjs";
import { Checks, guard } from "./lib/cli.mjs";
import { link, relink, replaceSection, saveEvidence } from "./lib/evidence.mjs";
import { assertFollow, executablesOf } from "./lib/inspect.mjs";
import { readWasm } from "./lib/paths.mjs";
import { LEVELS } from "./lib/runs.mjs";
import {
  XLM, accounts, balanceOf, createHub, explorer, hubCaller, ledgerKey, levelCaller, metricsOf,
  sendRefused, server, untilLedger, upload,
} from "./lib/testnet.mjs";

guard({ minutes: 10 });

const POT = 100n * XLM;
const TIMELOCK = 12;
const DURATION = 24;
/** What friendbot gives, and more than anybody can spend on fees here. */
const STARTING_BALANCE = 10_000n * XLM;
const FEES = 2n * XLM;

const started = performance.now();
const report = [];
const sentTransactions = [];
let steps = 0;

const engine = await loadEngine();
const [contested, unbeaten] = LEVELS;
const levels = [contested, unbeaten];

console.log("Run It Back on Stellar testnet: test money, scripted players, real contracts.");

const people = await accounts(["admin", "creator", "ana", "ben", "cleo"]);
const { admin, creator, ana, ben, cleo } = people;
step("Five new accounts from friendbot, 10,000 test XLM each");
for (const [name, { address }] of Object.entries(people)) account(name, address);

const [hubWasm, v1, v2, bad] = await Promise.all([
  upload("hub", admin.signer), upload("level_v1", creator.signer),
  upload("level_v2", ana.signer), upload("level_bad_physics", ben.signer),
]);
const created = await createHub({
  admin, hubHash: hubWasm.wasmHash, engineHash: v1.wasmHash, timelock: TIMELOCK,
});
const hub = hubCaller(created.id);
step("A new hub and engine, from the Wasm files in this repository");
contract("Hub", hub.id);
tx("Hub created", created.txHash);

// The first timelock runs while the players play.
const badProposal = hub.send("propose_engine", { wasm_hash: bad.wasmHash }, admin.signer);
badProposal.catch(() => {}); // reported where it is awaited

const publish = (level) => ({
  creator: creator.address, level: level.bytes, inputs: level.opening, pot: POT,
  duration_ledgers: DURATION,
});
for (const level of levels) {
  const sent = await hub.send("create_level", publish(level), creator.signer);
  level.id = sent.value;
  level.tx = sent;
}
step("The creator publishes two levels by clearing them, with 100 XLM on each");
for (const level of levels) {
  contract(level.name, level.id);
  tx(`Published "${level.name}"; the contract replayed its creator's clear of ${ticksOf(level, level.opening)} ticks`, level.tx.txHash, level.tx);
}
await refusedLocally("NotCleared", "create_level", { ...publish(contested), inputs: contested.opening.slice(0, 3) },
  "A level its creator has not cleared cannot be published");

// Three players commit in one ledger and reveal in the next.
const copy = contested.opening;
const forged = contested.fast.slice(0, -1);
const [copied, faked, faster] = await Promise.all([
  commit(ben, copy), commit(cleo, forged), commit(ana, contested.fast),
]);
await untilLedger(Math.max(copied.ledger, faked.ledger, faster.ledger) + 1);
const [copyRefused, fakeRefused, record] = await Promise.all([
  revealRefused(ben, copied, "NotFaster"),
  revealRefused(cleo, faked, "NotCleared"),
  hub.send("reveal", faster.args, ana.signer),
]);

step("Ben hands in a copy of the creator's run");
tx("Committed a hash of a run", copied.txHash, copied);
tx("REJECTED a copy, committed after the original: failed with NotFaster (#13)", copyRefused, null, "NotFaster");

step("Cleo hands in a run that stops one input short of the goal");
tx("Committed a hash of a run", faked.txHash, faked);
tx("REJECTED a run that does not clear: failed with NotCleared (#5)", fakeRefused, null, "NotCleared");

step("Ana really is faster: she commits, then reveals");
tx("Committed a hash of a run", faster.txHash, faster);
tx("Revealed; the contract replayed the run and moved the record", record.txHash, record);
note(`The record went from ${ticksOf(contested, contested.opening)} to ${record.value.ticks} ticks (60 per second)`);

step("Somebody proposes an engine with different gravity, and the gate refuses it");
const proposedBad = await badProposal;
tx("Proposed the bad engine", proposedBad.txHash);
await timelock(proposedBad.value);
const activation = {
  levels: levels.map(({ id }) => id),
  reads: [ledgerKey.code(bad.wasmHash)],
  writes: [
    ledgerKey.instance(hub.id),
    ledgerKey.data(hub.id, xdr.ScVal.scvExecutableTag("engine"), "persistent"),
  ],
};
const refused = await sendRefused(hub, "activate_engine", {}, ben.signer, activation);
assert.equal(HUB_ERRORS[refused.code], "EngineBreaksRecord");
tx("REJECTED activation of the bad engine: failed with EngineBreaksRecord (#18)", refused.txHash, null, "EngineBreaksRecord");
note(whatTheGateSaw(refused.response));

step("An engine with the same behaviour is accepted, and every level moves in one transaction");
const proposedGood = await hub.send("propose_engine", { wasm_hash: v2.wasmHash }, admin.signer);
tx("Proposed engine version 2", proposedGood.txHash);
await timelock(proposedGood.value);
const accepted = await hub.send("activate_engine", {}, cleo.signer);
tx(`ACCEPTED activation: ${accepted.value} records replayed on the new engine, then all levels switched`, accepted.txHash, accepted);

const { deadline } = await hub.view("level_info", { level: unbeaten.id });
await untilLedger(deadline + 1);
const [paid, refunded] = await Promise.all([
  hub.send("settle", { level: contested.id }, ben.signer),
  hub.send("settle", { level: unbeaten.id }, cleo.signer),
]);
step("The deadlines have passed, and anyone can have the pots paid out");
tx(`Settled "${contested.name}": 100 XLM paid to Ana, the record holder`, paid.txHash, paid);
tx(`Settled "${unbeaten.name}": 100 XLM paid back to the creator, whom nobody beat`, refunded.txHash, refunded);
await refusedLocally("AlreadySettled", "settle", { level: contested.id }, "A pot cannot be paid twice");

console.log("\nReading everything back from the network");
const checks = new Checks();
await Promise.all([
  ...sentTransactions.map(({ text, hash, expected }) => checks.run(text, () => readBack(hash, expected))),
  checks.run("The hub runs artifacts/hub.wasm", async () => {
    const wasm = createHash("sha256").update(readWasm("hub")).digest("hex");
    assert.equal((await executablesOf([hub.id])).get(hub.id)?.wasm, wasm);
    return wasm.slice(0, 16);
  }),
  checks.run("Both levels take their code from the hub's tag", async () => {
    const ids = levels.map(({ id }) => id);
    assertFollow(await executablesOf(ids), hub.id, ids);
  }),
  checks.run("Both levels run engine version 2", async () => {
    for (const { id } of levels) assert.equal(await levelCaller(id).view("engine_version"), 2);
  }),
  checks.run("Both records still replay on the new engine", async () => {
    for (const { id } of levels) assert.equal(await hub.view("verify_record", { level: id }), true);
  }),
  checks.run("Ana holds the record of the first level", async () => {
    const { holder, ticks } = await hub.view("record", { level: contested.id });
    assert.equal(holder, ana.address);
    return `${ticks} ticks`;
  }),
  checks.run("The hub has paid everything out", () => holds(hub.id, 0n, 0n)),
  checks.run("Ana is up one pot, less fees", () => holds(ana.address, STARTING_BALANCE + POT)),
  checks.run("The creator is down one pot, less fees", () => holds(creator.address, STARTING_BALANCE - POT)),
  checks.run("Ben and Cleo have won nothing", async () => {
    await holds(ben.address, STARTING_BALANCE);
    await holds(cleo.address, STARTING_BALANCE);
  }),
]);
checks.report();
console.log(`Took ${Math.round((performance.now() - started) / 1000)} seconds.`);
if (process.argv.includes("--save") && !process.exitCode) {
  saveEvidence("demo", "npm run demo -- --save", report.slice(1));
  const show = (text, hash) => `- ${text}: ${link(`${hash.slice(0, 8)}…`, explorer.tx(hash))}`;
  replaceSection("README.md", "demo", [
    show("A faster run, replayed by the contract, takes the record", record.txHash),
    show("A copy of somebody's run is refused", copyRefused),
    show("An engine that would change a standing record is refused", refused.txHash),
  ].join("\n"));
  relink("README.md", "one patch refused", explorer.tx(refused.txHash));
}

// --- steps ---------------------------------------------------------------

async function commit(player, inputs) {
  const args = { player: player.address, level: contested.id, inputs, salt: newSalt() };
  const sent = await hub.send(
    "commit", { player: args.player, level: args.level, commitment: commitmentFor(args) }, player.signer,
  );
  return { ...sent, args };
}

/**
 * A client would stop here, because the simulation already fails. The reveal is
 * sent anyway, so that the refusal is on the ledger for everyone to see.
 */
async function revealRefused(player, { args }, reason) {
  await assert.rejects(hub.simulate("reveal", args), new RegExp(`${reason}|DeadlinePassed`));
  const key = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("Commitment"), new Address(args.player).toScVal(), new Address(args.level).toScVal(),
  ]);
  const { txHash, code } = await sendRefused(hub, "reveal", args, player.signer, {
    levels: [args.level],
    reads: [ledgerKey.data(hub.id, key, "temporary")],
  });
  assert.equal(HUB_ERRORS[code], reason);
  return txHash;
}

async function refusedLocally(reason, method, args, text) {
  await assert.rejects(hub.simulate(method, args), new RegExp(reason));
  note(`${text}: refused in simulation with ${reason}, nothing to send`);
}

async function timelock({ activate_after }) {
  const { sequence } = await server.getLatestLedger();
  const left = activate_after + 1 - sequence;
  if (left > 0) line(`The timelock ends in ${left} ledgers, about ${left * 5} seconds ...`);
  await untilLedger(activate_after + 1);
}

/** What the last replay inside a refused activation returned, next to the record. */
function whatTheGateSaw(response) {
  const answers = response.diagnosticEventsXdr
    .map(({ event }) => event.body.v0)
    .filter(({ topics }) => topics.map((topic) => scValToNative(topic)).join() === "fn_return,replay")
    .map(({ data }) => scValToNative(data));
  const seen = answers.at(-1);
  const before = ticksOf(contested, contested.fast);
  const now = seen.cleared
    ? `clears in ${seen.ticks} ticks, but along a different path`
    : seen.death
      ? `ends in death after ${seen.ticks} ticks (${DEATHS[seen.death]})`
      : `has not reached the goal when they run out`;
  return `The gate replayed Ana's ${before}-tick record on it: the same buttons now give a run that ${now}`;
}

async function readBack(hash, expected) {
  const response = await server.getTransaction(hash);
  if (!expected) {
    assert.equal(response.status, "SUCCESS");
    return `succeeded in ledger ${response.ledger}`;
  }
  assert.equal(response.status, "FAILED");
  assert.equal(HUB_ERRORS[failureOf(response).code], expected);
  return `refused in ledger ${response.ledger}: ${expected}`;
}

/** The balance is this much, or at most `fees` less. */
async function holds(address, amount, fees = FEES) {
  const balance = address.startsWith("C")
    ? await balanceOf(address)
    : (await server.getAccountEntry(address)).balance;
  const text = `${(Number(balance) / Number(XLM)).toFixed(2)} XLM`;
  assert.ok(balance <= amount && balance >= amount - fees, `holds ${text}`);
  return text;
}

function ticksOf(level, inputs) {
  return engine.replay(level.bytes, inputs).ticks;
}

// --- reporting -----------------------------------------------------------

function step(title) {
  console.log(`\n${++steps}. ${title}`);
  report.push("", `### ${title}`, "");
}
function line(text, url) {
  console.log(`   ${text}${url ? `\n   ${url}` : ""}`);
}
function note(text) {
  line(text);
  report.push(`- ${text}.`);
}
function account(name, address) {
  line(`${name.padEnd(8)}${address}`);
  report.push(`- ${name}: ${link(address, explorer.account(address))}`);
}
function contract(name, id) {
  line(`${name}: ${id}`);
  report.push(`- ${name}: ${link(id, explorer.contract(id))}`);
}
/** `expected` is the hub error of a transaction that has to fail. */
function tx(text, hash, sent, expected) {
  const cost = sent ? ` (${costOf(sent.response)})` : "";
  line(`${text}${cost}`, explorer.tx(hash));
  report.push(`- ${text}${cost}: ${link(hash, explorer.tx(hash))}`);
  sentTransactions.push({ text: text.split(/[:;]/)[0], hash, expected });
}
/** Instructions really charged, and the whole fee. */
function costOf(response) {
  const cpu = (metricsOf(response).cpu_insn / 1e6).toFixed(1);
  const fee = Number(response.resultXdr.feeCharged) / Number(XLM);
  return `${cpu}M instructions, ${fee.toFixed(4)} XLM fee`;
}
