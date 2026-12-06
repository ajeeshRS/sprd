/** What verification level does a Hermes update get when posted on devnet? (simulated, nothing sent) */
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import { PublicKey } from "@solana/web3.js";
import { connect } from "./env";
import { updateAt } from "./pyth";

const { connection, wallet } = connect();
const feed = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
const t = Math.floor(Date.now() / 1000) - 60;
const { data } = await updateAt(feed, t);

// How many guardian signatures does the VAA inside the update carry?
const raw = Buffer.from(data[0], "base64");
// Accumulator update: "PNAU" | major | minor | trailing len | trailing | proof type | vaa len (u16 BE) | vaa
let at = 4 + 1 + 1;
const trailing = raw[at];
at += 1 + trailing + 1;
const vaaLen = raw.readUInt16BE(at);
const vaa = raw.subarray(at + 2, at + 2 + vaaLen);
console.log(`VAA version ${vaa[0]}, guardian set ${vaa.readUInt32BE(1)}, signatures in VAA: ${vaa[5]}`);

let priceUpdate: PublicKey | null = null;
const receiver = new PythSolanaReceiver({ connection, wallet: wallet as never });
const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: false });
await builder.addPostPartiallyVerifiedPriceUpdates(data);
await builder.addPriceConsumerInstructions(async (get) => {
  priceUpdate = get(feed);
  return [];
});
const [{ tx, signers }] = await builder.buildVersionedTransactions({});
tx.sign(signers);
const signed = await wallet.signTransaction(tx);
const sim = await connection.simulateTransaction(signed, { sigVerify: false, accounts: { addresses: [priceUpdate!.toBase58()], encoding: "base64" } });
const acc = sim.value.accounts?.[0];
const d = acc ? Buffer.from(acc.data[0], "base64") : null;
console.log("sim err", JSON.stringify(sim.value.err), "| verification:", d ? (d[40] === 1 ? "Full" : `Partial(${d[41]} signatures)`) : "n/a");
process.exit(0);
