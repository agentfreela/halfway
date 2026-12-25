const PREFIX = "halfway:";

/** What this browser kept, or `fallback` when there is nothing or storage is blocked. */
function recall(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function remember(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // The page still works, it only forgets on reload.
  }
}

/**
 * The test accounts of both sides and the receipts of what they signed.
 *
 * The keys stay in this browser. That is fine for test money and only for test money.
 */
export function openWallet(chainReady, contract) {
  const accounts = recall("accounts", {});
  const receiptsKey = (id) => `receipts:${contract}:${id}`;

  return {
    addresses: () => Object.values(accounts).map(({ address }) => address),

    /** The account that owns `address`, or any account when this browser does not have it. */
    pick(address) {
      const all = Object.values(accounts);
      return all.find((account) => account.address === address) ?? all[0];
    },

    /** The account of one side, opened when needed, with at least `units` of test dollars. */
    async accountFor(side, units = 0n) {
      const chain = await chainReady;
      const saved = accounts[side];
      const balance = saved ? await chain.balance(saved) : null;
      if (balance !== null && balance >= units) return saved;
      accounts[side] = await chain.openAccount(units);
      remember("accounts", accounts);
      return accounts[side];
    },

    receipts: (id) => recall(receiptsKey(id), {}),
    keepReceipt: (id, step, hash) =>
      remember(receiptsKey(id), { ...recall(receiptsKey(id), {}), [step]: hash }),
  };
}
