import { HermesClient } from "@pythnetwork/hermes-client";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import type { Wallet } from "@anchor-lang/core";
import type { Connection, TransactionInstruction } from "@solana/web3.js";
import { HERMES_URL } from "./env";

/** Hermes needs a Pyth API key since the Aug 2026 Pyth Core upgrade (PYTH_API_KEY in keeper/.env). */
export const HAS_KEY = Boolean(process.env.PYTH_API_KEY);
export const hermes = new HermesClient(HERMES_URL, { accessToken: process.env.PYTH_API_KEY, timeout: 10_000 });

export type Parsed = { price: number; conf: number; publishTime: number; prevPublishTime: number };

function parse(p: { price: { price: string; conf: string; expo: number; publish_time: number }; metadata?: { prev_publish_time?: number } }): Parsed {
  const scale = 10 ** p.price.expo;
  return {
    price: Number(p.price.price) * scale,
    conf: Number(p.price.conf) * scale,
    publishTime: p.price.publish_time,
    prevPublishTime: p.metadata?.prev_publish_time ?? -1,
  };
}

export async function latestPrice(feed: string): Promise<Parsed> {
  const u = await hermes.getLatestPriceUpdates([feed], { parsed: true });
  return parse(u.parsed![0] as never);
}

/**
 * The signed update that settles a market expiring at `t`: Pyth's unique update
 * with prev_publish_time < t <= publish_time (what `settle` requires).
 */
export async function updateAt(feed: string, t: number): Promise<{ data: string[]; parsed: Parsed }> {
  const u = await hermes.getPriceUpdatesAtTimestamp(t, [feed], { encoding: "base64", parsed: true });
  return { data: u.binary.data, parsed: parse(u.parsed![0] as never) };
}

/**
 * Post a fully verified Pyth update and run `build` with its account, in as few
 * transactions as Pyth's builder can manage (2 today).
 */
export async function withPriceUpdate(
  connection: Connection,
  wallet: Wallet,
  feed: string,
  data: string[],
  build: (priceUpdate: import("@solana/web3.js").PublicKey) => Promise<TransactionInstruction[]>,
): Promise<string[]> {
  const receiver = new PythSolanaReceiver({ connection, wallet: wallet as never });
  const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true });
  // Fully verified (Wormhole verify_encoded_vaa, 2 transactions). Since the Aug 2026 Pyth Core
  // upgrade, Hermes updates carry only 3 guardian signatures, so a partially verified post
  // (1 transaction) falls under the program's 5-signature minimum for partial updates.
  await builder.addPostPriceUpdates(data);
  await builder.addPriceConsumerInstructions(async (getPriceUpdateAccount) => {
    const ixs = await build(getPriceUpdateAccount(feed));
    return ixs.map((instruction) => ({ instruction, signers: [] }));
  });
  const txs = await builder.buildVersionedTransactions({ computeUnitPriceMicroLamports: 50_000 });
  return receiver.provider.sendAll(txs, { skipPreflight: false });
}
