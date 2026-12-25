import { wordsFor } from "./currencies.js";
import { bounds, split } from "./middle.js";
import { amount, dollars, fromDollars } from "./money.js";
import { place, reachOf, story } from "./scale.js";
import { STEPS, canCancel, greeting, nextStep, stepsDone } from "./steps.js";

const GAP = 10;
const PAY_LABEL = {
  today: "is what the shop pays today",
  supposed: "is what the shop would pay",
  paid: "is what the shop paid",
};
const BUTTONS = { write: "Write the invoice", accept: "Accept it", pay: "Pay the middle" };

const $ = (id) => document.getElementById(id);
const percent = (share) => `${Math.round(share * 100)}%`;

export const setText = (id, text) => ($(id).textContent = text);

function element(tag, text, properties = {}) {
  return Object.assign(document.createElement(tag), { textContent: text }, properties);
}

/** Whether the share of one side runs into the price beside it. */
function touches(side) {
  const share = $(`share-${side}`).getBoundingClientRect();
  const price = $("scale").querySelector(`.end-${side}`).getBoundingClientRect();
  return share.left < price.right + GAP && price.left < share.right + GAP;
}

/** `tried` is the rate somebody is trying by dragging the dot, if any. */
export function drawScale(deal, { rate, tried }) {
  const { receipt } = deal;
  const moment = receipt ? "paid" : tried ? "supposed" : "today";
  const shown = receipt?.rate ?? tried ?? rate;
  const quote = receipt ?? split(deal, shown);
  const { homeWorth } = receipt ?? split(deal, rate);
  const marks = place(deal, quote, reachOf(deal, homeWorth));

  const scale = $("scale");
  scale.dataset.side = quote.homeWorth > deal.tokenPrice ? "above" : "below";
  for (const [mark, spot] of Object.entries(marks)) {
    scale.style.setProperty(`--${mark}`, `${(spot * 100).toFixed(3)}%`);
  }
  const share = (units) => dollars(units < 0n ? -units : units);
  const { least, most } = bounds(deal.tokenPrice, deal.limitBps);

  const { one, many } = wordsFor(deal.home);
  setText("weaker", `weaker ${one}`);
  setText("stronger", `stronger ${one}`);
  setText("pay", dollars(quote.amount));
  setText("pay-label", PAY_LABEL[moment]);
  setText("home-worth", dollars(quote.homeWorth));
  setText("home-label", `the workshop's ${deal.home} ${amount(deal.homePrice)}`);
  setText("shop-price", dollars(deal.tokenPrice));
  setText("share-workshop", share(quote.amount - quote.homeWorth));
  setText("share-shop", share(deal.tokenPrice - quote.amount));
  scale.classList.toggle("crowded", ["workshop", "shop"].some(touches));
  setText("limit", `Never under ${dollars(least)} or over ${dollars(most)}`);
  setText("story", story(deal, shown, many, moment));

  const dot = $("worth");
  dot.disabled = moment === "paid";
  dot.value = Math.round(marks.home * dot.max);
  dot.setAttribute(
    "aria-valuetext",
    `${dollars(quote.homeWorth)}, so the shop pays ${dollars(quote.amount)}`,
  );
  $("hint").hidden = moment === "paid";
  $("drag").hidden = moment === "supposed";
  $("today").hidden = moment !== "supposed";
}

/** `busy` is the step being signed and what it is waiting for, if any. */
export function drawSteps(deal, { busy, mine, receipts, explorer, take }) {
  const invoice = deal.status ? deal : null;
  const next = nextStep(invoice, { now: Date.now() / 1000, mine });
  const done = stepsDone(invoice);

  STEPS.forEach((step, index) => {
    const action = document.querySelector(`[data-step="${step}"] .action`);
    if (index < done) {
      action.replaceChildren(receiptLink(receipts[step], explorer));
      return;
    }
    const button = element("button", busy?.step === step ? busy.text : BUTTONS[step], {
      type: "button",
      disabled: Boolean(busy) || step !== next,
      onclick: () => take(step),
    });
    action.replaceChildren(button);
  });

  const [title, text] = greeting(invoice, mine);
  setText("run-title", title);
  setText("run-text", text);
  setText("number", invoice ? `Invoice ${invoice.id}` : "New invoice");
  setText("accept-text", acceptText(deal));
  setText("pay-text", payText(deal, next));
  $("fields").disabled = Boolean(invoice || busy);
  $("match").hidden = Boolean(invoice);
  $("copy").hidden = Boolean(busy) || next !== "accept" || !mine.includes(invoice.payee);
  $("cancel").hidden = Boolean(busy) || !canCancel(invoice, mine);
  $("another").hidden = Boolean(busy) || !invoice;
}

function acceptText({ tokenPrice, limitBps }) {
  const { most } = bounds(tokenPrice, limitBps);
  return `One signature allows one payment of at most ${dollars(most)}. Until then the money stays in the shop's account.`;
}

function payText({ status, receipt, home, due }, next) {
  if (status === "Cancelled") return "The workshop cancelled this invoice, so nothing can be paid.";
  if (receipt) {
    const worth = fromDollars(receipt.amount, receipt.rate);
    return `The workshop received ${dollars(receipt.amount)}, worth ${home} ${amount(worth)} at the rate the contract read.`;
  }
  if (next === "wait") {
    const day = new Date(Number(due) * 1000).toLocaleDateString("en-US", { dateStyle: "long" });
    return `This one is due on ${day}. Until then only the shop can pay it.`;
  }
  return "From the due date on it does not matter who, so neither side can wait for a better rate.";
}

function receiptLink(hash, explorer) {
  if (!hash) return element("strong", "Done");
  const href = `${explorer}/tx/${hash}`;
  return element("a", "See the transaction", { href, target: "_blank", rel: "noopener" });
}

export function drawOdds({ odds, source }) {
  const [first, last] = [odds.from, odds.to].map((date) => date.slice(0, 4));
  setText(
    "odds-caption",
    `How often a dollar moved more than ${percent(odds.move)} in ${odds.days} days`,
  );
  setText("odds-source", `Every start date from ${first} to ${last}, ${source}`);

  const rows = Object.entries(odds.share).sort(([, a], [, b]) => b - a);
  const [[, widest]] = rows;
  $("bars").replaceChildren(
    ...rows.map(([code, share]) => {
      const bar = element("i", "");
      bar.style.width = `${(share / widest) * 86}%`;
      const [row, cell, line] = ["tr", "td", "div"].map((tag) => element(tag, ""));
      line.append(bar, percent(share));
      cell.append(line);
      row.append(element("th", wordsFor(code).name, { scope: "row" }), cell);
      return row;
    }),
  );
}
