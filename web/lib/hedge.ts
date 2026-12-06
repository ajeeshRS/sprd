import { collateral, minSigma, normalPdf, payout, type Gaussian } from "./dm";
import type { Market } from "./markets";

/**
 * Hedging a perp with a distribution-market trade.
 *
 * A perp's P&L at the close is a straight line in the closing price. A Spread trade
 * pays g(x) - f(x): moving the crowd's curve toward where the perp loses makes the
 * trade pay there and cost a little elsewhere. We pick the curve g that makes the
 * combined P&L swing least across outcomes, weighted by the crowd's own odds
 * (minimum variance), within a spending cap.
 *
 * Note what this covers: the price at the market's close. A perp can be liquidated by
 * a wick before then; that path isn't covered, and the UI says so.
 */

export type PerpPosition = {
  symbol: string;
  /** Signed size in the asset's units: positive long, negative short. */
  size: number;
  entry: number;
  /** The perp venue's mark price now. */
  mark: number;
  /** Unrealised P&L now, USDC. */
  pnl: number;
  liquidation: number | null;
};

/**
 * The perp's P&L if the market closes at x. The perp venue and Pyth can quote slightly
 * different prices, so moves are applied as percentages from our spot: a 1% move here
 * is a 1% move on the perp. Past the liquidation price the loss stops growing (the
 * position is gone).
 */
export function perpPnlAt(p: PerpPosition, spot: number) {
  const ratio = spot / p.mark;
  const liqX = p.liquidation !== null ? p.liquidation * ratio : null;
  const raw = (x: number) => p.pnl + p.size * p.mark * (x / spot - 1);
  return (x: number) => {
    if (liqX !== null && ((p.size > 0 && x < liqX) || (p.size < 0 && x > liqX))) return raw(liqX);
    return raw(x);
  };
}

export type Hedge = {
  target: Gaussian;
  /** What the trade posts: its maximum loss. */
  cost: number;
  /** Standard deviation of P&L at the close, without and with the hedge. */
  swingBefore: number;
  swingAfter: number;
  /**
   * A bad close for this position, two crowd-widths against it: the perp's further loss
   * from here (losses already taken don't count: no hedge can undo them), the same with
   * the hedge, and the share of that loss the hedge pays back.
   */
  stress: { at: number; perp: number; hedged: number; cover: number };
};

/** The hedge covers so little of the bad case that the position is too big for this pool. */
export const TOO_BIG_COVER = 0.15;

/**
 * The largest position (USD notional, same direction and leverage) whose full hedge on
 * this market still covers at least `aim` of the bad case: a bisection on position size
 * (about ten hedge searches; only run when a position is too big).
 */
