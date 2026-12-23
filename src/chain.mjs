// Everything the site reads from and writes to Stellar testnet. This module
// pulls in the Stellar SDK, so main.mjs loads it only after the game runs.
import { ContractCaller, TESTNET, commitmentFor, newSalt } from "../vendor/hub.mjs";
import { Address, Keypair, TransactionBuilder, contract, hash, scValToNative, xdr } from "../vendor/stellar-sdk.mjs";
import { deployment, specs } from "../vendor/data.mjs";
import { AnyServer, FRIENDBOTS, OfflineError, sleep } from "./rpc.mjs";
import { store, toHex } from "./store.mjs";

const PAGE = 20; // the hub returns at most this many levels per call
const BATCH = 100; // ledger entries per request
/** The client signs for 60 seconds; a few more for a ledger to close and be reported. */
const TRANSACTION_LIFE_MS = 75_000;
const hubSpec = new contract.Spec(specs.hub);
const levelSpec = new contract.Spec(specs.level);

export { commitmentFor, newSalt, sleep };

export class Chain {
  constructor(server = new AnyServer()) {
    this.server = server;
    this.hub = new ContractCaller({
      id: deployment.hub, token: deployment.token, spec: hubSpec, network: TESTNET, server,
    });
  }
  level(address) {
    return new ContractCaller({ id: address, spec: levelSpec, network: TESTNET, server: this.server });
  }

  async latest() {
    const { sequence } = await this.server.getLatestLedger();
    return { ledger: sequence, at: Date.now() };
  }

