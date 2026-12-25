import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { bounds, split } from "../web/middle.js";

const table = readFileSync(new URL("../testdata/middle.csv", import.meta.url), "utf8");
const [header, ...rows] = table
  .trim()
  .split("\n")
  .map((line) => line.split(","));

for (const row of rows) {
  const { case: name, ...cells } = Object.fromEntries(header.map((key, i) => [key, row[i]]));
  const units = Object.fromEntries(Object.entries(cells).map(([key, cell]) => [key, BigInt(cell)]));

  test(`the page and the contract agree when ${name}`, () => {
    const deal = {
      tokenPrice: units.token_price,
      homePrice: units.home_price,
      limitBps: Number(units.limit_bps),
    };
    const rate = { value: units.rate, decimals: Number(units.rate_decimals) };
    assert.deepEqual(split(deal, rate), { homeWorth: units.home_worth, amount: units.amount });
  });
}

test("the limit is the same distance on both sides", () => {
  assert.deepEqual(bounds(1_000n, 1_000), { least: 900n, most: 1_100n });
});
