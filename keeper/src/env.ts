import { AnchorProvider, Program, Wallet } from "@anchor-lang/core";
import { Connection, Keypair } from "@solana/web3.js";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import idl from "./idl/range_market.json" with { type: "json" };
import type { RangeMarket } from "./idl/range_market";

const here = dirname(fileURLToPath(import.meta.url));
export const DEPLOYMENT_FILE = join(here, "../../deployments/devnet.json");

/** RPC: set RPC_URL (e.g. a Helius devnet URL) to avoid public rate limits. Never commit it. */
export const RPC_URL = process.env.RPC_URL ?? "https://api.devnet.solana.com";
export const HERMES_URL = process.env.HERMES_URL ?? "https://hermes.pyth.network";

/**
 * The keeper wallet. Hosted (Railway), the secret key comes from KEYPAIR_JSON (the JSON
 * byte array a Solana keypair file holds), set as a secret in the host, never in the repo.
 * Locally it falls back to a keypair file: KEYPAIR, else the Solana CLI default.
 */
export function loadKeypair(path = process.env.KEYPAIR ?? join(homedir(), ".config/solana/id.json")): Keypair {
  const raw = process.env.KEYPAIR_JSON ?? readFileSync(path, "utf8");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
}

export function connect() {
  const payer = loadKeypair();
  const connection = new Connection(RPC_URL, "confirmed");
  const wallet = new Wallet(payer);
  const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
  const program = new Program<RangeMarket>(idl as RangeMarket, provider);
  return { payer, connection, wallet, provider, program };
}

export type Deployment = {
  cluster: "devnet";
  programId: string;
  collateralMint: string;
  decimals: number;
  /** Pyth feed ids (hex, 0x-prefixed) by symbol. */
  feeds: Record<string, string>;
};

export function readDeployment(): Deployment {
  if (!existsSync(DEPLOYMENT_FILE)) throw new Error("No deployments/devnet.json. Run `npm run setup` first.");
  return JSON.parse(readFileSync(DEPLOYMENT_FILE, "utf8"));
}

export function writeDeployment(d: Deployment) {
  writeFileSync(DEPLOYMENT_FILE, JSON.stringify(d, null, 2) + "\n");
}
