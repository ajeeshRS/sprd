/** Settle an expired market with a FULLY verified Hermes update (Wormhole verify_encoded_vaa path). */
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import { PublicKey } from "@solana/web3.js";
import { fromFp } from "./chain";
import { connect } from "./env";
import { updateAt } from "./pyth";

const { connection, wallet, program } = connect();
const market = new PublicKey(process.argv[2]);
const m = await program.account.market.fetch(market);
const feed = "0x" + Buffer.from(m.pythFeedId as number[]).toString("hex");
const expiry = m.expiryTs.toNumber();
const { data, parsed } = await updateAt(feed, expiry);
console.log(`update: prev ${parsed.prevPublishTime} < ${expiry} <= ${parsed.publishTime} at $${parsed.price}`);

const receiver = new PythSolanaReceiver({ connection, wallet: wallet as never });
const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true });
await builder.addPostPriceUpdates(data); // full verification
await builder.addPriceConsumerInstructions(async (get) => [
  { instruction: await program.methods.settle().accounts({ market, priceUpdate: get(feed) }).instruction(), signers: [] },
]);
const txs = await builder.buildVersionedTransactions({ computeUnitPriceMicroLamports: 50_000 });
console.log(`${txs.length} transaction(s)`);
const sigs = await receiver.provider.sendAll(txs, { skipPreflight: false });
console.log("sent", sigs.map((s) => s.slice(0, 10)).join(" "));
const after = await program.account.market.fetch(market);
console.log("status", JSON.stringify(after.status), "outcome $" + fromFp(after.outcome));
process.exit(0);
