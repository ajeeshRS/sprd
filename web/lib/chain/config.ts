import { PublicKey } from "@solana/web3.js";
import dep from "./devnet.json";

/**
 * Browser RPC. Public devnet by default; set NEXT_PUBLIC_RPC_URL to a
 * domain-restricted Helius devnet URL for headroom (never an unrestricted key).
 */
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";

export const PROGRAM_ID = new PublicKey(dep.programId);
export const USDC_MINT = new PublicKey(dep.collateralMint);
export const USDC_DECIMALS = dep.decimals;

/** Pyth push oracle: Pyth keeps these price accounts fresh on-chain (no API key). */
export const PUSH_ORACLE = new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");

/** Card colour: one blue family plus ink, so the feed has rhythm without extra hues. */
export type Tone = "brand" | "deep" | "sky" | "ink";

export type Asset = {
  symbol: string;
  /** Full name, for lists ("Solana"). */
  name: string;
  pair: string;
  feedId: string; // 0x-hex
  /** Price step for labels and keyboard nudges. */
  tick: number;
  tone: Tone;
};

// Feeds the app shows. Live prices come from Hermes (via /api/prices); SOL, BTC
// and ETH also have fresh devnet push feeds, the keyless fallback.
export const ASSETS: Asset[] = [
  { symbol: "SOL", name: "Solana", pair: "SOL / USD", feedId: dep.feeds.SOL, tick: 0.01, tone: "brand" },
  { symbol: "BTC", name: "Bitcoin", pair: "BTC / USD", feedId: dep.feeds.BTC, tick: 1, tone: "ink" },
  { symbol: "ETH", name: "Ethereum", pair: "ETH / USD", feedId: dep.feeds.ETH, tick: 0.1, tone: "sky" },
  { symbol: "BNB", name: "BNB", pair: "BNB / USD", feedId: dep.feeds.BNB, tick: 0.1, tone: "deep" },
  { symbol: "XRP", name: "XRP", pair: "XRP / USD", feedId: dep.feeds.XRP, tick: 0.0001, tone: "brand" },
  { symbol: "DOGE", name: "Dogecoin", pair: "DOGE / USD", feedId: dep.feeds.DOGE, tick: 0.00001, tone: "sky" },
  { symbol: "HYPE", name: "Hyperliquid", pair: "HYPE / USD", feedId: dep.feeds.HYPE, tick: 0.01, tone: "ink" },
  { symbol: "PYTH", name: "Pyth Network", pair: "PYTH / USD", feedId: dep.feeds.PYTH, tick: 0.00001, tone: "deep" },
  // US stocks: markets only during the regular session (Pyth publishes them only then).
  { symbol: "TSLA", name: "Tesla", pair: "TSLA / USD", feedId: dep.feeds.TSLA, tick: 0.01, tone: "brand" },
  { symbol: "QQQ", name: "Nasdaq 100 (QQQ)", pair: "QQQ / USD", feedId: dep.feeds.QQQ, tick: 0.01, tone: "sky" },
];

/** Symbols that only trade during US market hours. */
export const US_EQUITIES = new Set(["TSLA", "QQQ"]);

export function assetByFeed(feedHex: string): Asset | undefined {
  const h = feedHex.toLowerCase();
  return ASSETS.find((a) => a.feedId.toLowerCase() === h);
}

/** Round lengths the keeper runs; decoded from its deterministic market ids. */
export const DURATIONS = [
  { label: "15-min", secs: 15 * 60 },
  { label: "Hourly", secs: 60 * 60 },
  { label: "Daily close", secs: 0 },
];
