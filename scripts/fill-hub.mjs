#!/usr/bin/env node
// Upgrades a hub that is as full as a hub can be, on testnet, in about six
// minutes.
//
//   node scripts/fill-hub.mjs          run it and print links
//   node scripts/fill-hub.mjs --save   also update EVIDENCE.md
//
// Makes a hub of its own with the largest limits, publishes the most expensive
// level we know in every slot, and activates engine version 2. This is the
// worst mix that contracts/hub/tests/gate_cost.rs measures in the test host.
// The first two levels are published by two people at the same moment, which
// makes them want the same id: one of the calls has to be simulated again.
import assert from "node:assert/strict";
import { loadEngine } from "../engine-web/engine.mjs";
import { heaviestCases } from "./lib/cases.mjs";
import { guard } from "./lib/cli.mjs";
import { link, relink, saveEvidence } from "./lib/evidence.mjs";
import {
  MAX_OPEN_LEVELS, XLM, accounts, balanceOf, createHub, explorer, hubCaller, levelCaller,
  metricsOf, untilLedger, upload,
} from "./lib/testnet.mjs";

guard({ minutes: 20 });

const TIMELOCK = 12;
const DAY = 17_280;
const NETWORK_LIMIT = 400;

const engine = await loadEngine();
const [{ level, inputs }] = heaviestCases(engine);
const { ticks } = engine.replay(level, inputs);

const { admin, creator, rival } = await accounts(["admin", "creator", "rival"]);
const hubWasm = await upload("hub", admin.signer);
const v1 = await upload("level_v1", admin.signer);
const v2 = await upload("level_v2", admin.signer);
const created = await createHub({
  admin, hubHash: hubWasm.wasmHash, engineHash: v1.wasmHash, timelock: TIMELOCK,
});
const hub = hubCaller(created.id);
console.log(`hub ${hub.id}`);

const pot = await hub.view("min_pot", { ticks });
const levelBy = (who) => ({ creator: who.address, level, inputs, pot, duration_ledgers: DAY });
const publish = (who) => hub.send("create_level", levelBy(who), who.signer);

const together = await Promise.all([publish(creator), publish(rival)]);
const retries = together.reduce((sum, { attempts }) => sum + attempts - 1, 0);
assert.notEqual(together[0].value, together[1].value);
console.log(`two levels published at the same moment, ${retries} of the calls simulated again`);

while ((await hub.view("open_levels")).length < MAX_OPEN_LEVELS) {
  const { txHash } = await publish(creator);
  console.log(`published ${explorer.tx(txHash)}`);
}
await assert.rejects(hub.simulate("create_level", levelBy(creator)), /TooManyOpenLevels/);
const locked = await balanceOf(hub.id);
assert.equal(locked, BigInt(MAX_OPEN_LEVELS) * pot);

const proposed = await hub.send("propose_engine", { wasm_hash: v2.wasmHash }, admin.signer);
await untilLedger(proposed.value.activate_after + 1);
const activated = await hub.send("activate_engine", {}, rival.signer);
assert.equal(activated.value, MAX_OPEN_LEVELS);
for (const address of await hub.view("open_levels")) {
  assert.equal(await levelCaller(address).view("engine_version"), 2);
}
assert.equal(await balanceOf(hub.id), locked);

const { envelopeXdr } = activated.response;
const { footprint } = envelopeXdr.v1.tx.ext.sorobanData.resources;
const entries = footprint.readOnly.length + footprint.readWrite.length;
const cpu = (metricsOf(activated.response).cpu_insn / 1e6).toFixed(1);
const size = (envelopeXdr.toXdr().length / 1024).toFixed(1);
const lines = [
  `- Hub: ${link(hub.id, explorer.contract(hub.id))}, with the largest limits a hub accepts.`,
  `- ${MAX_OPEN_LEVELS} levels open, every slot taken, each with a ${ticks}-tick record on the most ` +
    `expensive level we know; ${locked / XLM} XLM locked. One more level is refused with TooManyOpenLevels.`,
  `- Two of them were published at the same moment by two accounts; ${retries} of the calls had to be ` +
    "simulated again, and both went through.",
  `- Activation of engine version 2: all ${MAX_OPEN_LEVELS} records replayed and all levels switched in ` +
    `one transaction, **${cpu}M instructions** of the ${NETWORK_LIMIT}M allowed, ${entries} footprint ` +
    `entries of 400, ${size} KB of 129: ${link(activated.txHash, explorer.tx(activated.txHash))}`,
];
console.log(lines.join("\n"));
if (process.argv.includes("--save")) {
  saveEvidence("full hub", "node scripts/fill-hub.mjs --save", lines);
  relink("README.md", "thirty levels moved at once", explorer.tx(activated.txHash));
}
