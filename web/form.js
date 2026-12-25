import { CURRENCIES } from "./currencies.js";
import { amount, dollars, toUnits } from "./money.js";

const LIMITS = [500, 1_000, 1_500, 2_500];
const MOST = toUnits("9000");
const LONGEST_TERM_DAYS = 149;
const DAY = 86_400_000;

const sheet = document.getElementById("sheet");
const limitText = (bps) => `${bps / 100}% either way`;

/** A moment as the date field writes it, in the visitor's own time zone. */
function dateField(time) {
  const date = new Date(time);
  return new Date(date - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function setUpForm() {
  sheet.home.append(...Object.keys(CURRENCIES).map((code) => new Option(code)));
  sheet.limitBps.append(...LIMITS.map((bps) => new Option(limitText(bps), bps)));
  sheet.due.min = dateField(Date.now());
  sheet.due.max = dateField(Date.now() + LONGEST_TERM_DAYS * DAY);
  sheet.addEventListener("submit", (event) => event.preventDefault());
  sheet.addEventListener("change", ({ target }) => {
    const units = target.inputMode === "decimal" && toUnits(target.value);
    if (units) target.value = amount(units);
  });
  return sheet;
}

function choose(select, text, value) {
  if (![...select.options].some((option) => option.value === String(value))) {
    select.add(new Option(text, value));
  }
  select.value = value;
}

export function fillForm(deal) {
  sheet.note.value = deal.note;
  choose(sheet.home, deal.home, deal.home);
  sheet.homePrice.value = amount(deal.homePrice);
  sheet.tokenPrice.value = amount(deal.tokenPrice);
  choose(sheet.limitBps, limitText(deal.limitBps), deal.limitBps);
  sheet.due.value = dateField(Number(deal.due) * 1000);
}

/** The invoice the form describes. Throws with what is wrong when it describes none. */
export function readForm() {
  const tokenPrice = toUnits(sheet.tokenPrice.value);
  const homePrice = toUnits(sheet.homePrice.value);
  if (!tokenPrice || !homePrice) {
    throw new Error("Type each price as a number, such as 1,500.00.");
  }
  if (tokenPrice > MOST) {
    throw new Error(
      `Keep the shop's price at ${dollars(MOST)} or less, because the test exchange has few dollars.`,
    );
  }
  const { value: day, min: today, max: last } = sheet.due;
  if (day < today || day > last) {
    throw new Error("Choose a due date between today and five months from now.");
  }
  const due = day === today ? Date.now() : new Date(`${day}T00:00`).getTime();
  return {
    note: sheet.note.value.trim(),
    home: sheet.home.value,
    homePrice,
    tokenPrice,
    limitBps: Number(sheet.limitBps.value),
    due: BigInt(Math.floor(due / 1000)),
  };
}
