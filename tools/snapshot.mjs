#!/usr/bin/env node
// Saves what the hub in deployment.json holds right now to web/data/snapshot.json,
// so the site has real levels and records before (or without) any network call.
//
//   npm run snapshot:web        then: npm run build:web
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { rpc } from "@stellar/stellar-sdk";
import { ContractCaller, TESTNET, readSpec } from "../../client/hub.mjs";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root));

/** Every level of a hub with its data and record, as plain JSON values. */
export async function takeSnapshot(hubId, server = new rpc.Server(process.env.STELLAR_RPC_URL ?? TESTNET.rpcUrl)) {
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
  return plain({ hub: hubId, ledger: sequence, takenAt: new Date().toISOString(), levels });
}

/** Bytes become hex and bigints become strings. */
function plain(value) {
  if (typeof value === "bigint") return String(value);
  if (value instanceof Uint8Array) return Buffer.from(value).toString("hex");
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, plain(v)]));
  return value;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { hub } = JSON.parse(read("deployment.json"));
  const snapshot = await takeSnapshot(hub);
  writeFileSync(new URL("web/data/snapshot.json", root), `${JSON.stringify(snapshot, null, 1)}\n`);
  console.log(`web/data/snapshot.json: ${snapshot.levels.length} levels at ledger ${snapshot.ledger}`);
}
