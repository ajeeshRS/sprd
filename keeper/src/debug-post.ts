/** Why does posting a Hermes update on devnet fail? Simulate each built transaction and print logs. */
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import { connect } from "./env";
import { updateAt } from "./pyth";

const { connection, wallet } = connect();
const feed = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d"; // SOL
const t = Math.floor(Date.now() / 1000) - 60;
const { data, parsed } = await updateAt(feed, t);
console.log(`update for ${t}: $${parsed.price} publish ${parsed.publishTime}, ${data[0].length} b64 chars`);

const receiver = new PythSolanaReceiver({ connection, wallet: wallet as never });
console.log("receiver program", receiver.receiver.programId.toBase58(), "wormhole", receiver.wormhole.programId.toBase58());
const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: false });
await builder.addPostPartiallyVerifiedPriceUpdates(data);
const txs = await builder.buildVersionedTransactions({ computeUnitPriceMicroLamports: 50_000 });
console.log(`${txs.length} transaction(s)`);
for (const [i, { tx, signers }] of txs.entries()) {
  tx.sign(signers);
  const signed = await wallet.signTransaction(tx);
  const sim = await connection.simulateTransaction(signed, { sigVerify: false });
  console.log(`tx ${i}: err=${JSON.stringify(sim.value.err)}`);
  for (const l of (sim.value.logs ?? []).slice(-14)) console.log("   ", l);
}
process.exit(0);
