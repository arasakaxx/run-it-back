#!/usr/bin/env node
// Puts a new standing hub with the game's levels on Stellar testnet.
//
//   npm run deploy                          needs only a network connection
//   npm run deploy -- --timelock 720        ledgers an engine must wait (default 720, 1 hour)
//   npm run deploy -- --days 30             how long the bounties run (default 30, the longest)
//
// Safe to run again: every run makes a new hub and a new creator, and writes
// deployment.json, EVIDENCE.md and the hub's address in README.md only when all
// levels are published. If it fails half way, the old deployment stays in place.
// Ends by listing what has to be regenerated and checked.
//
// Keys are made on the way, funded by friendbot and kept in .secrets/, which git
// ignores. The admin is the same every time. The pots of an old hub go back to
// its creator, or to whoever beat it, when anyone settles its levels.
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { guard } from "./lib/cli.mjs";
import { link, replaceSection, saveEvidence } from "./lib/evidence.mjs";
import { pathOf } from "./lib/paths.mjs";
import { LEVELS } from "./lib/runs.mjs";
import {
  XLM, XLM_CONTRACT, accounts, createHub, explorer, hubCaller, network, upload,
} from "./lib/testnet.mjs";

guard({ minutes: 15 });

const POT = 250n * XLM;
const LEDGERS_PER_DAY = 17_280;

const { values: options } = parseArgs({
  options: {
    timelock: { type: "string", default: "720" },
    days: { type: "string", default: "30" },
  },
});
const duration = Math.round(Number(options.days) * LEDGERS_PER_DAY);

const newCreator = `creator ${new Date().toISOString()}`;
const { admin, [newCreator]: creator } = await accounts(["admin", newCreator], "deploy");

const hubWasm = await upload("hub", admin.signer);
const engineWasm = await upload("level_v1", admin.signer);
const { id, txHash } = await createHub({
  admin,
  hubHash: hubWasm.wasmHash,
  engineHash: engineWasm.wasmHash,
  timelock: Number(options.timelock),
});
console.log(`Hub ${id}\n  ${explorer.tx(txHash)}`);

const hub = hubCaller(id);
const levels = [];
for (const { name, bytes, opening } of LEVELS) {
  const sent = await hub.send(
    "create_level",
    { creator: creator.address, level: bytes, inputs: opening, pot: POT, duration_ledgers: duration },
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
saveEvidence("deployment", "npm run deploy", [
  `- Hub: ${link(id, explorer.contract(id))}, created in ${link(txHash, explorer.tx(txHash))}`,
  ...levels.map(
    ({ name, address, tx }) =>
      `- ${name}: ${link(address, explorer.contract(address))}, published in ${link(tx, explorer.tx(tx))}`,
  ),
]);
replaceSection("README.md", "hub", `${link(id, explorer.contract(id))}`);

const { deadline } = await hub.view("level_info", { level: levels[0].address });
const ends = new Date(Date.now() + duration * 5_000).toISOString().slice(0, 10);
console.log(`
The bounties end with ledger ${deadline}, around ${ends}. Now run:

  npm run snapshot:web && npm run build:web    the website's copy of the new hub
  node scripts/parity.mjs --testnet            the new contracts against the engine (needs Rust)
  npm run verify                               every id and transaction in EVIDENCE.md
  npm test

and commit deployment.json, EVIDENCE.md, README.md and web/.`);
