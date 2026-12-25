import assert from "node:assert/strict";
import { test } from "node:test";

import {
  amount,
  dollars,
  fromDollars,
  perDollar,
  rateFrom,
  rateOf,
  toUnits,
} from "../web/money.js";

test("reads amounts the way people type them", () => {
  assert.equal(toUnits("1,500.50"), 15_005_000_000n);
  assert.equal(toUnits("$ 0.0000001"), 1n);
  assert.equal(toUnits("20"), 200_000_000n);
});

test("does not guess when it is not an amount", () => {
  for (const text of ["", "abc", "-5", "1.500,50", "1500,50", "1,50", "1e9", "0.00000001"]) {
    assert.equal(toUnits(text), null, text);
  }
});

test("writes amounts with two decimals", () => {
  assert.equal(amount(265_483_500_000n), "26,548.35");
  assert.equal(dollars(14_158_254_461n), "$1,415.83");
});

test("says a rate as what one dollar buys", () => {
  assert.equal(perDollar(rateFrom(19.9364)), "19.94");
  assert.equal(perDollar(rateFrom(0.93502)), "0.9350");
});

test("a rate made from two prices makes them equal", () => {
  const [worth, homePrice] = [toUnits("1500"), toUnits("30000")];
  const rate = rateOf(worth, homePrice);
  assert.equal(perDollar(rate), "20.00");
  assert.equal(fromDollars(worth, rate), homePrice);
});
