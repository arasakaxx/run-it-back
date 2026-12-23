#!/usr/bin/env node
// Saves what the hub in deployment.json holds right now to web/data/snapshot.json,
// so the site has real levels and records before (or without) any network call.
//
//   npm run snapshot:web
import { readFileSync, writeFileSync } from "node:fs";
import { rpc } from "@stellar/stellar-sdk";
import { ContractCaller, TESTNET, readSpec } from "../../client/hub.mjs";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const hex = (bytes) => Buffer.from(bytes).toString("hex");

const { hub: hubId } = JSON.parse(read("deployment.json"));
const server = new rpc.Server(process.env.STELLAR_RPC_URL ?? TESTNET.rpcUrl);
const hub = new ContractCaller({ id: hubId, spec: readSpec(read("artifacts/hub.wasm")), server });
const levelSpec = readSpec(read("artifacts/level_v1.wasm"));

const { sequence } = await server.getLatestLedger();
const count = await hub.view("level_count");
const levels = [];
for (let start = 0; start < count; start += 20) {
  for (const info of await hub.view("levels", { start, limit: 20 })) {
    const level = new ContractCaller({ id: info.address, spec: levelSpec, server });
    const [data, record] = await Promise.all([level.view("data"), hub.view("record", { level: info.address })]);
    levels.push({ data, info, record });
  }
}

const plain = (_, value) =>
  typeof value === "bigint" ? String(value)
    : value?.type === "Buffer" ? hex(value.data)
      : value instanceof Uint8Array ? hex(value) : value;
const snapshot = { hub: hubId, ledger: sequence, takenAt: new Date().toISOString(), levels };
writeFileSync(new URL("web/data/snapshot.json", root), `${JSON.stringify(snapshot, plain, 1)}\n`);
console.log(`web/data/snapshot.json: ${levels.length} levels at ledger ${sequence}`);
