import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, sendAndConfirmTransaction, SystemProgram, Transaction } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { USDC_DECIMALS, USDC_MINT } from "@/lib/chain/config";

/**
 * Devnet faucet: 5,000 test USDC (+0.05 SOL for fees when low) to a wallet.
 * Signs with the test-USDC mint authority, which never leaves the server:
 * FAUCET_KEYPAIR (JSON byte array) in deployments, or the local Solana CLI
 * keypair in development.
 */
const USDC_AMOUNT = 5_000;
const SOL_TOPUP = 0.05;
const COOLDOWN_MS = 10 * 60 * 1000;
const lastDrip = new Map<string, number>();

function faucetKeypair(): Keypair {
  const raw =
    process.env.FAUCET_KEYPAIR ??
    (process.env.NODE_ENV !== "production" ? readFileSync(process.env.FAUCET_KEYPAIR_PATH ?? join(homedir(), ".config/solana/id.json"), "utf8") : null);
  if (!raw) throw new Error("Faucet is not configured");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
}

export async function POST(req: Request) {
  let owner: PublicKey;
  try {
    owner = new PublicKey(((await req.json()) as { owner: string }).owner);
  } catch {
    return Response.json({ error: "Invalid wallet address" }, { status: 400 });
  }
  const key = owner.toBase58();
  const last = lastDrip.get(key) ?? 0;
  if (Date.now() - last < COOLDOWN_MS) {
    return Response.json({ error: "Already sent recently. Try again in a few minutes." }, { status: 429 });
  }
  lastDrip.set(key, Date.now());
  try {
    const payer = faucetKeypair();
    const connection = new Connection(process.env.RPC_URL ?? "https://api.devnet.solana.com", "confirmed");
    let sentSol = false;
    if ((await connection.getBalance(owner)) < 0.02 * LAMPORTS_PER_SOL) {
      await sendAndConfirmTransaction(
        connection,
        new Transaction().add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: owner, lamports: SOL_TOPUP * LAMPORTS_PER_SOL })),
        [payer],
      );
      sentSol = true;
    }
    const ata = await getOrCreateAssociatedTokenAccount(connection, payer, USDC_MINT, owner);
    await mintTo(connection, payer, USDC_MINT, ata.address, payer, BigInt(USDC_AMOUNT) * 10n ** BigInt(USDC_DECIMALS));
    return Response.json({ message: `Sent ${USDC_AMOUNT.toLocaleString("en-US")} test USDC${sentSol ? ` and ${SOL_TOPUP} SOL for fees` : ""}` });
  } catch (e) {
    lastDrip.delete(key);
    return Response.json({ error: (e as Error).message.split("\n")[0] }, { status: 500 });
  }
}
