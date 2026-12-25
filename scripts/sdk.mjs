import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { connect } from "../web/chain.js";

export const path = (relative) => fileURLToPath(new URL(`../${relative}`, import.meta.url));

/** The copy of @stellar/stellar-sdk the page uses, so nothing has to be installed. */
export const sdk = createRequire(import.meta.url)("../web/vendor/stellar-sdk.min.js");
export const wasm = readFileSync(path("web/halfway.wasm"));
export const network = JSON.parse(readFileSync(path("web/network.json"), "utf8"));

export const saveNetwork = (changes) =>
  writeFileSync(
    path("web/network.json"),
    `${JSON.stringify({ ...network, ...changes }, null, 2)}\n`,
  );

export const testnet = () => connect(sdk, network, wasm);
