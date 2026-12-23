#!/usr/bin/env node
// Deploys a hub with the hand-made levels to Stellar testnet and writes the
// addresses to deployment.json and EVIDENCE.md.
//
//   node scripts/deploy.mjs                 needs nothing but network access
//   node scripts/deploy.mjs --timelock 60   ledgers an engine must wait (default 720, 1 hour)
//   node scripts/deploy.mjs --days 28       how long the bounties run (default 28, at most 30)
//
// The admin and creator keys are made on first use, funded by friendbot and
// kept in .secrets/, which git ignores.
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadEngine } from "../engine-web/engine.mjs";
import { link, saveEvidence } from "./lib/evidence.mjs";
import { pathOf } from "./lib/paths.mjs";
import { levelsWithRuns } from "./lib/runs.mjs";
import { XLM, XLM_CONTRACT, accounts, createHub, explorer, hubCaller, network, upload } from "./lib/testnet.mjs";

const POT = 250n * XLM;
const LEDGERS_PER_DAY = 17_280;

const { values: options } = parseArgs({
  options: {
    timelock: { type: "string", default: "720" },
    days: { type: "string", default: "28" },
  },
});

const engine = await loadEngine();
const { admin, creator } = await accounts(["admin", "creator"], "deploy");

const hubWasm = await upload("hub", admin.signer);
const engineWasm = await upload("level_v1", admin.signer);
const { id, txHash } = await createHub({
  admin,
  hubHash: hubWasm.wasmHash,
  engineHash: engineWasm.wasmHash,
  timelock: Number(options.timelock),
});
console.log(`hub ${id}\n  ${explorer.tx(txHash)}`);

const hub = hubCaller(id);
const levels = [];
for (const { name, bytes, opening } of levelsWithRuns(engine)) {
  const sent = await hub.send(
    "create_level",
    {
      creator: creator.address,
      level: bytes,
      inputs: opening,
      pot: POT,
      duration_ledgers: Math.round(Number(options.days) * LEDGERS_PER_DAY),
    },
    creator.signer,
  );
  levels.push({ name, address: sent.value, tx: sent.txHash });
  console.log(`${name} ${sent.value}\n  ${explorer.tx(sent.txHash)}`);
}

const deployment = {
  network: "testnet",
  passphrase: network.passphrase,
  rpcUrl: network.rpcUrl,
  hub: id,
  token: XLM_CONTRACT,
  hubWasmHash: Buffer.from(hubWasm.wasmHash).toString("hex"),
  engineWasmHash: Buffer.from(engineWasm.wasmHash).toString("hex"),
  createdBy: txHash,
  levels,
};
writeFileSync(pathOf("deployment.json"), `${JSON.stringify(deployment, null, 2)}\n`);
console.log("wrote deployment.json");
saveEvidence("deployment", "node scripts/deploy.mjs", [
  `- Hub: ${link(id, explorer.contract(id))}, created in ${link(txHash, explorer.tx(txHash))}`,
  ...levels.map(
    ({ name, address, tx }) =>
      `- ${name}: ${link(address, explorer.contract(address))}, published in ${link(tx, explorer.tx(tx))}`,
  ),
]);
