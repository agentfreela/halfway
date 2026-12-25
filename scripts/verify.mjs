// Checks that the contract on the test network is the one in this repository, and that it
// points at the dollar and the rate feed named in web/network.json.

import { network, sdk, testnet, wasm } from "./sdk.mjs";

const chain = await testnet();
const { code, token, feed } = await chain.deployed();
const dollar = new sdk.Asset(network.dollar.code, network.dollar.issuer).contractId(
  network.passphrase,
);

const checks = {
  [`code ${Buffer.from(sdk.hash(wasm)).toString("hex")}`]: Buffer.from(code).equals(wasm),
  [`dollar ${dollar}`]: token === dollar,
  [`feed ${network.feed}`]: feed === network.feed,
};
console.log(`Contract ${network.contract}`);
for (const [what, matches] of Object.entries(checks))
  console.log(matches ? "same" : "DIFFERENT", what);
process.exitCode = Object.values(checks).every(Boolean) ? 0 : 1;
