// Refreshes web/rates.json from the European Central Bank reference rates, which
// api.frankfurter.dev republishes. The page uses them for its example and its chart.

import { writeFileSync } from "node:fs";

import { path } from "./sdk.mjs";

const CURRENCIES = ["MXN", "BRL", "EUR", "GBP", "CHF", "CAD", "THB"];
const AGREED = "2026-09-25";
const YEARS = 10;
const TERM_DAYS = 60;
const MOVE = 0.05;
const DAY = 86_400_000;

const start = new Date();
start.setUTCFullYear(start.getUTCFullYear() - YEARS);
const from = start.toISOString().slice(0, 10);
const url = `https://api.frankfurter.dev/v1/${from}..?base=USD&symbols=${CURRENCIES}`;
const response = await fetch(url);
if (!response.ok) throw new Error(`The rate archive answered ${response.status}.`);
const { rates } = await response.json();
const days = Object.keys(rates).sort();
const latest = days.at(-1);

/** The share of start dates whose rate was more than MOVE away TERM_DAYS later. */
function share(currency) {
  let [moved, total] = [0, 0];
  for (const day of days) {
    const target = new Date(Date.parse(day) + TERM_DAYS * DAY).toISOString().slice(0, 10);
    const payday = days.find((other) => other >= target);
    if (!payday) break;
    total += 1;
    if (Math.abs(rates[payday][currency] / rates[day][currency] - 1) > MOVE) moved += 1;
  }
  return Math.round((moved / total) * 100) / 100;
}

const result = {
  source: "European Central Bank reference rates",
  agreed: { date: AGREED, perDollar: rates[AGREED] },
  latest: { date: latest, perDollar: rates[latest] },
  odds: {
    from: days[0],
    to: latest,
    days: TERM_DAYS,
    move: MOVE,
    share: Object.fromEntries(CURRENCIES.map((currency) => [currency, share(currency)])),
  },
};
writeFileSync(path("web/rates.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(result.odds);
