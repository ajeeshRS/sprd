/** Simulate the exact (Hermes) settle path on a fresh SOL market and print the program logs. */
import { BN } from "@anchor-lang/core";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { feedBytes, marketPda, scaleFor, toFp } from "./chain";
import { connect, readDeployment } from "./env";
import { updateAt } from "./pyth";

const { payer, connection, wallet, program } = connect();
const dep = readDeployment();
const mint = new PublicKey(dep.collateralMint);
const ata = getAssociatedTokenAddressSync(mint, payer.publicKey);
const feed = dep.feeds[process.argv[2] ?? "SOL"];
const chainNow = async () => (await connection.getBlockTime(await connection.getSlot("confirmed")))!;

const spot = (await updateAt(feed, (await chainNow()) - 5)).parsed.price;
const sigma = spot * 0.003;
const { k, b } = scaleFor(sigma);
const expiry = (await chainNow()) + 25;
const marketId = new BN(Date.now());
const market = marketPda(program.programId, payer.publicKey, marketId);
await program.methods
  .createMarket({ marketId, k: toFp(k), b: toFp(b), mu: toFp(spot), sigma: toFp(sigma), expiryTs: new BN(expiry), pythFeedId: feedBytes(feed) })
  .accounts({ creator: payer.publicKey, collateralMint: mint, creatorToken: ata, tokenProgram: TOKEN_PROGRAM_ID })
  .rpc();
console.log("market", market.toBase58(), "expiry", expiry);
while ((await chainNow()) < expiry + 3) await new Promise((r) => setTimeout(r, 2000));

process.exit(0);
