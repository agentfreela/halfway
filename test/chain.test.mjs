import assert from "node:assert/strict";
import { test } from "node:test";

import { Refusal, connect } from "../web/chain.js";

const person = { address: "G…", secret: "S…" };
const ok = (value) => ({ isErr: () => false, unwrap: () => value });
const no = (message) => ({ isErr: () => true, unwrapErr: () => ({ message }) });

/** Just enough of the SDK to see what is signed. `answers` are what each attempt gets. */
function fakeSdk(answers) {
  const calls = [];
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
    Keypair: { fromSecret: () => ({}) },
    contract: { Client, basicNodeSigner: () => ({}) },
    rpc: {
      Server: class {
        getLatestLedger = async () => ({ sequence: 1_000 });
      },
    },
  };
  return { sdk, calls };
}

const network = { dollar: {}, contract: "C…" };

test("tries again when a new rate lands between signing and sending", async () => {
  const { sdk, calls } = fakeSdk([new Error("footprint"), ok("receipt")]);
  const chain = await connect(sdk, network);
  assert.deepEqual(await chain.pay(person, 1n), { result: "receipt", hash: "abc" });
  assert.equal(calls.length, 2);
});

test("does not insist when the contract says no", async () => {
  const { sdk, calls } = fakeSdk([no("The invoice is not waiting for a payment.")]);
  const chain = await connect(sdk, network);
  await assert.rejects(chain.pay(person, 1n), Refusal);
  assert.equal(calls.length, 1);
});

test("the shop's permission outlives the due date by a month", async () => {
  const { sdk, calls } = fakeSdk([ok()]);
  const chain = await connect(sdk, network);
  const days = 40;
  await chain.accept(person, 1n, BigInt(Math.floor(Date.now() / 1000) + 10 * 86_400));
  const ledgers = calls[0].args.live_until - 1_000;
  assert.ok(Math.abs(ledgers * 4 - days * 86_400) < 10);
});
