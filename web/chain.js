const LUMENS_TO_SPEND = "9000";
const LEDGER_SECONDS = 4;
const GRACE_SECONDS = 30 * 86_400;

/** The contract said no, with a reason a person can read. */
export class Refusal extends Error {}

/**
 * Everything the page and the scripts do on the network.
 *
 * `sdk` is @stellar/stellar-sdk, `network` is web/network.json and `wasm` is the contract,
 * which carries the description of its own interface.
 */
export async function connect(sdk, network, wasm) {
  const { Asset, Keypair, Operation, TransactionBuilder, contract, rpc } = sdk;
  const { passphrase } = network;
  const server = new rpc.Server(network.rpc);
  const dollar = new Asset(network.dollar.code, network.dollar.issuer);
  const options = {
    contractId: network.contract,
    rpcUrl: network.rpc,
    networkPassphrase: passphrase,
  };
  const reader = await contract.Client.fromWasm(wasm, options);

  const read = async (method, args = {}) => unwrap((await reader[method](args)).result);

  /** Signs and sends one call, and answers with its result and transaction hash. */
  async function write(person, method, args) {
    const client = new contract.Client(reader.spec, {
      ...options,
      publicKey: person.address,
      ...contract.basicNodeSigner(Keypair.fromSecret(person.secret), passphrase),
    });
    const attempt = async () => {
      const call = await client[method](args);
      unwrap(call.result);
      const sent = await call.signAndSend();
      return { result: unwrap(sent.result), hash: sent.sendTransactionResponse.hash };
    };
    // The feed publishes every five minutes. A call that was simulated just before a new
    // rate and sent just after it fails, and works the second time.
    return attempt().catch((error) => {
      if (error instanceof Refusal) throw error;
      return attempt();
    });
  }

  async function submit(person, operations) {
    const builder = new TransactionBuilder(await server.getAccount(person.address), {
      fee: "10000",
      networkPassphrase: passphrase,
    });
    operations.forEach((operation) => builder.addOperation(operation));
    const transaction = builder.setTimeout(60).build();
    transaction.sign(Keypair.fromSecret(person.secret));
    const { hash, status } = await server.sendTransaction(transaction);
    if (status === "ERROR") throw new Error("The test network did not take the transaction.");
    const done = await server.pollTransaction(hash, { attempts: 30, sleepStrategy: () => 1_000 });
    if (done.status !== "SUCCESS")
      throw new Error("The test exchange could not sell that many dollars.");
  }

  return {
    /**
     * Opens a test account that can hold test dollars, with free lumens from the official
     * faucet. `units` of test dollars are bought with those lumens on the test exchange.
     */
    async openAccount(units = 0n) {
      const pair = Keypair.random();
      const person = { address: pair.publicKey(), secret: pair.secret() };
      const response = await fetch(`${network.friendbot}?addr=${person.address}`);
      if (!response.ok) throw new Error("The test faucet is busy. Try again in a moment.");
      const operations = [Operation.changeTrust({ asset: dollar })];
      if (units > 0n) {
        operations.push(
          Operation.pathPaymentStrictReceive({
            sendAsset: Asset.native(),
            sendMax: LUMENS_TO_SPEND,
            destination: person.address,
            destAsset: dollar,
            destAmount: decimal(units),
          }),
        );
      }
      await submit(person, operations);
      return person;
    },

    /** Test dollars in an account, or null when it is gone or cannot hold any. */
    async balance({ address }) {
      const answer = await server.getAssetBalance(address, dollar, passphrase).catch(() => null);
      return answer?.balanceEntry ? BigInt(answer.balanceEntry.amount) : null;
    },

    create: (payee, draft) =>
      write(payee, "create", {
        draft: {
          payee: payee.address,
          payer: draft.payer,
          token_price: draft.tokenPrice,
          home: draft.home,
          home_price: draft.homePrice,
          limit_bps: draft.limitBps,
          due: draft.due,
          note: draft.note,
        },
      }),

    async accept(payer, id, due) {
      const { sequence } = await server.getLatestLedger();
      const seconds = Math.max(0, Number(due) - Date.now() / 1000) + GRACE_SECONDS;
      const live_until = sequence + Math.ceil(seconds / LEDGER_SECONDS);
      return write(payer, "accept", { id, payer: payer.address, live_until });
    },

    pay: (anybody, id) => write(anybody, "pay", { id }),
    cancel: (payee, id) => write(payee, "cancel", { id }),

    rate: (currency) => read("rate", { home: currency }),
    quote: async (id) => camelQuote(await read("quote", { id })),

    async invoice(id) {
      const { token_price, home_price, limit_bps, status, ...rest } = await read("invoice", { id });
      const [receipt] = status.values ?? [];
      return {
        ...rest,
        id,
        tokenPrice: token_price,
        homePrice: home_price,
        limitBps: limit_bps,
        status: status.tag,
        receipt: receipt ? camelQuote(receipt) : null,
      };
    },

    /** The code the network runs and the two addresses it was started with. */
    async deployed() {
      const code = await server.getContractWasmByContractId(network.contract);
      return { code, token: await read("token"), feed: await read("feed") };
    },
  };
}

const camelQuote = ({ amount, home_worth, rate, rate_decimals, at }) => ({
  amount,
  homeWorth: home_worth,
  rate: { value: rate, decimals: rate_decimals },
  at,
});

function unwrap(result) {
  if (typeof result?.isErr !== "function") return result;
  if (result.isErr()) throw new Refusal(result.unwrapErr().message);
  return result.unwrap();
}

const decimal = (units) => `${units / 10_000_000n}.${String(units % 10_000_000n).padStart(7, "0")}`;
