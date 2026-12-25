// Puts a new copy of the contract on the test network and points the page at it.
// The account that deploys has no rights over the contract, so its key is thrown away.

import { network, saveNetwork, sdk, wasm } from "./sdk.mjs";

const { Asset, Keypair, Operation, TransactionBuilder, contract, hash, rpc } = sdk;

const deployer = Keypair.random();
const funded = await fetch(`${network.friendbot}?addr=${deployer.publicKey()}`);
if (!funded.ok) throw new Error(`The test faucet answered ${funded.status}.`);

const server = new rpc.Server(network.rpc);
const upload = new TransactionBuilder(await server.getAccount(deployer.publicKey()), {
  fee: "1000",
  networkPassphrase: network.passphrase,
})
  .addOperation(Operation.uploadContractWasm({ wasm }))
  .setTimeout(60)
  .build();
const ready = await server.prepareTransaction(upload);
ready.sign(deployer);
const sent = await server.sendTransaction(ready);
const uploaded = await server.pollTransaction(sent.hash, { attempts: 30 });
if (uploaded.status !== "SUCCESS") throw new Error(`The upload ended as ${uploaded.status}.`);

const dollar = new Asset(network.dollar.code, network.dollar.issuer);
const deploy = await contract.Client.deploy(
  { token: dollar.contractId(network.passphrase), feed: network.feed },
  {
    wasmHash: hash(wasm),
    rpcUrl: network.rpc,
    networkPassphrase: network.passphrase,
    publicKey: deployer.publicKey(),
    ...contract.basicNodeSigner(deployer, network.passphrase),
  },
);
const { result } = await deploy.signAndSend();

saveNetwork({ contract: result.options.contractId });
console.log(result.options.contractId);
