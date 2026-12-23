// A hub of its own on testnet with the eight levels, for the live tests and for
// filming, so that neither puts its runs and levels on the public hub.
import { readFileSync } from "node:fs";
import { SHIPPED } from "../../levels/shipped.mjs";
import { accounts, createHub, hubCaller, upload } from "../../scripts/lib/testnet.mjs";
import { takeSnapshot } from "../../web/tools/snapshot.mjs";

const XLM = 10_000_000n;
const LEDGERS_PER_DAY = 17_280;

/**
 * Resolves with { hub, addresses, publishTx, data }. `data` is web/vendor/data.mjs
 * for this hub: serve it in place of the real one and the page uses this hub.
 */
export async function makeTestHub() {
  const { admin, creator } = await accounts(["admin", "creator"]);
  const hubWasm = await upload("hub", admin.signer);
  const engineWasm = await upload("level_v1", admin.signer);
  const { id } = await createHub({ admin, hubHash: hubWasm.wasmHash, engineHash: engineWasm.wasmHash, timelock: 720 });
  const hub = hubCaller(id);
  const levels = [];
  for (const { level, opening } of SHIPPED) {
    const sent = await hub.send("create_level", {
      creator: creator.address, level, inputs: opening, pot: 250n * XLM, duration_ledgers: 28 * LEDGERS_PER_DAY,
    }, creator.signer);
    levels.push({ address: sent.value, tx: sent.txHash });
  }
  return { hub, addresses: levels.map(({ address }) => address), publishTx: levels[0].tx, data: await dataFor(id, levels) };
}

async function dataFor(hubId, levels) {
  const url = new URL("../../web/vendor/data.mjs", import.meta.url);
  const { deployment } = await import(url);
  const replace = (text, key, value) =>
    text.replace(new RegExp(`^export const ${key} = .*$`, "m"), () => `export const ${key} = ${JSON.stringify(value)};`);
  const changed = replace(readFileSync(url, "utf8"), "deployment", { ...deployment, hub: hubId, levels });
  return replace(changed, "snapshot", await takeSnapshot(hubId));
}
