// Taking a record: seal a run (commit), wait a ledger, open it (reveal).
//
// A claim is saved before anything is sent, with the hash of each transaction
// before it leaves. Every step first asks the chain where things stand. So it can
// be continued from any point: after a closed tab, a lost answer or a dead
// server, without sending anything twice.
import { fromHex, toHex } from "./store.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const NO_COMMITMENT = 10;
const REVEAL_TOO_SOON = 11;
const COMMITMENT_MISMATCH = 12;
const NOT_FASTER = 13;
/** Refusals that no repetition can change; see the hub's error list. */
const FINAL = new Set([4, 5, 6, 7, 8, 9, NOT_FASTER]);
const MOST_SEALS = 2;

/** Steps in order, for the interface. */
export const STEPS = ["account", "seal", "wait", "open", "done"];

/**
 * store: where claims are kept, one per level. onChange(claim) runs after every
 * step. A claim ends with step "done", or with `refused` (a hub error code), or
 * stops with `trouble` ({ message, offline }), after which `carryOn` may be called
 * again. `elsewhere` is true while another tab, or an earlier claim, does the work.
 */
export class Claims {
  #running = new Map();
  constructor({ store, onChange = () => {}, locks = globalThis.navigator?.locks }) {
    this.store = store;
    this.onChange = onChange;
    this.locks = locks;
  }

  get(level) {
    return this.store.get("claims", {})[level];
  }
  /** Claims that a closed tab left unfinished. */
  unfinished() {
    return Object.values(this.store.get("claims", {})).filter((claim) => !isOver(claim));
  }
  #save(claim, change) {
    Object.assign(claim, change);
    this.store.set("claims", { ...this.store.get("claims", {}), [claim.level]: claim });
    this.onChange(claim);
  }

  /**
   * Claim a run, from sealing to the end. If another tab is claiming the same
   * level, this one waits for it, and goes on only if its own run is faster.
   * tools: { chain, account, commitmentFor }. Resolves with the claim.
   */
  start({ player, level, name, inputs, ticks, previous, salt }, tools) {
    const claim = {
      player, level, name, ticks, previous, inputs: toHex(inputs), salt: toHex(salt), step: "account", startedAt: Date.now(),
    };
    return this.#alone(level, claim, async () => {
      const other = this.get(level);
      if (claim.elsewhere && other && other.ticks <= claim.ticks && (other.step === "done" || !isOver(other))) {
        return this.#finish(other, tools);
      }
      this.#save(claim, { elsewhere: undefined });
      return this.#finish(claim, tools);
    });
  }

  /** Continue a saved claim. Calling it again while it runs does nothing new. */
  carryOn(level, tools) {
    if (!this.#running.has(level)) {
      const work = this.#alone(level, this.get(level), () => this.#finish(this.get(level), tools));
      this.#running.set(level, work.finally(() => this.#running.delete(level)));
    }
    return this.#running.get(level);
  }

  /** Another tab saved something: show it here too. */
  changedElsewhere(level) {
    const claim = this.get(level);
    if (claim) this.onChange(isOver(claim) ? claim : { ...claim, elsewhere: true });
  }

  /** One tab at a time per level. The browser frees the lock when a tab goes away. */
  async #alone(level, claim, work) {
    if (!this.locks) return work();
    const name = `run-it-back:claim:${level}`;
    const done = await this.locks.request(name, { ifAvailable: true }, async (lock) => lock && { claim: await work() });
    if (done) return done.claim;
    claim.elsewhere = true;
    this.onChange(claim);
    return this.locks.request(name, work);
  }

  async #finish(claim, tools) {
    if (isOver(claim)) {
      this.onChange(claim);
      return claim;
    }
    this.#save(claim, { trouble: undefined, elsewhere: undefined });
    try {
      await this.#advance(claim, tools);
    } catch (error) {
      if (FINAL.has(error.code)) this.#save(claim, { refused: error.code });
      else this.#save(claim, { trouble: { message: error.message, offline: Boolean(error.offline) } });
    }
    return claim;
  }

  async #advance(claim, { chain, account, commitmentFor }) {
    const run = { player: claim.player, level: claim.level };
    const inputs = fromHex(claim.inputs);
    const salt = fromHex(claim.salt);
    const done = (change = {}) => this.#save(claim, { step: "done", ...change });

    if (await this.#sentBefore(claim, chain)) return done();
    await chain.fund(claim.player);
    for (let seals = 0; ; ) {
      const code = await refusalOf(chain, "reveal", { ...run, inputs, salt });
      if (code === undefined) {
        this.#save(claim, { step: "open" });
        try {
          const sent = await chain.send("reveal", { ...run, inputs, salt }, account, (hash) => this.#save(claim, sending("reveal", hash)));
          return done({ revealTx: sent.txHash });
        } catch (error) {
          if (error.txHash) this.#save(claim, { revealTx: undefined }); // it failed, so never link to it as the replay
          // Something changed between asking and sending: ask again.
          if (error.code !== NO_COMMITMENT) throw error;
          continue;
        }
      }
      if (code === REVEAL_TOO_SOON) {
        this.#save(claim, { step: "wait" });
        await sleep(1000);
        continue;
      }
      // A reveal whose answer was lost: the record itself says that it worked.
      const record = await chain.hub.view("record", { level: claim.level });
      if (record.holder === claim.player && toHex(record.inputs) === claim.inputs) return done();
      if (code !== NO_COMMITMENT && code !== COMMITMENT_MISMATCH) throw Object.assign(new Error("refused"), { code });
      // Do not seal a run that can no longer win.
      if (record.ticks <= claim.ticks) throw Object.assign(new Error("not faster"), { code: NOT_FASTER });
      if (seals++ >= MOST_SEALS) throw new Error("the sealed run was replaced, perhaps from another browser with the same account");
      this.#save(claim, { step: "seal" });
      const commitment = commitmentFor({ ...run, salt, inputs });
      const sent = await chain.send("commit", { ...run, commitment }, account, (hash) => this.#save(claim, sending("commit", hash)));
      this.#save(claim, { step: "wait", commitTx: sent.txHash });
      await chain.untilLedger(sent.ledger + 1);
    }
  }

  /**
   * If the page went away while a transaction was on its way, wait to hear what
   * became of it before doing anything else. Returns true if the reveal worked.
   */
  async #sentBefore(claim, chain) {
    if (claim.revealTx) {
      this.#save(claim, { step: "open" });
      const end = await chain.finished(claim.revealTx, claim.revealSentAt);
      if (end?.worked) return true;
      this.#save(claim, { revealTx: undefined });
    } else if (claim.commitTx && claim.step === "seal") {
      const end = await chain.finished(claim.commitTx, claim.commitSentAt);
      if (end?.worked) this.#save(claim, { step: "wait" });
      else this.#save(claim, { commitTx: undefined });
    }
    return false;
  }
}

const isOver = ({ step, refused }) => step === "done" || refused !== undefined;
const sending = (what, hash) => ({ [`${what}Tx`]: hash, [`${what}SentAt`]: Date.now() });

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
