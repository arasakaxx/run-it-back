// The Stellar testnet RPC servers the site may use, behind one object that
// moves on to the next server when one does not answer.
import { rpc } from "../vendor/stellar-sdk.mjs";

/** Public, keyless and open to browsers from any site (checked 2026-12-23). */
export const ENDPOINTS = Object.freeze([
  "https://soroban-testnet.stellar.org",
  "https://soroban-rpc.testnet.stellar.gateway.fm",
  "https://rpc.ankr.com/stellar_testnet_soroban", // the slowest of the three
]);
/** Both give a new testnet account its test XLM. */
export const FRIENDBOTS = Object.freeze(["https://friendbot.stellar.org/", "https://horizon-testnet.stellar.org/friendbot"]);
const TIMEOUT_MS = 12_000;
const POLL_MS = 1000;

/** No server could be reached. `offline` lets the interface say so plainly. */
export class OfflineError extends Error {
  constructor(cause) {
    super("Stellar testnet did not answer", { cause });
    this.name = "OfflineError";
    this.offline = true;
  }
}

/** Has the parts of rpc.Server that client/hub.mjs and this site use. */
export class AnyServer {
  #servers;
  #current = 0;
  constructor(endpoints = ENDPOINTS, connect = connectTo) {
    this.#servers = endpoints.map((url) => ({ url, server: connect(url) }));
  }
  get url() {
    return this.#servers[this.#current].url;
  }

  async #ask(method, ...args) {
    let failure;
    for (let n = 0; n < this.#servers.length; n++) {
      const at = this.#current;
      try {
        return await this.#servers[at].server[method](...args);
      } catch (error) {
        if (!isServerTrouble(error)) throw error;
        failure = error;
        // Another call may have moved on already; do not skip a server for it.
        if (this.#current === at) this.#current = (at + 1) % this.#servers.length;
      }
    }
    throw new OfflineError(failure);
  }

  getAccount(address) { return this.#ask("getAccount", address); }
  getAccountEntry(address) { return this.#ask("getAccountEntry", address); }
  getLatestLedger() { return this.#ask("getLatestLedger"); }
  getLedgerEntries(...keys) { return this.#ask("getLedgerEntries", ...keys); }
  getTransaction(hash) { return this.#ask("getTransaction", hash); }
  simulateTransaction(transaction) { return this.#ask("simulateTransaction", transaction); }

  /** Sending the same signed transaction twice is safe: it can only be applied once. */
  sendTransaction(transaction) { return this.#ask("sendTransaction", transaction); }

  async pollTransaction(hash, { attempts }) {
    for (let n = 1; ; n++) {
      const found = await this.getTransaction(hash);
      if (found.status !== "NOT_FOUND" || n >= attempts) return found;
      await sleep(POLL_MS);
    }
  }
}

function connectTo(url) {
  const server = new rpc.Server(url, { timeout: TIMEOUT_MS });
  // The SDK's own two headers are not on every server's CORS list, and a browser
  // would then refuse to send the request at all.
  for (const name of Object.keys(server.httpClient.defaults.headers ?? {})) {
    if (/^x-client/i.test(name)) delete server.httpClient.defaults.headers[name];
  }
  return server;
}

/** True when asking another server could help, false when the answer was a real one. */
function isServerTrouble(error) {
  if (!(error instanceof Error)) return true; // a JSON-RPC error object, such as a rate limit
  return /fetch|network|load failed|timeout|status code/i.test(error.message);
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
