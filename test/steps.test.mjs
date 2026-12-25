import assert from "node:assert/strict";
import { test } from "node:test";

import { canCancel, greeting, nextStep, stepsDone } from "../web/steps.js";

const invoice = { id: 7n, payee: "workshop", payer: "shop", due: 1_000n, status: "Accepted" };
const at = (now, ...mine) => ({ now, mine });

test("a new invoice is written, then accepted, then paid", () => {
  assert.equal(nextStep(null, at(0)), "write");
  assert.equal(nextStep({ ...invoice, status: "Open" }, at(0)), "accept");
  assert.equal(nextStep(invoice, at(1_000)), "pay");
  assert.equal(nextStep({ ...invoice, status: "Paid" }, at(1_000)), null);
  assert.deepEqual(
    ["Open", "Accepted", "Paid"].map((status) => stepsDone({ status })),
    [1, 2, 3],
  );
});

test("before the due date only the shop can pay", () => {
  assert.equal(nextStep(invoice, at(999, "workshop")), "wait");
  assert.equal(nextStep(invoice, at(999, "shop")), "pay");
});

test("only the workshop can cancel, and only before the payment", () => {
  assert.equal(canCancel(invoice, ["workshop"]), true);
  assert.equal(canCancel(invoice, ["shop"]), false);
  assert.equal(canCancel({ ...invoice, status: "Paid" }, ["workshop"]), false);
  assert.equal(canCancel(null, ["workshop"]), false);
});

test("a client who opens a link is told the invoice is for them", () => {
  assert.equal(greeting({ ...invoice, status: "Open" }, [])[0], "Invoice 7 is for you");
  assert.equal(greeting(invoice, ["workshop"])[0], greeting(null, [])[0]);
  assert.match(greeting(invoice, ["stranger"])[1], /neither side/);
});
