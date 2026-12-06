import { Connection, PublicKey } from "@solana/web3.js";
import { decodeMarket, type Market } from "../markets";
import { RPC_URL } from "./config";
import { programFor } from "./program";

/**
 * Solana Actions (Blinks) plumbing shared by the action routes: the CORS headers the
 * spec requires, the devnet chain id, and a server-side market read.
 */
export const DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";

export const ACTION_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": DEVNET,
  "Content-Type": "application/json",
};

export const actionJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: ACTION_HEADERS });
export const actionError = (message: string, status = 400) => actionJson({ message }, status);

let connection: Connection | null = null;
export function serverConnection(): Connection {
  connection ??= new Connection(process.env.RPC_URL ?? RPC_URL, "confirmed");
  return connection;
}

export async function readMarket(address: string): Promise<Market | null> {
  try {
    const acc = await programFor(serverConnection()).account.market.fetch(new PublicKey(address));
    return decodeMarket(address, acc as never);
  } catch {
    return null;
  }
}
