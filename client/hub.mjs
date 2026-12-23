// Talks to the hub contract. Shared by the scripts and the browser game.
// Works in browsers and Node; the only dependency is @stellar/stellar-sdk.
import {
  Account, Address, BASE_FEE, Contract, TransactionBuilder, contract, hash, rpc, scValToNative,
} from "@stellar/stellar-sdk";

export const TESTNET = Object.freeze({
  rpcUrl: "https://soroban-testnet.stellar.org",
  passphrase: "Test SDF Network ; September 2015",
});

/** The hub's error codes, as in contracts/hub/src/error.rs. */
export const HUB_ERRORS = Object.freeze({
  1: "PotTooSmall", 2: "BadDuration", 3: "TooManyOpenLevels", 4: "ReplayFailed",
  5: "NotCleared", 6: "UnknownLevel", 7: "CommitsClosed", 8: "CreatorCannotCompete",
  9: "DeadlinePassed", 10: "NoCommitment", 11: "RevealTooSoon", 12: "CommitmentMismatch",
  13: "NotFaster", 14: "StillOpen", 15: "AlreadySettled", 16: "NoPendingEngine",
  17: "TimelockActive", 18: "EngineBreaksRecord", 19: "TooManyOpenTicks",
});

const TIMEOUT_SECONDS = 60;
/** The all-zero account: a source for calls that are only simulated. */
const NOBODY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const COMMIT_DOMAIN = new TextEncoder().encode("run-it-back/run1");

/** A call the network refused. `code` is a HUB_ERRORS key when the hub itself refused. */
export class CallError extends Error {
  constructor(message, { code, txHash } = {}) {
    super(message);
    this.name = "CallError";
    this.code = code;
    this.txHash = txHash;
  }
}

/** 32 random bytes. Keep them with the inputs until the run is revealed. */
export function newSalt() {
  return crypto.getRandomValues(new Uint8Array(32));
}

/** The value for `commit`: sha256(domain | player | level | salt | inputs). */
export function commitmentFor({ player, level, salt, inputs }) {
  if (salt.length !== 32) throw new RangeError("a salt is 32 bytes");
  const address = (text) => new Address(text).toScVal().toXdr();
  const parts = [COMMIT_DOMAIN, address(player), address(level), salt, inputs];
  return hash(Uint8Array.from(parts.flatMap((part) => Array.from(part))));
}

/** The interface of a contract, read from its Wasm file. */
export function readSpec(wasm) {
  return contract.Spec.fromWasm(wasm);
}

/**
 * Calls one contract. `spec` (see `readSpec`) turns plain values into contract
 * values and back. `token` is the address of the pots' token; give it when the
 * caller will create levels.
 */
export class ContractCaller {
  constructor({ id, spec, token, network = TESTNET, server = new rpc.Server(network.rpcUrl) }) {
    this.id = id;
    this.token = token;
    this.spec = spec;
    this.network = network;
    this.server = server;
  }

  operation(method, args = {}) {
    return new Contract(this.id).call(method, ...this.spec.funcArgsToScVals(method, args));
  }

  /** Run a call without sending it. Costs nothing and needs no account. */
  async view(method, args = {}) {
    const simulation = await this.simulate(method, args);
    return this.#decode(method, simulation.result.retval);
  }

  /** Like `view`, but returns the RPC server's whole answer, resources included. */
  async simulate(method, args = {}) {
    return (await this.#simulate(method, args, NOBODY, "0")).simulation;
  }

  /**
   * Simulate, sign and send a call from `source` (an address), then wait for it.
   * `signTransaction(xdr)` returns signed XDR, as wallets do.
   */
  async send(method, args, { source, signTransaction }) {
    const account = await this.server.getAccount(source);
    const { transaction, simulation } = await this.#simulate(
      method, args, source, account.sequenceNumber(),
    );
    this.assertPlainAuth(method, args, simulation.result.auth);
    const ready = rpc.assembleTransaction(transaction, simulation).build();
    const sent = await submit(this.server, this.network, ready, signTransaction);
    return { ...sent, value: this.#decode(method, sent.response.returnValue) };
  }

  /**
   * Throws if signing would allow more than the call itself plus, for
   * `create_level`, moving the pot to the hub. The engine is upgradable code
   * that runs inside these calls; this keeps a hostile one from hiding an extra
   * token transfer in what the player signs.
   */
  assertPlainAuth(method, args, auth = []) {
    for (const { rootInvocation } of auth) {
      const root = describe(rootInvocation);
      const plainSub = (sub) =>
        method === "create_level" && sub.contract === this.token &&
        sub.method === "transfer" && sub.subs.length === 0 && sub.args[0] === args.creator && sub.args[1] === this.id && sub.args[2] === BigInt(args.pot);
      if (root.contract !== this.id || root.method !== method ||
          root.subs.length > 1 || !root.subs.map(describe).every(plainSub)) {
        throw new CallError(`Refusing to sign: ${method} asks for more than it should`);
      }
    }
  }

  async #simulate(method, args, source, sequence) {
    const transaction = new TransactionBuilder(new Account(source, sequence), {
      fee: BASE_FEE,
      networkPassphrase: this.network.passphrase,
    })
      .addOperation(this.operation(method, args))
      .setTimeout(TIMEOUT_SECONDS)
      .build();
    const simulation = await this.server.simulateTransaction(transaction);
    if (rpc.Api.isSimulationError(simulation)) throw refusal(method, simulation.error);
    return { transaction, simulation };
  }

  #decode(method, value) {
    const native = this.spec.funcResToNative(method, value);
    return native instanceof contract.Ok ? native.unwrap() : native;
  }
}

/** Sign and send a finished transaction, and wait until it is in a ledger. */
export async function submit(server, network, transaction, signTransaction) {
  const { signedTxXdr } = await signTransaction(transaction.toXdr(), {
    networkPassphrase: network.passphrase,
  });
  const signed = TransactionBuilder.fromXdr(signedTxXdr, network.passphrase);
  const sent = await server.sendTransaction(signed);
  if (sent.status !== "PENDING") {
    throw new CallError(`The network did not accept the transaction: ${sent.status}`, {
      txHash: sent.hash,
    });
  }
  const response = await server.pollTransaction(sent.hash, { attempts: TIMEOUT_SECONDS });
  if (response.status !== "SUCCESS") {
    throw Object.assign(refusal("The transaction", `failed on-chain (${response.status})`, sent.hash), {
      response,
    });
  }
  return { txHash: sent.hash, ledger: response.ledger, response };
}

/** Turn a host error into a CallError that names the hub's own error, if any. */
function refusal(what, details, txHash) {
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(details)?.[1]) || undefined;
  const reason = HUB_ERRORS[code] ?? details.split("\n")[0];
  return new CallError(`${what}: ${reason}`, { code, txHash });
}

/** An authorized call as plain values. Creating a contract has no method name. */
function describe({ function: fn, subInvocations }) {
  const call = fn.contractFn;
  return {
    contract: call && Address.fromScAddress(call.contractAddress).toString(),
    method: call && String(call.functionName),
    args: call ? call.args.map((arg) => scValToNative(arg)) : [],
    subs: subInvocations,
  };
}