export function comfortableSize(m: Market, p: PerpPosition, spot: number, aim = 0.25): number {
  const notional = Math.abs(p.size * p.mark);
  const coverAt = (n: number) => {
    const h = bestHedge(m, { ...p, size: (p.size / notional) * n, pnl: 0 }, spot);
    return h ? h.stress.cover : 0;
  };
  // Tiny positions don't get a hedge at all, so start from the first size that does.
  let lo = [500, 2000, 10000].find((n) => n < notional && coverAt(n) >= aim);
  if (lo === undefined) return 0;
  let hi = notional;
  for (let i = 0; i < 10; i++) {
    const mid = Math.sqrt(lo * hi);
    if (coverAt(mid) >= aim) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Points across the crowd's curve (±3.5 widths) with normalised weights. */
function grid(crowd: Gaussian, n = 61) {
  const xs: number[] = [];
  const ws: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = crowd.mu + crowd.sigma * (-3.5 + (7 * i) / (n - 1));
    xs.push(x);
    ws.push(normalPdf(x, crowd));
  }
  const total = ws.reduce((a, b) => a + b, 0);
  return { xs, ws: ws.map((w) => w / total) };
}

function stdev(values: number[], ws: number[]) {
  let mean = 0;
  for (let i = 0; i < values.length; i++) mean += ws[i] * values[i];
  let v = 0;
  for (let i = 0; i < values.length; i++) v += ws[i] * (values[i] - mean) ** 2;
  return Math.sqrt(v);
}

// Candidate shifts (in crowd widths, log-spaced: small positions need small moves) and
// widths (as a multiple of the crowd's).
const STEPS = [0, 0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.065, 0.08, 0.1, 0.125, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.65, 0.8, 1, 1.25, 1.6, 2, 2.5, 3];
const SHIFTS = [...new Set([...STEPS, ...STEPS.map((d) => -d)])];
const WIDTHS = Array.from({ length: 38 }, (_, i) => Math.round((0.35 + i * 0.05) * 100) / 100);

// The grid search takes ~10ms; dragging the strength slider re-renders every frame, so
// keep the last few answers by their inputs (the price only moves every few seconds).
const cache = new Map<string, Hedge | null>();

/** The minimum-variance hedge for `p` on market `m`. Null if no trade lowers the risk. */
export function bestHedge(m: Market, p: PerpPosition, spot: number): Hedge | null {
  const key = [m.id, m.crowd.mu, m.crowd.sigma, m.k, m.b, p.size, p.mark, p.pnl, p.liquidation, spot].join("|");
  if (cache.has(key)) return cache.get(key)!;
  const h = searchHedge(m, p, spot);
  if (cache.size > 24) cache.delete(cache.keys().next().value!);
  cache.set(key, h);
  return h;
}

function searchHedge(m: Market, p: PerpPosition, spot: number): Hedge | null {
  const { crowd, k, b } = m;
  const floor = minSigma(k, b) * 1.001;
  const perp = perpPnlAt(p, spot);
  const { xs, ws } = grid(crowd);
  const base = xs.map(perp);
  const swingBefore = stdev(base, ws);

  let best: { g: Gaussian; swing: number } | null = null;
  for (const d of SHIFTS) {
    for (const w of WIDTHS) {
      if (d === 0 && w === 1) continue;
      const g = { mu: crowd.mu + d * crowd.sigma, sigma: crowd.sigma * w };
      if (g.sigma < floor) continue;
      const swing = stdev(
        xs.map((x, i) => base[i] + payout(x, crowd, g, k)),
        ws,
      );
      if (!best || swing < best.swing) best = { g, swing };
    }
  }
  if (!best || best.swing >= swingBefore * 0.995) return null;
  return evaluate(m, p, spot, best.g);
}

/**
 * A lighter version of a hedge: `strength` of the way from the crowd's curve to the
 * best hedge's (1 = the full hedge). Lighter costs less and covers less.
 */
export function scaleHedge(m: Market, p: PerpPosition, spot: number, full: Hedge, strength: number): Hedge {
  if (strength >= 1) return full;
  const { crowd } = m;
  const floor = minSigma(m.k, m.b) * 1.001;
  const g = {
    mu: crowd.mu + (full.target.mu - crowd.mu) * strength,
    sigma: Math.max(floor, crowd.sigma + (full.target.sigma - crowd.sigma) * strength),
  };
  return evaluate(m, p, spot, g);
}

/** Cost, swing and a bad-close example for hedging `p` by trading the market to `g`. */
function evaluate(m: Market, p: PerpPosition, spot: number, g: Gaussian): Hedge {
  const { crowd, k } = m;
  const perp = perpPnlAt(p, spot);
  const { xs, ws } = grid(crowd);
  const base = xs.map(perp);
  const dir = p.size > 0 ? -1 : 1; // the side the perp loses on
  const at = crowd.mu + dir * 2 * crowd.sigma;
  return {
    target: g,
    cost: collateral(crowd, g, k),
    swingBefore: stdev(base, ws),
    swingAfter: stdev(
      xs.map((x, i) => base[i] + payout(x, crowd, g, k)),
      ws,
    ),
    stress: (() => {
      const loss = perp(at) - perp(spot);
      const pays = payout(at, crowd, g, k);
      return { at, perp: loss, hedged: loss + pays, cover: loss < 0 ? Math.max(0, pays) / -loss : 0 };
    })(),
  };
}

/**
 * A position to try when you don't hold one on Phoenix: opened now at our spot, with
 * an approximate liquidation price for the leverage (90% of the margin lost).
 */
export function samplePosition(symbol: string, spot: number, notional: number, leverage: number, long: boolean): PerpPosition {
  const move = (1 / leverage) * 0.9;
  return {
    symbol,
    size: ((long ? 1 : -1) * notional) / spot,
    entry: spot,
    mark: spot,
    pnl: 0,
    liquidation: spot * (long ? 1 - move : 1 + move),
  };
}
