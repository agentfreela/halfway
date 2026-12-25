import assert from "node:assert/strict";
import { test } from "node:test";

import { Refusal, connect } from "../web/chain.js";

const person = { address: "G…", secret: "S…" };
const ok = (value) => ({ isErr: () => false, unwrap: () => value });
const no = (message) => ({ isErr: () => true, unwrapErr: () => ({ message }) });

const down = () => new Error("Request failed with status code 502");
const PAUSES = [0, 0];

/**
 * Just enough of the SDK to see what is signed. `answers` are what each attempt gets, and
 * `replies` are what the server says before that, one per request.
 */
function fakeSdk(answers, replies = []) {
  const calls = [];
  const reply = async () => {
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  const method = (name) => async (args) => {
    calls.push({ name, args });
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    const sent = { result: answer, sendTransactionResponse: { hash: "abc" } };
    return { result: answer, signAndSend: async () => sent };
  };
  class Client {
    static fromWasm = async () => ({ spec: {} });
    pay = method("pay");
    accept = method("accept");
  }
  const sdk = {
    Asset: class {},
    Keypair: {
      fromSecret: () => ({}),
      random: () => ({ publicKey: () => person.address, secret: () => person.secret }),
    },
    Operation: { changeTrust: () => "trust the dollar" },
    TransactionBuilder: class {
      addOperation(operation) {
        calls.push({ name: operation });
      }
      setTimeout() {
        return { build: () => ({ sign() {} }) };
      }
    },
    contract: { Client, basicNodeSigner: () => ({}) },
    rpc: {
      Server: class {
        httpClient = { post: reply };
        getLatestLedger = async () => (await this.httpClient.post()) ?? { sequence: 1_000 };
        getAccount = reply;
        sendTransaction = async () => ({ hash: "abc", status: "PENDING" });
        pollTransaction = async () => ({ status: "SUCCESS" });
      },
    },
  };
  return { sdk, calls };
}

const network = { dollar: {}, contract: "C…" };

test("tries again when a new rate lands between signing and sending", async () => {
  const { sdk, calls } = fakeSdk([new Error("footprint"), ok("receipt")]);
  const chain = await connect(sdk, network, null, PAUSES);
  assert.deepEqual(await chain.pay(person, 1n), { result: "receipt", hash: "abc" });
  assert.equal(calls.length, 2);
});

test("does not insist when the contract says no", async () => {
  const { sdk, calls } = fakeSdk([no("The invoice is not waiting for a payment.")]);
  const chain = await connect(sdk, network, null, PAUSES);
  await assert.rejects(chain.pay(person, 1n), Refusal);
  assert.equal(calls.length, 1);
});

test("asks again when the server is down for a moment", async () => {
  const { sdk, calls } = fakeSdk([ok()], [down(), down()]);
  const chain = await connect(sdk, network, null, PAUSES);
  await chain.accept(person, 1n, 0n);
  assert.equal(calls.length, 1);
});

test("says what is wrong when the server stays down", async () => {
  const { sdk, calls } = fakeSdk([], [down(), down(), down()]);
  const chain = await connect(sdk, network, null, PAUSES);
  await assert.rejects(chain.accept(person, 1n, 0n), /502/);
  assert.equal(calls.length, 0);
});

test("opens an account even when the faucet and the network are slow", async (t) => {
  const { sdk, calls } = fakeSdk([], [new Error("Account not found"), {}]);
  const faucet = [{ status: 504 }, { status: 400 }];
  t.mock.method(globalThis, "fetch", async () => faucet.shift());
  const chain = await connect(sdk, network, null, PAUSES);
  assert.deepEqual(await chain.openAccount(), person);
  assert.deepEqual(calls, [{ name: "trust the dollar" }]);
});

test("the shop's permission outlives the due date by a month", async () => {
  const { sdk, calls } = fakeSdk([ok()]);
  const chain = await connect(sdk, network, null, PAUSES);
  const days = 40;
  await chain.accept(person, 1n, BigInt(Math.floor(Date.now() / 1000) + 10 * 86_400));
  const ledgers = calls[0].args.live_until - 1_000;
  assert.ok(Math.abs(ledgers * 4 - days * 86_400) < 10);
});
