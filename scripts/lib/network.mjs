// Getting to testnet and back in spite of the internet: three public RPC
// servers that need no key, friendbot, and Horizon, all with retries.
import { rpc } from "@stellar/stellar-sdk";
import { TESTNET } from "../../client/hub.mjs";

/** Set STELLAR_RPC_URL to use your own server, or several, separated by commas. */
export const RPC_URLS = process.env.STELLAR_RPC_URL?.split(",") ?? [
  TESTNET.rpcUrl,
  "https://soroban-rpc.testnet.stellar.gateway.fm",
  "https://rpc.ankr.com/stellar_testnet_soroban",
];
const FRIENDBOTS = ["https://friendbot.stellar.org/", "https://horizon-testnet.stellar.org/friendbot"];
const HORIZON = "https://horizon-testnet.stellar.org";
const REQUEST_TIMEOUT = 15_000;
const ROUNDS = 4;

/** Every way to reach a service failed. The message is for the person running the script. */
export class Unreachable extends Error {
  constructor(what, cause) {
    super(`${what} could not be reached (${reason(cause)}). Check the network connection and try again.`);
    this.name = "Unreachable";
  }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function reason(error) {
  return error?.response?.status
    ? `HTTP ${error.response.status}`
    : (error?.cause?.code ?? error?.message ?? String(error));
}

/** Try each option in turn, going around a few times with growing pauses. */
async function persist(what, options, attempt) {
  let last;
  for (let round = 0; round < ROUNDS; round++) {
    if (round > 0) await sleep(1_000 * 2 ** (round - 1));
    for (const option of options) {
      try {
        return await attempt(option);
      } catch (error) {
        if (error.final) throw error;
        last = error;
      }
    }
  }
  throw new Unreachable(what, last);
}

/** Did the request fail to get an answer, as opposed to getting one we dislike? */
function isOutage(error) {
  return !(error instanceof Error) // a JSON-RPC error object: the server gave up
    || Boolean(error.isAxiosError)
    || ["TypeError", "TimeoutError", "AbortError", "SyntaxError"].includes(error.name);
}

/** An rpc.Server that moves on to the next address when one does not answer. */
function serverWithFallback(urls) {
  let order = urls.map((url) => new rpc.Server(url, { timeout: REQUEST_TIMEOUT }));
  return new Proxy(order[0], {
    get(target, name) {
      if (typeof target[name] !== "function") return target[name];
      return (...args) =>
        persist("Stellar testnet", [...order], async (server) => {
          try {
            const answer = await server[name](...args);
            // Stay with the server that works.
            if (order[0] !== server) order = [server, ...order.filter((other) => other !== server)];
            return answer;
          } catch (error) {
            if (!isOutage(error)) error.final = true;
            throw error;
          }
        });
    },
  });
}
export const server = serverWithFallback(RPC_URLS);

/** Create a testnet account with 10,000 test XLM. */
export async function fund(address) {
  await persist("Friendbot, which gives out test XLM,", FRIENDBOTS, async (url) => {
    const response = await fetch(`${url}?addr=${address}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT) });
    const text = await response.text();
    // A retry can find that the first try did work.
    if (!response.ok && !/already (funded|exist)/i.test(text)) throw new Error(`HTTP ${response.status}`);
  });
  await persist("The new account", [server], (rpcServer) =>
    rpcServer.getAccount(address).catch((error) => {
      throw new Error(error.message); // not there yet: worth another try
    }));
}

/** GET from Horizon, which keeps transactions after the RPC servers drop them. */
export function horizon(path) {
  return persist("Horizon", [HORIZON], async (base) => {
    const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  });
}
