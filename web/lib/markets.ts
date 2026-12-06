import type { Gaussian } from "./dm";
import { assetByFeed, DURATIONS, type Tone } from "./chain/config";
import { feedHex, fromFp } from "./chain/codec";

/** A market as the UI sees it: decoded from the program's `Market` account. */
export type Market = {
  /** Market account address. */
  id: string;
  symbol: string;
  pair: string;
  feedId: string;
  tick: number;
  tone: Tone;
  /** The crowd's current curve. */
  crowd: Gaussian;
  /** The curve the market opened with (fixes the chart window). */
  initial: Gaussian;
  k: number;
  b: number;
  /** Settlement time, unix seconds. */
  expiry: number;
  trades: number;
  status: "open" | "settled";
  /** Settlement price, once settled. */
  outcome: number | null;
  creator: string;
  /** The creator has taken their backing back (after settlement). */
  creatorWithdrawn: boolean;
  vault: string;
  /** "15-min", "Hourly" for keeper rounds; "Custom" otherwise. */
  round: string;
};

/** A trader's move on a market: the curve before and after, and what they posted. */
export type Position = {
  id: string;
  market: string;
  owner: string;
  from: Gaussian;
  to: Gaussian;
  /** Collateral posted, in USDC. */
  collateral: number;
};

type RawMarket = {
  creator: { toBase58(): string };
  marketId: { toString(): string };
  vault: { toBase58(): string };
  decimals: number;
  pythFeedId: number[];
  expiryTs: { toNumber(): number };
  k: unknown;
  b: unknown;
  initialMu: unknown;
  initialSigma: unknown;
  mu: unknown;
  sigma: unknown;
  tradeCount: { toNumber(): number };
  status: object;
  outcome: unknown;
  creatorWithdrawn: boolean;
};

type RawPosition = {
  market: { toBase58(): string };
  owner: { toBase58(): string };
  oldMu: unknown;
  oldSigma: unknown;
  newMu: unknown;
  newSigma: unknown;
  collateral: { toString(): string };
};

const fp = (v: unknown) => fromFp(v as { toString(): string });

/** Keeper ids are expiry * 100 + asset * 10 + duration; anything else is a custom question. */
function roundLabel(marketId: string, expiry: number): string {
  const id = BigInt(marketId);
  if (id / 100n !== BigInt(expiry)) return "Custom";
  return DURATIONS[Number(id % 10n)]?.label ?? "Custom";
}

export function decodeMarket(address: string, m: RawMarket): Market | null {
  const asset = assetByFeed(feedHex(m.pythFeedId));
  if (!asset) return null; // a feed this app doesn't show
  const expiry = m.expiryTs.toNumber();
  const settled = "settled" in m.status;
  return {
    id: address,
    symbol: asset.symbol,
    pair: asset.pair,
    feedId: asset.feedId,
    tick: asset.tick,
    tone: asset.tone,
    crowd: { mu: fp(m.mu), sigma: fp(m.sigma) },
    initial: { mu: fp(m.initialMu), sigma: fp(m.initialSigma) },
    k: fp(m.k),
    b: fp(m.b),
    expiry,
    trades: m.tradeCount.toNumber(),
    status: settled ? "settled" : "open",
    outcome: settled ? fp(m.outcome) : null,
    creator: m.creator.toBase58(),
    creatorWithdrawn: m.creatorWithdrawn,
    vault: m.vault.toBase58(),
    round: roundLabel(m.marketId.toString(), expiry),
  };
}

export function decodePosition(address: string, p: RawPosition, decimals = 6): Position {
  return {
    id: address,
    market: p.market.toBase58(),
    owner: p.owner.toBase58(),
    from: { mu: fp(p.oldMu), sigma: fp(p.oldSigma) },
    to: { mu: fp(p.newMu), sigma: fp(p.newSigma) },
    collateral: Number(p.collateral.toString()) / 10 ** decimals,
  };
}

/**
 * Positions in trade order. Each move starts from the curve the previous one
 * left, so the chain can be rebuilt from the market's opening curve.
 */
export function orderMoves(market: Market, positions: Position[]): Position[] {
  const close = (a: { mu: number; sigma: number }, b: { mu: number; sigma: number }) =>
    Math.abs(a.mu - b.mu) < 1e-9 * Math.max(1, Math.abs(a.mu)) && Math.abs(a.sigma - b.sigma) < 1e-9 * Math.max(1, a.sigma);
  const left = [...positions];
  const out: Position[] = [];
  let at = market.initial;
  while (left.length) {
    const i = left.findIndex((p) => close(p.from, at));
    if (i < 0) break; // a claimed (closed) position broke the chain
    const [p] = left.splice(i, 1);
    out.push(p);
    at = p.to;
  }
  return [...out, ...left];
}

/** Price window the chart shows. Fixed from the opening curve, so it never rescales. */
export function chartWindow(m: Market): [number, number] {
  return [m.initial.mu - 4.5 * m.initial.sigma, m.initial.mu + 4.5 * m.initial.sigma];
}
