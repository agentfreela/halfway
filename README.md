# Halfway

[![test](https://github.com/agentfreela/halfway/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/agentfreela/halfway/actions/workflows/test.yml)

An invoice with two prices. It pays the middle.

![An invoice of 26,548.35 pesos or 1,500 dollars. The pesos are worth 1,331.65 dollars today, so the shop pays 1,415.83, halfway between the two.](docs/halfway.png)

**Try it at https://halfway.wyyagency.workers.dev**. It runs on the Stellar test network, with no wallet to install.

A workshop in Oaxaca thinks in pesos and its client in Chicago thinks in dollars. They agree on a price, which is really two numbers. By payday the exchange rate has moved and only one of those numbers can still be right. An invoice in dollars leaves the whole difference to the workshop, and an invoice in pesos leaves it to the shop.

Halfway writes both numbers on the invoice. On payday the contract reads the rate, works out what the pesos are worth in dollars and charges the average of the two. Each side takes half of what the rate did, and the payment never leaves the limit they agreed on.

## Who it is for

Potters, illustrators, furniture makers and other small exporters who deliver weeks after they quote, and the people who buy from them. Over the last ten years the dollar moved more than 5% against the Mexican peso in 23% of all 60 day windows, and against the Brazilian real in 31%. `npm run rates` works this out again from European Central Bank rates.

## How to run

You need [Node](https://nodejs.org) 20 or newer. There is nothing to install or build, and there are no environment variables.

```sh
git clone https://github.com/agentfreela/halfway.git
cd halfway
npm start
```

Open http://localhost:4173 and press the three buttons in order. You will have written, accepted and paid an invoice on the test network in about 30 seconds.

| Command                  | What it does                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `npm test`               | Tests the page, offline, in about a second                                                                           |
| `npm run demo`           | Runs a whole invoice on the test network from the terminal                                                           |
| `npm run verify`         | Checks that the contract on the network is the one in this repository                                                |
| `npm run test:contract`  | Runs the 23 contract tests. Needs [Rust](https://rustup.rs)                                                          |
| `npm run build:contract` | Builds `web/halfway.wasm`. Needs the [Stellar CLI](https://developers.stellar.org/docs/tools/cli/install-cli) 30.0.1 |
| `npm run deploy`         | Puts your own copy on the test network and points the page at it                                                     |

## On the test network

|                       |                                                                                                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract              | [`CBY6POXX53HW4LXJ72TYZBLAFNVIMMP6PZ7SDUKKLG7WQQGOCSW6EGPB`](https://stellar.expert/explorer/testnet/contract/CBY6POXX53HW4LXJ72TYZBLAFNVIMMP6PZ7SDUKKLG7WQQGOCSW6EGPB)           |
| Invoice 1 was written | [`b5e55c448ea0dc1c8a454207d38913cc893fef428aa8ee0ef5fa48676e3170ae`](https://stellar.expert/explorer/testnet/tx/b5e55c448ea0dc1c8a454207d38913cc893fef428aa8ee0ef5fa48676e3170ae) |
| Accepted              | [`13acd005f4859e962dbfa836840d9bbff68a11f54c136a442974fa74904df272`](https://stellar.expert/explorer/testnet/tx/13acd005f4859e962dbfa836840d9bbff68a11f54c136a442974fa74904df272) |
| Paid, $1,415.83       | [`978b944449ddeb3d6986f0e9103fb18854d55bb4a2b78796b41ac90f9ac41335`](https://stellar.expert/explorer/testnet/tx/978b944449ddeb3d6986f0e9103fb18854d55bb4a2b78796b41ac90f9ac41335) |

## How it works

1. **The workshop writes the invoice.** `create` stores both prices, the limit, the due date and a short note.
2. **The shop accepts it.** `accept` takes one signature, and the same signature approves one payment up to the limit. The dollars stay in the shop's account, so nothing is locked while the mugs are being made.
3. **Anybody pays it.** From the due date on, `pay` asks for nobody's signature. Neither side can wait for a better rate, because the other one can press the button. Before that date only the shop can pay, if it wants to be early.

```
home_worth = home_price × rate
amount     = (token_price + home_worth) ÷ 2, kept within the limit around token_price
```

The rate comes from the foreign exchange feed of [Reflector](https://reflector.network), through the SEP-40 interface. The contract averages the readings of the last hour, so one odd reading cannot set the price alone. With fewer than three readings it refuses to pay and the invoice waits.

The contract has no owner, no fee and no upgrade, and it never holds anybody's money.

## Where things are

| Path                       | What is in it                                                                |
| -------------------------- | ---------------------------------------------------------------------------- |
| `contract/src/lib.rs`      | The invoice, from draft to receipt                                           |
| `contract/src/price.rs`    | The arithmetic, with no knowledge of the network                             |
| `contract/src/feed.rs`     | Reading the rate                                                             |
| `web/chain.js`             | Everything the page and the scripts do on the network                        |
| `web/scale.js`, `steps.js` | What the page shows, as functions that can be tested without a browser       |
| `testdata/middle.csv`      | The cases that keep the arithmetic of the contract and of the page identical |

## What is not finished

- It runs on the test network only, and nobody has audited it.
- The page opens throwaway accounts and keeps their keys in the browser, in place of a wallet. That is fine for test money and for nothing else.
- Because no money is locked, a payment can fail. If the shop's account is short on payday, the invoice stays as it is and anybody can try again.
- The rate is the market rate. A bank or an exchange house pays the workshop a little less for its dollars.
- The test feed has eight currencies, and the page offers the seven that the European Central Bank also publishes. The feed on the main network has 23, among them the Nigerian naira, the Kenyan shilling, the Philippine peso, the Indian rupee and the Turkish lira. Moving there takes a deploy with two other addresses, one for the dollar and one for the feed.

## License

MIT. The page carries a copy of the [Stellar JavaScript SDK](https://github.com/stellar/js-stellar-sdk), under the Apache License 2.0, and Halfway Sans, a subset of [Mona Sans](https://github.com/github/mona-sans), under the SIL Open Font License. Both licenses are beside the files.
