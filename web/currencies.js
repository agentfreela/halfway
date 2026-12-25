/** The currencies the test feed and the European Central Bank both publish. */
export const CURRENCIES = {
  MXN: { name: "Mexican peso", one: "peso", many: "pesos" },
  BRL: { name: "Brazilian real", one: "real", many: "reais" },
  EUR: { name: "Euro", one: "euro", many: "euros" },
  GBP: { name: "British pound", one: "pound", many: "pounds" },
  CHF: { name: "Swiss franc", one: "franc", many: "francs" },
  CAD: { name: "Canadian dollar", one: "Canadian dollar", many: "Canadian dollars" },
  THB: { name: "Thai baht", one: "baht", many: "baht" },
};

/** What to call a currency, also when an invoice brings one that is not on the list. */
export const wordsFor = (code) => CURRENCIES[code] ?? { name: code, one: code, many: code };
