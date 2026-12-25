import { connect } from "./chain.js";
import { drawOdds, drawScale, drawSteps, setText } from "./draw.js";
import { fillForm, readForm, setUpForm } from "./form.js";
import { bounds, split } from "./middle.js";
import { amount, fromDollars, rateFrom, rateOf, toUnits } from "./money.js";
import { reachOf } from "./scale.js";
import { openWallet } from "./wallet.js";

const EXAMPLE = { note: "40 stoneware mugs", home: "MXN", tokenPrice: "1500", limitBps: 1_000 };

const $ = (id) => document.getElementById(id);
const getJson = async (file) => (await fetch(file)).json();
const [network, rates] = await Promise.all([getJson("network.json"), getJson("rates.json")]);

const chainReady = loadChain();
const wallet = openWallet(chainReady, network.contract);
const sheet = setUpForm();

const state = {
  /** The invoice on the ledger once there is one, and what the form says until then. */
  deal: null,
  /** The rate the contract would use now, and the one behind the dot while it is dragged. */
  rate: rateFrom(rates.latest.perDollar[EXAMPLE.home]),
  tried: null,
  /** The step being signed, and what it is waiting for. */
  busy: null,
};

async function loadChain() {
  const script = Object.assign(document.createElement("script"), {
    src: "vendor/stellar-sdk.min.js",
  });
  const loaded = new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = () => reject(new Error("The page did not finish loading. Reload it."));
  });
  document.head.append(script);
  const [wasm] = await Promise.all([
    fetch("halfway.wasm").then((file) => file.arrayBuffer()),
    loaded,
  ]);
  return connect(window.StellarSdk, network, new Uint8Array(wasm));
}

function draw() {
  drawScale(state.deal, state);
  drawSteps(state.deal, {
    busy: state.busy,
    mine: wallet.addresses(),
    receipts: wallet.receipts(state.deal.id),
    explorer: network.explorer,
    take,
  });
}

const complain = (text) => setText("problem", text);

/* Writing the invoice */

const homePriceAt = (rate) =>
  amount(fromDollars(toUnits(sheet.tokenPrice.value) ?? toUnits(EXAMPLE.tokenPrice), rate));

/** Half typed amounts are not mistakes yet, so the page only complains when a field is left. */
function formChanged(event) {
  stopIntro();
  state.tried = null;
  complain("");
  try {
    state.deal = readForm();
    draw();
  } catch (error) {
    if (event?.type !== "input") complain(error.message);
    document.querySelector('[data-step="write"] button').disabled = true;
  }
}

function changeCurrency() {
  const home = sheet.home.value;
  sheet.homePrice.value = homePriceAt(rateFrom(rates.agreed.perDollar[home]));
  state.rate = rateFrom(rates.latest.perDollar[home]);
  formChanged();
  readRate();
}

/** Swaps the stored rate for the one the contract would use now. */
async function readRate() {
  const { home } = state.deal;
  const rate = await chainReady.then((chain) => chain.rate(home)).catch(() => null);
  if (!rate || home !== state.deal.home || state.deal.receipt) return;
  state.rate = rate;
  if (!introFrame) draw();
}

/* Signing */

function say(step, text) {
  state.busy = { step, text };
  setText("said", text);
  draw();
}

const most = ({ tokenPrice, limitBps }) => bounds(tokenPrice, limitBps).most;

/** Each step signs one transaction and answers with its hash and the invoice's number. */
const signing = {
  async write(chain) {
    const draft = readForm();
    say("write", "Opening accounts");
    const shop = wallet.accountFor("shop", most(draft)).catch(() => null);
    const workshop = await wallet.accountFor("workshop");
    say("write", "Signing");
    const { result: id, hash } = await chain.create(workshop, draft);
    say("write", "Filling the shop's account");
    await shop;
    return { id, hash };
  },

  async accept(chain) {
    const { id, due } = state.deal;
    say("accept", "Opening an account");
    const shop = await wallet.accountFor("shop", most(state.deal));
    say("accept", "Signing");
    return { id, ...(await chain.accept(shop, id, due)) };
  },

  async pay(chain) {
    const { id, payer } = state.deal;
    say("pay", "Reading the rate");
    const anybody = wallet.pick(payer) ?? (await wallet.accountFor("shop"));
    return { id, ...(await chain.pay(anybody, id)) };
  },
};