  /** Every level of the hub: { address, bytes, info, record }. */
  async levels() {
    const total = await this.hub.view("level_count");
    const pages = Array.from({ length: Math.ceil(total / PAGE) }, (_, n) => n * PAGE);
    const infos = (await Promise.all(pages.map((start) => this.hub.view("levels", { start, limit: PAGE })))).flat();
    return this.#complete(infos);
  }
  /** One level, by its contract address. Throws UnknownLevel (6) for any other contract. */
  async levelAt(address) {
    const info = await this.hub.view("level_info", { level: address });
    return (await this.#complete([info]))[0];
  }

  /** Add the level data and the record, read straight from the ledger in few requests. */
  async #complete(infos) {
    const keys = infos.flatMap(({ address }) => [
      storageKey(address, xdr.ScVal.scvLedgerKeyContractInstance()),
      storageKey(this.hub.id, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Record"), new Address(address).toScVal()])),
    ]);
    const found = new Map();
    for (let at = 0; at < keys.length; at += BATCH) {
      const { entries } = await this.server.getLedgerEntries(...keys.slice(at, at + BATCH));
      for (const { key, val } of entries) found.set(key.toXdr("base64"), val.contractData.val);
    }
    return infos.flatMap((info, i) => {
      const instance = found.get(keys[2 * i].toXdr("base64"));
      const record = found.get(keys[2 * i + 1].toXdr("base64"));
      if (!instance || !record) return []; // archived; the hub keeps levels alive while they are open
      const bytes = levelBytes(instance);
      if (toHex(hash(bytes)) !== toHex(info.level_hash)) throw new Error(`${info.address} does not hold the level the hub recorded`);
      return [{ address: info.address, bytes, info, record: scValToNative(record) }];
    });
  }

  /** What the hub says about its engine. `level` is any level contract. */
  async engineRoom(level) {
    const [engine, pending, config, open, version, latest] = await Promise.all([
      this.hub.view("engine"), this.hub.view("pending_engine"), this.hub.view("config"),
      this.hub.view("open_levels"), level && this.level(level).view("engine_version"), this.latest(),
    ]);
    return { engine: toHex(engine), pending: pending && { hash: toHex(pending.wasm_hash), after: pending.activate_after }, config, open, version, latest };
  }

  /** Let the level's contract replay a run without sending anything. */
  async check(address, inputs) {
    return this.level(address).view("replay", { inputs });
  }
  /** The same for a level that is not published yet; any level contract can do it. */
  async checkDraft(level, inputs) {
    return this.level(deployment.levels[0].address).view("replay_with", { level, inputs });
  }

  /** How many levels, and ticks of their opening records, may be open at once. */
  async limits() {
    const { max_open_levels: levels, max_open_ticks: ticks } = await this.hub.view("config");
    return { levels, ticks };
  }
  /** The smallest prize the hub accepts for a level cleared in this many ticks, in stroops. */
  async smallestPrize(ticks) {
    return this.hub.view("min_pot", { ticks });
  }

  /**
   * Send a hub call from a test account. `onSigned(txHash)` runs before the
   * transaction leaves the browser, so its hash is never lost. It runs again if
   * the client has to sign again because the ledger changed in between.
   */
  async send(method, args, account, onSigned = () => {}) {
    const { signTransaction } = contract.basicNodeSigner(account.keypair, TESTNET.passphrase);
    return this.hub.send(method, args, {
      source: account.address,
      signTransaction: async (envelope, options) => {
        const signed = await signTransaction(envelope, options);
        onSigned(toHex(TransactionBuilder.fromXdr(signed.signedTxXdr, TESTNET.passphrase).hash()));
        return signed;
      },
    });
  }

  /**
   * What became of a transaction sent at `sentAt` (ms): { worked, ledger }, or null
   * if it can no longer get into a ledger. Waits until one of these is certain.
   */
  async finished(hash, sentAt = 0) {
    for (;;) {
      const expired = Date.now() - sentAt > TRANSACTION_LIFE_MS;
      const found = await this.server.getTransaction(hash);
      if (found.status !== "NOT_FOUND") return { worked: found.status === "SUCCESS", ledger: found.ledger };
      if (expired) return null;
      await sleep(1000);
    }
  }

  async untilLedger(target) {
    for (;;) {
      const { ledger } = await this.latest();
      if (ledger >= target) return ledger;
      await sleep(1000);
    }
  }

  /** This account's XLM in stroops, or null if it does not exist yet. */
  async balance(address) {
    try {
      return BigInt((await this.server.getAccountEntry(address)).balance);
    } catch (error) {
      if (/not found/i.test(error.message)) return null;
      throw error;
    }
  }
  /** Make sure the account exists; testnet's friendbot gives it test XLM. */
  async fund(address) {
    if ((await this.balance(address)) !== null) return;
    let failure;
    for (const friendbot of FRIENDBOTS) {
      try {
        const response = await fetch(`${friendbot}?addr=${encodeURIComponent(address)}`);
        failure = response.ok ? undefined : new Error(`Friendbot, the testnet's free account service, answered ${response.status}`);
      } catch (error) {
        failure = new OfflineError(error);
      }
      if (!failure) break;
    }
    for (let n = 0; n < 10; n++) {
      if ((await this.balance(address)) !== null) return;
      if (failure) throw failure;
      await sleep(1000);
    }
    throw new Error("The new test account did not appear in time");
  }
}

/** The throwaway account of this browser. Testnet only: its key sits in localStorage. */
export const account = {
  /** Null until something needs an account. */
  get() {
    const secret = store.get("account", null);
    return secret && fromSecret(secret);
  },
  getOrMake() {
    const made = this.get() ?? fromSecret(Keypair.random().secret());
    store.set("account", made.keypair.secret());
    store.set("address", made.address); // so the page knows it before this module has loaded
    return made;
  },
};
function fromSecret(secret) {
  const keypair = Keypair.fromSecret(secret);
  return { keypair, address: keypair.publicKey() };
}

function storageKey(address, key) {
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: new Address(address).toScAddress(), key, durability: xdr.ContractDataDurability.persistent,
  }));
}

/** The level contract stores one value, its level data, under the key Level. */
function levelBytes(instance) {
  const entry = instance.instance.storage.find(({ key }) => scValToNative(key)[0] === "Level");
  return Uint8Array.from(scValToNative(entry.val));
}
