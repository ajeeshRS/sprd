/**
 * End-to-end on devnet with a real Pyth price and no API key: create a SOL
 * market expiring in ~45s, trade it, wait for Pyth's push feed to publish the
 * first price after expiry, settle from that account, claim, withdraw backing.
 */
import { BN } from "@anchor-lang/core";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { feedBytes, fromFp, marketPda, scaleFor, toFp, U64_MAX } from "./chain";
import { connect, readDeployment } from "./env";
import { pushFeedAddress, readPushPrice } from "./pushfeed";

const PUSH_WINDOW_SECS = 90; // program: settle::PUSH_WINDOW_SECS

const { payer, connection, program } = connect();
const dep = readDeployment();
const mint = new PublicKey(dep.collateralMint);
const feed = dep.feeds.SOL;
const ata = getAssociatedTokenAddressSync(mint, payer.publicKey);
const balance = async () => Number((await connection.getTokenAccountBalance(ata)).value.uiAmount);
const chainNow = async () => (await connection.getBlockTime(await connection.getSlot("confirmed")))!;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const spot = await readPushPrice(connection, feed);
console.log(`SOL/USD from Pyth push feed: $${spot.price.toFixed(4)} (published ${(await chainNow()) - spot.publishTime}s ago)`);

const sigma = spot.price * 0.004;
const { k, b } = scaleFor(sigma);
const expiry = (await chainNow()) + 45;
const marketId = new BN(Date.now());
const market = marketPda(program.programId, payer.publicKey, marketId);
const before = await balance();

console.log(`1/5 create_market  N(${spot.price.toFixed(3)}, ${sigma.toFixed(4)})  k=${k.toFixed(2)} b=${b.toFixed(2)}  expiry ${expiry}`);
console.log("   ", await program.methods
  .createMarket({ marketId, k: toFp(k), b: toFp(b), mu: toFp(spot.price), sigma: toFp(sigma), expiryTs: new BN(expiry), pythFeedId: feedBytes(feed) })
  .accounts({ creator: payer.publicKey, collateralMint: mint, creatorToken: ata, tokenProgram: TOKEN_PROGRAM_ID })
  .rpc());

const newMu = spot.price + 0.3 * sigma;
const newSigma = 0.5 * sigma;
console.log(`2/5 trade -> N(${newMu.toFixed(3)}, ${newSigma.toFixed(4)})`);
const tradeSig = await program.methods
  .trade({ nonce: new BN(1), newMu: toFp(newMu), newSigma: toFp(newSigma), maxCollateral: U64_MAX })
  .accounts({ trader: payer.publicKey, market, traderToken: ata, tokenProgram: TOKEN_PROGRAM_ID })
  .rpc();
const pos = (await program.account.position.all([{ memcmp: { offset: 8, bytes: market.toBase58() } }]))[0];
console.log("   ", tradeSig, `collateral ${pos.account.collateral.toNumber() / 1e6} USDC`);

process.stdout.write("3/5 waiting for the first Pyth push after expiry");
let p = await readPushPrice(connection, feed);
while (p.publishTime < expiry) {
  process.stdout.write(".");
  await sleep(3000);
  p = await readPushPrice(connection, feed);
}
console.log(`\n    push published ${p.publishTime - expiry}s after expiry at $${p.price.toFixed(4)}`);
if (p.publishTime > expiry + PUSH_WINDOW_SECS) throw new Error("missed the push window (would need the 1h rescue)");
while ((await chainNow()) < p.publishTime) await sleep(1000);

console.log("4/5 settle from Pyth's canonical push-feed account", pushFeedAddress(feed).toBase58());
console.log("   ", await program.methods.settle().accounts({ market, priceUpdate: pushFeedAddress(feed) }).rpc());
const m = await program.account.market.fetch(market);
console.log(`    status ${JSON.stringify(m.status)}, outcome $${fromFp(m.outcome).toFixed(4)}`);

console.log("5/5 claim + withdraw_backing");
console.log("   ", await program.methods
  .claim()
  .accounts({ owner: payer.publicKey, position: pos.publicKey, ownerToken: ata, tokenProgram: TOKEN_PROGRAM_ID } as never)
  .rpc());
console.log("   ", await program.methods
  .withdrawBacking()
  .accounts({ market, creatorToken: ata, tokenProgram: TOKEN_PROGRAM_ID } as never)
  .rpc());

const after = await balance();
console.log(`done. keeper USDC ${before} -> ${after} (creator and trader are the same wallet: nets to ~0 minus rounding)`);

process.exit(0); // the websocket the connection opened would keep node alive
