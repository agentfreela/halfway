import assert from "node:assert/strict";
import { test } from "node:test";

import { split } from "../web/middle.js";
import { rateFrom, toUnits } from "../web/money.js";
import { place, reachOf, story } from "../web/scale.js";

const deal = { tokenPrice: toUnits("1000"), homePrice: toUnits("20000"), limitBps: 1_000 };

function marks(perDollar) {
  const quote = split(deal, rateFrom(perDollar));
  return place(deal, quote, reachOf(deal, quote.homeWorth));
}

test("both halves have the same length", () => {
  const { home, pay } = marks(22);
  assert.ok(home < pay && pay < 0.5);
  assert.ok(Math.abs(pay - home - (0.5 - pay)) < 1e-6);
});

test("the payee's price is on the right when their currency rose", () => {
  const { home, pay } = marks(18);
  assert.ok(0.5 < pay && pay < home);
});

test("the middle stops at the limit", () => {
  assert.equal(marks(40).pay, marks(40).least);
  assert.equal(marks(10).pay, marks(10).most);
});

test("nothing leaves the scale, however far the rate goes", () => {
  const reach = reachOf(deal, deal.tokenPrice);
  const spots = place(deal, split(deal, rateFrom(0.5)), reach);
  for (const spot of Object.values(spots)) assert.ok(spot >= 0 && spot <= 1);
});

test("tells what the rate did", () => {
  const today = story(deal, rateFrom(25), "pesos", "today");
  assert.equal(
    today,
    "Both prices were the same when a dollar bought 20.00 pesos. Today it buys 25.00, so they are $200.00 apart. Each side takes half.",
  );
  assert.match(
    story(deal, rateFrom(25), "pesos", "paid"),
    /It bought 25\.00 when this was paid.*took half\.$/,
  );
  assert.match(
    story(deal, rateFrom(40), "pesos", "supposed"),
    /limit would stop the payment at \$900\.00\.$/,
  );
  assert.match(story(deal, rateFrom(20), "pesos", "today"), /still are\.$/);
});
