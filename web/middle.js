const BPS = 10_000n;

/** The least and the most a client can be charged for `tokenPrice`. */
export function bounds(tokenPrice, limitBps) {
  const slack = (tokenPrice * BigInt(limitBps)) / BPS;
  return { least: tokenPrice - slack, most: tokenPrice + slack };
}

/** The same arithmetic as contract/src/price.rs, on the same whole units. */
export function split({ tokenPrice, homePrice, limitBps }, rate) {
  const homeWorth = (homePrice * rate.value) / 10n ** BigInt(rate.decimals);
  const middle = (tokenPrice + homeWorth) / 2n;
  const { least, most } = bounds(tokenPrice, limitBps);
  const amount = middle < least ? least : middle > most ? most : middle;
  return { homeWorth, amount };
}
