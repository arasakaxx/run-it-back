// Testnet plumbing for the scripts: keys, uploads and contract creation.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  Address, Asset, BASE_FEE, Keypair, Networks, Operation, SorobanDataBuilder, TransactionBuilder, contract,
  hash, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import { ContractCaller, TESTNET, readSpec, submit } from "../../client/hub.mjs";
import { pathOf, readWasm } from "./paths.mjs";

export const network = {
  rpcUrl: process.env.STELLAR_RPC_URL ?? TESTNET.rpcUrl,
  passphrase: TESTNET.passphrase,
};
export const server = new rpc.Server(network.rpcUrl);
/** The contract of the native asset: pots are in testnet XLM. */
export const XLM_CONTRACT = Asset.native().contractId(Networks.TESTNET);
export const XLM = 10_000_000n;
/**
 * How much may be open at once: levels, and ticks of their opening records
 * together. An upgrade replays all of them in one transaction, and
 * contracts/hub/tests/gate_cost.rs measures that these limits make it fit.
 */
export const MAX_OPEN_LEVELS = 40;
export const MAX_OPEN_TICKS = 21_600;

export const hubSpec = readSpec(readWasm("hub"));
export const levelSpec = readSpec(readWasm("level_v1"));

export const explorer = {
  tx: (id) => `https://stellar.expert/explorer/testnet/tx/${id}`,
  contract: (id) => `https://stellar.expert/explorer/testnet/contract/${id}`,
};

export const hubCaller = (id) =>
  new ContractCaller({ id, spec: hubSpec, token: XLM_CONTRACT, network, server });
export const levelCaller = (id) => new ContractCaller({ id, spec: levelSpec, network, server });

/** A signer for scripts, in the shape wallets have. */
export function signerOf(keypair) {
  const { signTransaction } = contract.basicNodeSigner(keypair, network.passphrase);
  return { source: keypair.publicKey(), signTransaction };
}

/**
 * Friendbot-funded testnet accounts, one per role. With a file name they are
 * kept in .secrets/ (ignored by git) and reused; without one they are fresh.
 */
export async function accounts(roles, file) {
  const path = file && pathOf(`.secrets/${file}.json`);
  const saved = path && existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  const keys = roles.map((role) =>
    saved[role] ? Keypair.fromSecret(saved[role]) : Keypair.random(),
  );
  if (path) {
    mkdirSync(pathOf(".secrets"), { recursive: true });
    const all = { ...saved, ...Object.fromEntries(roles.map((role, i) => [role, keys[i].secret()])) };
    writeFileSync(path, JSON.stringify(all, null, 2));
    chmodSync(path, 0o600);
  }
  for (const [i, key] of keys.entries()) {
    if (!saved[roles[i]]) await server.fundAddress(key.publicKey());
  }
  return Object.fromEntries(roles.map((role, i) => [role, key(keys[i])]));

  function key(keypair) {
    return { address: keypair.publicKey(), signer: signerOf(keypair) };
  }
}

async function sendOperation(operation, { source, signTransaction }) {
  const account = await server.getAccount(source);
  const transaction = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: network.passphrase,
  })
    .addOperation(operation)
    .setTimeout(60)
    .build();
  return submit(server, network, await server.prepareTransaction(transaction), signTransaction);
}

/** Upload a Wasm file from artifacts/. Returns its hash and the transaction. */
export async function upload(name, signer) {
  const wasm = readWasm(name);
  const { txHash } = await sendOperation(Operation.uploadContractWasm({ wasm }), signer);
  return { wasmHash: hash(wasm), txHash };
}

/** Create a hub that starts on the given engine. */
export async function createHub({ admin, engineHash, hubHash, timelock }) {
  const operation = Operation.createCustomContract({
    address: new Address(admin.address),
    wasmHash: hubHash,
    salt: crypto.getRandomValues(new Uint8Array(32)),
    constructorArgs: hubSpec.funcArgsToScVals("__constructor", {
      admin: admin.address,
      token: XLM_CONTRACT,
      engine_wasm_hash: engineHash,
      timelock_ledgers: timelock,
      max_open_levels: MAX_OPEN_LEVELS,
      max_open_ticks: MAX_OPEN_TICKS,
    }),
  });
  const { txHash, response } = await sendOperation(operation, admin.signer);
  return { id: Address.fromScVal(response.returnValue).toString(), txHash };
}

