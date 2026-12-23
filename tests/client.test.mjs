// The hub client, without a network. `npm test`
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Account, Address, Keypair, Operation, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { ContractCaller, HUB_ERRORS, commitmentFor, failureOf, newSalt, readSpec } from "../client/hub.mjs";
import { sendOperation, signerOf } from "../scripts/lib/testnet.mjs";

const file = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const PLAYER = "GCSJL3V3RPIZDCTSK5SYAEHT7MBDZQ4HZV2NPFS4SIDFJMBEMGPPT6OU";
const LEVEL = "CCTE5AEAX4COPR7XY3G47AYQTIPUWX5WJKPTDHZJJUMV5VILAD3GSKK7";
const HUB = "CCBYN3ASO3I6UXOV2NYELAKKYKEKLA3ZYMPCCXZUP6MTA67YEM2SGR6U";
const TOKEN = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

test("the commitment is the one the contract computes", () => {
  const salt = Uint8Array.from({ length: 32 }, (_, i) => i);
  const commitment = commitmentFor({ player: PLAYER, level: LEVEL, salt, inputs: [2, 6, 250] });
  // The same value is asserted in contracts/hub/src/lib.rs.
  assert.equal(Buffer.from(commitment).toString("hex"), "e17ecac16dfabf60e42096fb52ba2d6e3f5c6ab63d925ed11055b848c523a965");
  assert.equal(newSalt().length, 32);
  assert.throws(() => commitmentFor({ player: PLAYER, level: LEVEL, salt: [1], inputs: [2] }));
});

test("error names match the contract source", () => {
  const source = file("contracts/hub/src/error.rs").toString();
  const inRust = [...source.matchAll(/^ {4}(\w+) = (\d+),$/gm)].map(([, name, code]) => [code, name]);
  assert.deepEqual(Object.fromEntries(inRust), HUB_ERRORS);
});

test("nothing but the hub call and the pot transfer can be signed", () => {
  const hub = new ContractCaller({ id: HUB, token: TOKEN, spec: readSpec(file("artifacts/hub.wasm")) });
  const invocation = (contract, method, args, subInvocations = []) =>
    new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address(contract).toScAddress(), functionName: method, args,
        }),
      ),
      subInvocations,
    });
  const address = (text) => new Address(text).toScVal();
  const transfer = (token, to, amount) =>
    invocation(token, "transfer", [address(PLAYER), address(to), nativeToScVal(amount, { type: "i128" })]);
  const check = (method, args, root) => () => hub.assertPlainAuth(method, args, [{ rootInvocation: root }]);

  const create = { creator: PLAYER, pot: 100n };
  const allowed = transfer(TOKEN, HUB, 100n);
  assert.doesNotThrow(check("reveal", {}, invocation(HUB, "reveal", [])));
  assert.doesNotThrow(check("create_level", create, invocation(HUB, "create_level", [], [allowed])));

  for (const [method, args, root] of [
    ["reveal", {}, invocation(HUB, "commit", [])],
    ["reveal", {}, invocation(TOKEN, "reveal", [])],
    ["reveal", {}, invocation(HUB, "reveal", [], [allowed])],
    ["create_level", create, invocation(HUB, "create_level", [], [transfer(TOKEN, HUB, 101n)])],
    ["create_level", create, invocation(HUB, "create_level", [], [transfer(TOKEN, LEVEL, 100n)])],
    ["create_level", create, invocation(HUB, "create_level", [], [transfer(LEVEL, HUB, 100n)])],
    ["create_level", create, invocation(HUB, "create_level", [], [allowed, allowed])],
  ]) {
    assert.throws(check(method, args, root), /Refusing to sign/);
  }
});

test("only a refusal by a contract is final; any other failure is worth another try", () => {
  const response = (...errors) => ({
    diagnosticEventsXdr: errors.map((error) => ({
      event: { body: { v0: { topics: [{ type: "scvSymbol" }, { type: "scvError", error }] } } },
    })),
  });
  const refused = { type: "sceContract", contractCode: 13 };
  assert.deepEqual(failureOf(response({ type: "sceContract", contractCode: 5 }, refused)), { code: 13, stale: false });
  assert.deepEqual(failureOf(response({ type: "sceStorage" }, refused)), { code: undefined, stale: true });
  assert.deepEqual(failureOf(response()), { code: undefined, stale: true });
});

/** An RPC server that turns down the first `refusals` transactions, giving `why`. */
function busyServer(refusals, why) {
  const sent = [];
  return {
    sent,
    getAccount: async (address) => new Account(address, String(100 + sent.length)),
    prepareTransaction: async (transaction) => transaction,
    sendTransaction: async (transaction) => {
      sent.push(transaction.sequence);
      return sent.length > refusals
        ? { status: "PENDING", hash: `tx${sent.length}` }
        : { status: "ERROR", hash: `tx${sent.length}`, errorResult: { result: { type: why } } };
    },
    pollTransaction: async () => ({ status: "SUCCESS", ledger: 7 }),
  };
}

test("an upload that comes too late for its sequence number is prepared again and resent", async () => {
  const signer = signerOf(Keypair.random());
  const send = (rpcServer) => sendOperation(Operation.bumpSequence({ bumpTo: "0" }), signer, { rpcServer, delay: 1 });

  const late = busyServer(2, "txBadSeq");
  const { txHash, attempts } = await send(late);
  assert.deepEqual([txHash, attempts], ["tx3", 3]);
  assert.deepEqual(late.sent, ["101", "102", "103"], "the account is read again each time");

  const stuck = busyServer(Infinity, "txBadSeq");
  await assert.rejects(send(stuck), /did not accept the transaction: txBadSeq/);
  assert.equal(stuck.sent.length, 5, "it gives up after five tries");

  const poor = busyServer(Infinity, "txInsufficientBalance");
  await assert.rejects(send(poor), /txInsufficientBalance/);
  assert.equal(poor.sent.length, 1, "any other refusal is final");
});
