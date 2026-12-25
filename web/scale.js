import { bounds, split } from "./middle.js";
import { dollars, perDollar, rateOf } from "./money.js";

const ROOM = 1.2;
const PAST_THE_LIMIT = 2.1;
const CENT = 100_000n;

/**
 * How many dollars the scale shows on each side of the client's price.
 *
 * The middle meets the limit when the payee's price is twice the limit away, so the scale
 * reaches a little past that.
 */
export function reachOf({ tokenPrice, limitBps }, homeWorth) {
  const price = Number(tokenPrice);
  const away = Math.abs(Number(homeWorth) - price) * ROOM;
  const limit = ((price * limitBps) / 10_000) * PAST_THE_LIMIT;
  return BigInt(Math.ceil(Math.max(away, limit)));
}

/** Where each mark sits, from 0 to 1. The client's price is always in the center. */
export function place(draft, { homeWorth, amount }, reach) {
  const at = (units) => {
    const position = 0.5 + Number(units - draft.tokenPrice) / (2 * Number(reach));
    return Math.min(1, Math.max(0, position));
  };
  const { least, most } = bounds(draft.tokenPrice, draft.limitBps);
  return { home: at(homeWorth), pay: at(amount), least: at(least), most: at(most) };
}

const WORDS = {
  today: {
    apart: (rate) => `Today it buys ${rate}, so they are`,
    half: "Each side takes half.",
    stop: "The limit stops the payment at",
  },
  supposed: {
    apart: (rate) => `If it bought ${rate} on payday, they would be`,
    half: "Each side would take half.",
    stop: "The limit would stop the payment at",
  },
  paid: {
    apart: (rate) => `It bought ${rate} when this was paid, so they were`,
    half: "Each side took half.",
    stop: "The limit stopped the payment at",
  },
};

/** What the rate did to the two prices. `moment` is today, supposed or paid. */
export function story(draft, rate, currency, moment) {
  const { tokenPrice, homePrice } = draft;
  const { homeWorth, amount } = split(draft, rate);
  const gap = homeWorth > tokenPrice ? homeWorth - tokenPrice : tokenPrice - homeWorth;
  const same = `a dollar bought ${perDollar(rateOf(tokenPrice, homePrice))} ${currency}`;
  if (gap < CENT) return `Both prices were the same when ${same}, and they still are.`;

  const { apart, half, stop } = WORDS[moment];
  const stopped = amount !== (tokenPrice + homeWorth) / 2n;
  return [
    `Both prices were the same when ${same}.`,
    `${apart(perDollar(rate))} ${dollars(gap)} apart.`,
    stopped ? `${stop} ${dollars(amount)}.` : half,
  ].join(" ");
}
