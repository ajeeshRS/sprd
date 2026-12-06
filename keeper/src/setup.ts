/**
 * One-time devnet setup: a test-USDC mint (6 decimals, keeper wallet is mint
 * authority), the keeper's token account funded, and deployments/devnet.json.
 * Safe to re-run: reuses the mint recorded in deployments/devnet.json.
 */
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { existsSync } from "node:fs";
import { connect, DEPLOYMENT_FILE, readDeployment, writeDeployment, type Deployment } from "./env";

// Pyth price feed ids (same on every chain). Checked against Hermes in smoke.ts.
const FEEDS = {
  SOL: "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  BTC: "0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
  ETH: "0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
};

const { payer, connection, program } = connect();

let mint: PublicKey;
if (existsSync(DEPLOYMENT_FILE)) {
  mint = new PublicKey(readDeployment().collateralMint);
  console.log("reusing test USDC mint", mint.toBase58());
} else {
  mint = await createMint(connection, payer, payer.publicKey, null, 6);
  console.log("created test USDC mint", mint.toBase58());
}

const ata = await getOrCreateAssociatedTokenAccount(connection, payer, mint, payer.publicKey);
await mintTo(connection, payer, mint, ata.address, payer, 1_000_000n * 1_000_000n);
console.log("keeper token account", ata.address.toBase58(), "funded with 1,000,000 test USDC");

const d: Deployment = {
  cluster: "devnet",
  programId: program.programId.toBase58(),
  collateralMint: mint.toBase58(),
  decimals: 6,
  feeds: FEEDS,
};
writeDeployment(d);
console.log("wrote", DEPLOYMENT_FILE);