const take = (step) =>
  attempt(async () => {
    const { id, hash } = await signing[step](await chainReady);
    wallet.keepReceipt(id, step, hash);
    await openInvoice(id);
  });

async function cancel() {
  const { id, payee } = state.deal;
  say("pay", "Cancelling");
  await (await chainReady).cancel(wallet.pick(payee), id);
  await openInvoice(id);
}

async function attempt(work) {
  complain("");
  try {
    await work();
  } catch (error) {
    complain(error.message);
  }
  state.busy = null;
  draw();
}

async function openInvoice(id) {
  const chain = await chainReady;
  const invoice = await chain.invoice(id);
  stopIntro();
  state.tried = null;
  state.deal = invoice;
  state.rate = invoice.receipt?.rate ?? (await chain.rate(invoice.home).catch(() => state.rate));
  fillForm(invoice);
  history.replaceState(null, "", `?invoice=${id}`);
}

/* The opening, where the rate moves and the middle follows at half the pace */

const INTRO_DELAY = 500;
const INTRO_LENGTH = 1_400;
let introFrame = 0;

function playIntro() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const { tokenPrice, homePrice } = state.deal;
  const start = performance.now() + INTRO_DELAY;
  const step = (now) => {
    const progress = Math.min(1, Math.max(0, (now - start) / INTRO_LENGTH));
    const eased = BigInt(Math.round((1 - (1 - progress) ** 4) * 1000));
    const { homeWorth } = split(state.deal, state.rate);
    const rate = rateOf(tokenPrice + ((homeWorth - tokenPrice) * eased) / 1000n, homePrice);
    introFrame = progress < 1 ? requestAnimationFrame(step) : 0;
    drawScale(state.deal, { rate: state.rate, tried: progress < 1 ? rate : null });
  };
  introFrame = requestAnimationFrame(step);
}

function stopIntro() {
  cancelAnimationFrame(introFrame);
  introFrame = 0;
}

/* Start */

for (const link of document.querySelectorAll("[data-link]")) {
  const contract = `${network.explorer}/contract/${network.contract}`;
  link.href = link.dataset.link === "contract" ? contract : network.source;
}
setText("contract-id", `${network.contract.slice(0, 6)}…${network.contract.slice(-6)}`);

$("worth").addEventListener("input", ({ target }) => {
  stopIntro();
  const { tokenPrice, homePrice } = state.deal;
  const reach = reachOf(state.deal, split(state.deal, state.rate).homeWorth);
  const worth = tokenPrice - reach + (2n * reach * BigInt(target.value)) / BigInt(target.max);
  state.tried = rateOf(worth > 0n ? worth : 1n, homePrice);
  drawScale(state.deal, state);
});
$("today").addEventListener("click", () => {
  state.tried = null;
  drawScale(state.deal, state);
});
$("match").addEventListener("click", () => {
  sheet.homePrice.value = homePriceAt(state.rate);
  formChanged();
});
$("cancel").addEventListener("click", () => attempt(cancel));
$("copy").addEventListener("click", async ({ target }) => {
  await navigator.clipboard.writeText(location.href);
  target.textContent = "Copied";
});
sheet.home.addEventListener("change", changeCurrency);
sheet.addEventListener("input", formChanged);
sheet.addEventListener("change", formChanged);
addEventListener("resize", () => drawScale(state.deal, state));

fillForm({
  ...EXAMPLE,
  tokenPrice: toUnits(EXAMPLE.tokenPrice),
  homePrice: fromDollars(
    toUnits(EXAMPLE.tokenPrice),
    rateFrom(rates.agreed.perDollar[EXAMPLE.home]),
  ),
  due: Math.floor(Date.now() / 1000),
});
state.deal = readForm();
draw();
drawOdds(rates);

const asked = new URLSearchParams(location.search).get("invoice");
if (/^\d{1,12}$/.test(asked ?? "")) {
  say("write", "Loading");
  await attempt(() => openInvoice(BigInt(asked)));
} else {
  playIntro();
  await readRate();
}