/** Wait until the network has closed ledger `target`. */
export async function untilLedger(target) {
  for (;;) {
    const { sequence } = await server.getLatestLedger();
    if (sequence >= target) return sequence;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

/**
 * What the network says a transaction used, from its diagnostic events.
 * `cpu_insn` is the number of CPU instructions that were really charged.
 */
export function metricsOf(response) {
  const metrics = {};
  for (const { event } of response.diagnosticEventsXdr ?? []) {
    const { topics, data } = event.body.v0;
    const [name, metric] = topics.map((topic) => scValToNative(topic));
    if (name === "core_metrics") metrics[metric] = Number(scValToNative(data));
  }
  return metrics;
}

/** A contract's balance of the native asset, in stroops. */
export async function balanceOf(contractId) {
  const { balanceEntry } = await server.getSACBalance(contractId, Asset.native(), network.passphrase);
  return BigInt(balanceEntry?.amount ?? 0);
}

/**
 * Send a hub call that is known to fail, so that the refusal is on record.
 *
 * Normally a refused call never leaves the client: the simulation fails and
 * there is nothing to send. The simulation is also what lists the ledger
 * entries a transaction touches, so here they are put together by hand:
 * everything `verify_record` reads for the given levels, plus `reads` and
 * `writes`. Resolves with the transaction and the hub's own error code.
 */
export async function sendRefused(hub, method, args, signer, { levels, reads = [], writes = [] }) {
  const written = new Set(writes.map((key) => key.toXdr("hex")));
  const footprint = new Map(reads.map((key) => [key.toXdr("hex"), key]));
  for (const level of levels) {
    const { transactionData } = await hub.simulate("verify_record", { level });
    for (const key of transactionData.getReadOnly()) footprint.set(key.toXdr("hex"), key);
  }
  const readOnly = [...footprint].filter(([hex]) => !written.has(hex)).map(([, key]) => key);

  const call = hub.operation(method, args).body.invokeHostFunctionOp.hostFunction;
  const auth = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call.value),
      subInvocations: [],
    }),
  });
  const account = await server.getAccount(signer.source);
  const transaction = new TransactionBuilder(account, {
    fee: String(XLM), // covers the resource fee below; the unused part is not charged
    networkPassphrase: network.passphrase,
  })
    .addOperation(Operation.invokeHostFunction({ func: call, auth: [auth] }))
    .setTimeout(60)
    .setSorobanData(
      new SorobanDataBuilder()
        .setFootprint(readOnly, writes)
        .setResources(200_000_000, 10_000, 10_000)
        .setResourceFee(String(XLM / 2n))
        .build(),
    )
    .build();

  try {
    await submit(server, network, transaction, signer.signTransaction);
  } catch (error) {
    if (!error.response) throw error;
    return { txHash: error.txHash, code: contractErrorIn(error.response) };
  }
  throw new Error(`${method} was expected to fail but succeeded`);
}

/**
 * The outermost contract error among a failed transaction's diagnostic events.
 * Any other kind of error means the transaction failed for the wrong reason,
 * such as an entry missing from the hand-made footprint.
 */
function contractErrorIn(response) {
  let code;
  for (const { event } of response.diagnosticEventsXdr ?? []) {
    for (const topic of event.body.v0.topics) {
      if (topic.type !== "scvError") continue;
      if (topic.error.type !== "sceContract") throw new Error(`failed with ${topic.error.type}`);
      code = topic.error.contractCode;
    }
  }
  return code;
}

/** Ledger keys for `sendRefused`. */
export const ledgerKey = {
  code: (wasmHash) =>
    xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: wasmHash })),
  instance: (contractId) =>
    ledgerKey.data(contractId, xdr.ScVal.scvLedgerKeyContractInstance(), "persistent"),
  data: (contractId, key, durability) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(contractId).toScAddress(),
        key,
        durability: xdr.ContractDataDurability[durability],
      }),
    ),
};
