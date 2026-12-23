// Read from the network what a contract runs.
import { Address } from "@stellar/stellar-sdk";
import { ledgerKey, server } from "./testnet.mjs";

const TAG = "engine";
const BATCH = 100;

const hex = (bytes) => Buffer.from(bytes).toString("hex");

/**
 * Contract id -> { wasm } for a contract with code of its own, or
 * { owner, tag } for one that takes its code from another contract's tag.
 */
export async function executablesOf(ids) {
  const found = new Map();
  for (let at = 0; at < ids.length; at += BATCH) {
    const keys = ids.slice(at, at + BATCH).map(ledgerKey.instance);
    for (const { val } of (await server.getLedgerEntries(...keys)).entries) {
      const { contract, val: entry } = val.contractData;
      const { wasmHash, externalRef } = entry.instance.executable;
      found.set(Address.fromScAddress(contract).toString(), wasmHash
        ? { wasm: hex(wasmHash.value) }
        : { owner: Address.fromScAddress(externalRef.executableOwner).toString(), tag: String(externalRef.tag) });
    }
  }
  return found;
}

/** Throws unless each level takes its code from this hub's engine tag. */
export function assertFollow(executables, hubId, levels) {
  for (const id of levels) {
    const { owner, tag } = executables.get(id) ?? {};
    if (owner !== hubId || tag !== TAG) throw new Error(`${id} does not follow the hub's tag`);
  }
}
