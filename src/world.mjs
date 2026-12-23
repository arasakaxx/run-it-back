// What the site knows about the levels: first from the snapshot that ships with
// it, then from the chain. The interface reads this and never waits for it.
import { snapshot } from "../vendor/data.mjs";
import { openLevel } from "./run.mjs";
import { fromHex, store, toHex } from "./store.mjs";
import { timeOfLedger } from "./text.mjs";

export class World {
  /** onChange() runs whenever levels, the clock or the connection changed. */
  constructor(onChange) {
    this.onChange = onChange;
    this.levels = new Map();
    this.chain = null; // set once the network code has loaded
    this.live = false; // true once the chain has answered
    this.trouble = null; // the last error, while the chain does not answer
    this.latest = { ledger: snapshot.ledger, at: Date.parse(snapshot.takenAt) };
    for (const { data, info, record } of snapshot.levels) {
      this.#put({
        address: info.address, bytes: fromHex(data), info: { ...info, pot: BigInt(info.pot) },
        record: { ...record, inputs: fromHex(record.inputs), state_hash: BigInt(record.state_hash) },
      });
    }
  }
  #put(level) {
    const known = this.levels.get(level.address);
    this.levels.set(level.address, { ...level, ...(known ? { name: known.name, art: known.art } : named(level.bytes)) });
  }

  get snapshotDate() {
    return new Date(snapshot.takenAt);
  }
  list() {
    return [...this.levels.values()].sort((a, b) => a.info.id - b.info.id);
  }
  /** The level to open with: the first open one the visitor has not cleared. */
  first() {
    const open = this.list().filter((level) => !this.phaseOf(level).ended);
    return open.find(({ address }) => !mine.best(address)) ?? open[0] ?? this.list()[0];
  }
  /** The level after this one in the hub's order; after the last one, one that is not cleared yet, if any. */
  after(address) {
    const list = this.list();
    const at = list.findIndex((level) => level.address === address);
    return list[at + 1] ?? list.find((level) => level.address !== address && !mine.best(level.address)) ?? null;
  }
  /** How much of the hub's room the open levels take, to compare with its limits. */
  get inUse() {
    const open = this.list().filter(({ info }) => !info.settled);
    return {
      levels: open.length,
      ticks: open.reduce((sum, { info }) => sum + info.opening_ticks, 0),
      finished: open.filter((level) => this.phaseOf(level).ended).length,
      nextEnd: open.length ? new Date(Math.min(...open.map((level) => this.phaseOf(level).deadline))) : null,
    };
  }

  /** Read everything from the chain. Returns whether it answered. */
  async refresh() {
    try {
      this.chain ??= await connect();
      const [latest, levels] = await Promise.all([this.chain.latest(), this.chain.levels()]);
      this.latest = latest;
      levels.forEach((level) => this.#put(level));
      this.live = true;
      this.trouble = null;
    } catch (error) {
      this.trouble = error;
    }
    this.onChange();
    return this.trouble === null;
  }
  /** Read one level again. Throws if the chain does not answer. */
  async refreshLevel(address) {
    this.chain ??= await connect();
    const [latest, level] = await Promise.all([this.chain.latest(), this.chain.levelAt(address)]);
    this.latest = latest;
    this.live = true;
    this.trouble = null;
    if (level) this.#put(level);
    this.onChange();
    return this.levels.get(address);
  }

  /** A claim was accepted: show its record at once, before the chain is read again. */
  taken({ level: address, player, ticks, inputs }) {
    const level = this.levels.get(address);
    if (!level || level.record.ticks <= ticks) return; // the chain already said the same, or something newer
    this.levels.set(address, { ...level, record: { holder: player, ticks, inputs: fromHex(inputs) } });
    this.onChange();
  }

  /** Where a bounty stands right now, with its dates. */
  phaseOf({ info }) {
    const now = { ledger: this.latest.ledger + (Date.now() - this.latest.at) / 5000, at: Date.now() };
    return {
      ended: now.ledger > info.deadline,
      claimsClosed: now.ledger > info.commit_deadline,
      settled: info.settled,
      deadline: timeOfLedger(info.deadline, this.latest),
      commitDeadline: timeOfLedger(info.commit_deadline, this.latest),
    };
  }
}

async function connect() {
  const { Chain } = await import("./chain.mjs");
  return new Chain();
}

function named(bytes) {
  const art = openLevel(bytes);
  return { name: art.name.trim() || "Untitled", art };
}

/** The visitor's own history: which levels they tried, and their best clears. */
export const mine = {
  played: (address) => store.get("played", []).includes(address),
  play(address) {
    if (!this.played(address)) store.set("played", [...store.get("played", []), address]);
  },
  best(address) {
    const best = store.get("best", {})[address];
    return best && { ticks: best.ticks, inputs: fromHex(best.inputs) };
  },
  /** Keep a clear if it is the fastest so far. */
  cleared(address, { ticks, inputs }) {
    const all = store.get("best", {});
    if (all[address] && all[address].ticks <= ticks) return;
    store.set("best", { ...all, [address]: { ticks, inputs: toHex(inputs) } });
  },
};
