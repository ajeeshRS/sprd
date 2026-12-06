/**
 * Pyth's sponsored push feeds: price accounts Pyth keeps refreshed on-chain.
 * Free to read (no Hermes API key); the program settles from them directly.
 */
import { Connection, PublicKey } from "@solana/web3.js";

export const PUSH_ORACLE = new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");

/** Same derivation as the program's `pyth::push_feed_address` (shard 0). */
export function pushFeedAddress(feedHex: string): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.alloc(2), Buffer.from(feedHex.replace(/^0x/, ""), "hex")], PUSH_ORACLE)[0];
}

export type PushPrice = { price: number; conf: number; publishTime: number; prevPublishTime: number };

/** Decode a PriceUpdateV2 account (layout documented in the program's pyth.rs). */
export function decodePriceUpdate(data: Buffer): PushPrice {
  const at = (data[40] === 1 ? 41 : 42) + 32;
  const expo = data.readInt32LE(at + 16);
  const scale = 10 ** expo;
  return {
    price: Number(data.readBigInt64LE(at)) * scale,
    conf: Number(data.readBigUInt64LE(at + 8)) * scale,
    publishTime: Number(data.readBigInt64LE(at + 20)),
    prevPublishTime: Number(data.readBigInt64LE(at + 28)),
  };
}

export async function readPushPrice(connection: Connection, feedHex: string): Promise<PushPrice> {
  const acc = await connection.getAccountInfo(pushFeedAddress(feedHex));
  if (!acc) throw new Error(`no push feed account for ${feedHex}`);
  return decodePriceUpdate(acc.data);
}
