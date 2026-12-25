// A whole invoice on the test network, from two new accounts to the receipt.

import { bounds, split } from "../web/middle.js";
import { dollars, perDollar, toUnits } from "../web/money.js";
import { network, testnet } from "./sdk.mjs";

const draft = {
  note: "40 stoneware mugs",
  home: "MXN",
  homePrice: toUnits("26548.35"),
  tokenPrice: toUnits("1500"),
  limitBps: 1_000,
  due: BigInt(Math.floor(Date.now() / 1000)),
};
const { most } = bounds(draft.tokenPrice, draft.limitBps);
const say = (text, hash) => console.log(text, hash ? `\n  ${network.explorer}/tx/${hash}` : "");

const chain = await testnet();
say("Opening two test accounts and buying test dollars for the shop");
const [workshop, shop] = await Promise.all([chain.openAccount(), chain.openAccount(most)]);

const { result: id, hash: written } = await chain.create(workshop, draft);
say(`The workshop wrote invoice ${id}, MXN 26,548.35 or ${dollars(draft.tokenPrice)}`, written);

const { hash: accepted } = await chain.accept(shop, id, draft.due);
say(`The shop accepted it, for one payment of at most ${dollars(most)}`, accepted);

const { result, hash: paid } = await chain.pay(workshop, id);
const { receipt } = await chain.invoice(id);
say(
  `Somebody pressed pay. A dollar buys ${perDollar(receipt.rate)} pesos, so the shop paid ${dollars(result.amount)}`,
  paid,
);

const expected = split(draft, receipt.rate).amount;
const received = await chain.balance(workshop);
if (received !== expected || result.amount !== expected) {
  throw new Error(
    `The middle is ${dollars(expected)} and the workshop received ${dollars(received)}.`,
  );
}
say(`The workshop has ${dollars(received)}, which is the middle to the last digit`);
