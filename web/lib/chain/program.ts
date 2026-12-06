import { AnchorProvider, Program } from "@anchor-lang/core";
import { Keypair, type Connection, type PublicKey, type Transaction, type VersionedTransaction } from "@solana/web3.js";
import idl from "./idl/range_market.json";
import type { RangeMarket } from "./idl/range_market";

// Reads and instruction building only; signing goes through the wallet adapter.
const readOnlyWallet = {
  publicKey: Keypair.generate().publicKey as PublicKey,
  signTransaction: async <T extends Transaction | VersionedTransaction>(t: T) => t,
  signAllTransactions: async <T extends Transaction | VersionedTransaction>(t: T[]) => t,
};

const cache = new WeakMap<Connection, Program<RangeMarket>>();

export function programFor(connection: Connection): Program<RangeMarket> {
  let p = cache.get(connection);
  if (!p) {
    p = new Program<RangeMarket>(idl as RangeMarket, new AnchorProvider(connection, readOnlyWallet, { commitment: "confirmed" }));
    cache.set(connection, p);
  }
  return p;
}
