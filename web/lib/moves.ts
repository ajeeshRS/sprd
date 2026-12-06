import { collateral, maxProfit, minSigma, type Gaussian } from "./dm";
import type { Market, Position } from "./markets";

export type MoveKind = "higher" | "lower" | "calm" | "wild";

export const MOVES: { kind: MoveKind; label: string; hint: string }[] = [
  { kind: "higher", label: "Higher", hint: "ends above the crowd" },
  { kind: "lower", label: "Lower", hint: "ends below the crowd" },
  { kind: "calm", label: "Calm", hint: "barely moves" },
  { kind: "wild", label: "Wild", hint: "big move, either way" },
];

const floorOf = (m: Market) => minSigma(m.k, m.b) * 1.001;

/** The curve a one-tap move trades the market to. */
export function moveTarget(m: Market, kind: MoveKind): Gaussian {
  const { mu, sigma } = m.crowd;
  switch (kind) {
    case "higher":
      return { mu: mu + 0.5 * sigma, sigma };
    case "lower":
      return { mu: mu - 0.5 * sigma, sigma };
    case "calm":
      return { mu, sigma: Math.max(floorOf(m), sigma * 0.6) };
    case "wild":
      return { mu, sigma: sigma * 1.6 };
  }
}

/** Agree: take the market to the same curve they picked. */
export const agreeTarget = (p: Position): Gaussian => p.to;

/** Disagree: the mirror of their move, applied to the crowd as it is now. */
export function disagreeTarget(m: Market, p: Position): Gaussian {
  return {
    mu: m.crowd.mu - (p.to.mu - p.from.mu),
    sigma: Math.max(floorOf(m), (m.crowd.sigma * p.from.sigma) / p.to.sigma),
  };
}

export type Quote = {
  target: Gaussian;
  /** What you post: your maximum loss, in USDC. */
  cost: number;
  /** Best-case profit on top of getting the cost back. */
  best: number;
  /** Where the best case happens. */
  bestAt: number;
  /** False when the move would do nothing or break the width floor. */
  valid: boolean;
};

export function quote(m: Market, target: Gaussian): Quote {
  const noop = Math.abs(target.mu - m.crowd.mu) < 1e-12 && Math.abs(target.sigma - m.crowd.sigma) < 1e-12;
  const valid = !noop && target.sigma >= minSigma(m.k, m.b) && m.status === "open";
  const best = maxProfit(m.crowd, target, m.k);
  return { target, cost: collateral(m.crowd, target, m.k), best: best.v, bestAt: best.x, valid };
}

/** How a move reads in the tape: Higher/Lower by where the centre went, Calm/Wild by width. */
export function describeMove(p: Position): MoveKind {
  const dMu = (p.to.mu - p.from.mu) / p.from.sigma;
  const dS = Math.log(p.to.sigma / p.from.sigma);
  if (Math.abs(dMu) >= Math.abs(dS)) return dMu >= 0 ? "higher" : "lower";
  return dS < 0 ? "calm" : "wild";
}
