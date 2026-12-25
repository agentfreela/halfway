const UNIT = 10_000_000n;
const RATE_DECIMALS = 14;

const cents = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const short = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 4,
  minimumSignificantDigits: 4,
});

/** Commas only count between thousands, so "1500,50" is a question and not 150,050. */
const TYPED = /^(\d{1,12}|\d{1,3}(,\d{3}){1,3})(\.\d{0,7})?$/;

/** Reads what a person types, such as "1,500.50". Null when it is not an amount. */
export function toUnits(text) {
  const typed = String(text).replace(/[\s$]/g, "");
  if (!TYPED.test(typed)) return null;
  const [whole, fraction = ""] = typed.replaceAll(",", "").split(".");
  return BigInt(whole) * UNIT + BigInt(fraction.padEnd(7, "0"));
}

export const amount = (units) => cents.format(Number(units) / Number(UNIT));
export const dollars = (units) => `$${amount(units)}`;

/** The rate at which `worth` token units and `homePrice` home units are the same money. */
export const rateOf = (worth, homePrice) => ({
  value: (worth * 10n ** BigInt(RATE_DECIMALS)) / homePrice,
  decimals: RATE_DECIMALS,
});

export const rateFrom = (perDollar) => ({
  value: BigInt(Math.round(10 ** RATE_DECIMALS / perDollar)),
  decimals: RATE_DECIMALS,
});

/** What `units` of dollars are worth in the home currency. */
export const fromDollars = (units, { value, decimals }) =>
  (units * 10n ** BigInt(decimals)) / value;

/** How much of the home currency one dollar buys, as people say it. */
export const perDollar = ({ value, decimals }) => short.format(10 ** decimals / Number(value));
