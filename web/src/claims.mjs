// Taking a record: seal a run (commit), wait a ledger, open it (reveal).
//
// A claim is saved before anything is sent, and every step first asks the
// contract where things stand. So it can be continued from any point: after a
// closed tab, a lost answer or a dead server.
import { fromHex, toHex } from "./store.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const NOT_CLEARED = 5;
const COMMITS_CLOSED = 7;
const DEADLINE_PASSED = 9;
const NO_COMMITMENT = 10;
const REVEAL_TOO_SOON = 11;
const COMMITMENT_MISMATCH = 12;
const FINAL = new Set([4, NOT_CLEARED, 6, COMMITS_CLOSED, 8, DEADLINE_PASSED, 13]);

/** Steps in order, for the interface. */
export const STEPS = ["account", "seal", "wait", "open", "done"];

/**
 * store: where claims are kept, one per level. onChange(claim) runs after every
 * step. A claim ends with step "done", or with `refused` (a hub error code), or
 * stops with `trouble` ({ message, offline }), after which `advance` may be called again.
 */
export class Claims {
  #running = new Map();
  constructor({ store, onChange = () => {} }) {
    this.store = store;
    this.onChange = onChange;
  }

  all() {
    return Object.values(this.store.get("claims", {}));
  }
  get(level) {
    return this.store.get("claims", {})[level];
  }
  /** Claims that a closed tab left unfinished. */
  unfinished() {
    return this.all().filter(({ step, refused }) => step !== "done" && refused === undefined);
  }
  forget(level) {
    const { [level]: _, ...rest } = this.store.get("claims", {});
    this.store.set("claims", rest);
  }
  #save(claim, change) {
    Object.assign(claim, change);
    this.store.set("claims", { ...this.store.get("claims", {}), [claim.level]: claim });
    this.onChange(claim);
  }

  /** Save a new claim. Nothing has been sent yet when this returns. */
  begin({ player, level, name, inputs, ticks, previous, salt }) {
    const claim = {
      player, level, name, ticks, previous, inputs: toHex(inputs), salt: toHex(salt), step: "account", startedAt: Date.now(),
    };
    this.#save(claim, {});
    return claim;
  }

  /**
   * Carry a claim on to its end with tools = { chain, account, commitmentFor }. Safe to call again at any time; calls
   * never overlap.
   */
  advance(claim, tools) {
    const key = claim.level + claim.salt;
    if (!this.#running.has(key)) {
      this.#running.set(key, this.#advance(claim, tools).finally(() => this.#running.delete(key)));
    }
    return this.#running.get(key);
  }

  async #advance(claim, { chain, account, commitmentFor }) {
    const run = { player: claim.player, level: claim.level };
    const inputs = fromHex(claim.inputs);
    const salt = fromHex(claim.salt);
    let seals = 0;
    this.#save(claim, { trouble: undefined });
    try {
      await chain.fund(claim.player);
      for (;;) {
        const code = await refusalOf(chain, "reveal", { ...run, inputs, salt });
        if (code === undefined) {
          this.#save(claim, { step: "open" });
          const sent = await chain.send("reveal", { ...run, inputs, salt }, account, (hash) => this.#save(claim, { revealTx: hash }));
          return this.#save(claim, { step: "done", revealTx: sent.txHash, record: plain(sent.value) });
        }
        if (code === REVEAL_TOO_SOON) {
          this.#save(claim, { step: "wait" });
          await sleep(1000);
          continue;
        }
        // A reveal whose answer was lost: the record itself says that it worked.
        const record = await chain.hub.view("record", { level: claim.level });
        if (record.holder === claim.player && toHex(record.inputs) === claim.inputs) {
          return this.#save(claim, { step: "done", record: plain(record) });
        }
        if (code !== NO_COMMITMENT && code !== COMMITMENT_MISMATCH) throw Object.assign(new Error("refused"), { code });
        // Do not seal a run that can no longer win.
        if (record.ticks <= claim.ticks) throw Object.assign(new Error("not faster"), { code: 13, record });
        if (seals++ > 1) throw new Error("the sealed run was replaced, perhaps by another tab");
        this.#save(claim, { step: "seal" });
        const commitment = commitmentFor({ ...run, salt, inputs });
        const sent = await chain.send("commit", { ...run, commitment }, account, (hash) => this.#save(claim, { commitTx: hash }));
        this.#save(claim, { step: "wait", commitTx: sent.txHash, commitLedger: sent.ledger });
        await chain.untilLedger(sent.ledger + 1);
      }
    } catch (error) {
      if (FINAL.has(error.code)) this.#save(claim, { refused: error.code });
      else this.#save(claim, { trouble: { message: error.message, offline: Boolean(error.offline) } });
    }
    return undefined;
  }
}

/** Ask with a free simulation. Undefined means the hub would accept the call. */
async function refusalOf(chain, method, args) {
  try {
    await chain.hub.simulate(method, args);
    return undefined;
  } catch (error) {
    if (error.code === undefined) throw error;
    return error.code;
  }
}

const plain = ({ holder, ticks }) => ({ holder, ticks });
