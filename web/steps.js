export const STEPS = ["write", "accept", "pay"];

/**
 * What can happen to an invoice next. "wait" means the payment is agreed and not due yet.
 *
 * `mine` are the addresses this browser can sign for and `now` is in seconds.
 */
export function nextStep(invoice, { now, mine }) {
  if (!invoice) return "write";
  if (invoice.status === "Open") return "accept";
  if (invoice.status !== "Accepted") return null;
  return now >= Number(invoice.due) || mine.includes(invoice.payer) ? "pay" : "wait";
}

export function stepsDone(invoice) {
  return { Open: 1, Accepted: 2, Paid: 3 }[invoice?.status] ?? 0;
}

export const canCancel = (invoice, mine) =>
  ["Open", "Accepted"].includes(invoice?.status) && mine.includes(invoice.payee);

/** The title and the first lines above the invoice, which depend on who is looking. */
export function greeting(invoice, mine) {
  if (!invoice || mine.includes(invoice.payee)) {
    return [
      "Run one on the test network",
      "You play both sides. The page opens a test account for each of them, so there is no wallet to install and nothing to pay.",
    ];
  }
  if (invoice.status === "Open") {
    return [
      `Invoice ${invoice.id} is for you`,
      "You are the shop. The page opens a test account for you, so there is no wallet to install and nothing to pay.",
    ];
  }
  if (mine.includes(invoice.payer)) return [`Invoice ${invoice.id}`, "You are the shop."];
  return [
    `Invoice ${invoice.id}`,
    "You are neither side of this one. The ledger is public, so you can still read it.",
  ];
}
