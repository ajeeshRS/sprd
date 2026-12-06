/**
 * Distribution-market math in f64, for the UI preview.
 *
 * Mirrors reference/dm_reference.py. The chain is the source of truth for what a
 * trade costs (onchain/crates/dm-math, which charges a guaranteed upper bound);
 * these values are for drawing and for the live quote while the user drags.
 */

export type Gaussian = { mu: number; sigma: number };

const SQRT_PI = Math.sqrt(Math.PI);
const SQRT_2PI = Math.sqrt(2 * Math.PI);

/** Abramowitz & Stegun 7.1.26: |error| < 1.5e-7, plenty for display. */
export function erf(x: number): number {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t *
      Math.exp(-a * a);
  return s * y;
}

export function normalPdf(x: number, { mu, sigma }: Gaussian): number {
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * SQRT_2PI);
}

export function normalCdf(x: number, { mu, sigma }: Gaussian): number {
  return 0.5 * (1 + erf((x - mu) / (sigma * Math.SQRT2)));
}

/** Scale so that ||lam * N(mu, sigma)||_2 = k. */
export function lam(k: number, sigma: number): number {
  return k * Math.sqrt(2 * sigma * SQRT_PI);
}

/** The market curve f(x) = lam * N(mu, sigma)(x). */
export function curve(x: number, g: Gaussian, k: number): number {
  return lam(k, g.sigma) * normalPdf(x, g);
}

export function peak(sigma: number, k: number): number {
  return lam(k, sigma) / (sigma * SQRT_2PI);
}

/** Solvency floor on width: sigma >= k^2 / (b^2 sqrt(pi)). */
export function minSigma(k: number, b: number): number {
  return (k * k) / (b * b * SQRT_PI);
}

/** What a position pays (or costs) if the outcome is x: g(x) - f(x). */
export function payout(x: number, from: Gaussian, to: Gaussian, k: number): number {
  return curve(x, to, k) - curve(x, from, k);
}

/** max over x of (a(x) - b(x)), coarse grid then golden-section refinement. */
function maxDiff(a: Gaussian, b: Gaussian, k: number): { x: number; v: number } {
  const span = 8 * Math.max(a.sigma, b.sigma);
  const lo = Math.min(a.mu, b.mu) - span;
  const hi = Math.max(a.mu, b.mu) + span;
  const steps = 600;
  const step = (hi - lo) / steps;
  const d = (x: number) => curve(x, a, k) - curve(x, b, k);
  let bestX = lo;
  let bestV = -Infinity;
  for (let i = 0; i <= steps; i++) {
    const x = lo + i * step;
    const v = d(x);
    if (v > bestV) {
      bestV = v;
      bestX = x;
    }
  }
  let l = bestX - step;
  let r = bestX + step;
  const gr = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 40; i++) {
    const x1 = r - gr * (r - l);
    const x2 = l + gr * (r - l);
    if (d(x1) > d(x2)) r = x2;
    else l = x1;
  }
  const x = (l + r) / 2;
  return { x, v: d(x) };
}

/** Worst-case loss of moving the market from `from` to `to`: max(f - g). */
export function collateral(from: Gaussian, to: Gaussian, k: number): number {
  return Math.max(0, maxDiff(from, to, k).v);
}

/** Best case: max(g - f), and where it happens. */
export function maxProfit(from: Gaussian, to: Gaussian, k: number): { x: number; v: number } {
  const m = maxDiff(to, from, k);
  return { x: m.x, v: Math.max(0, m.v) };
}

/** A profitable stretch of outcomes; `open*` marks a side that runs past the window. */
export type Zone = { lo: number; hi: number; openLo: boolean; openHi: boolean };

/**
 * Where the position is in profit (g > f) within `window`. Two Gaussians cross
 * at most twice, so this is one interval (narrower curve), one or two tails
 * (wider curve), or a half-line (equal widths, shifted).
 */
export function profitZones(from: Gaussian, to: Gaussian, k: number, [a, b]: [number, number]): Zone[] {
  const d = (x: number) => payout(x, from, to, k);
  const n = 400;
  const zones: Zone[] = [];
  let start: number | null = null;
  const refine = (x0: number, x1: number) => {
    // root of d between x0 and x1 (sign change), by bisection
    let l = x0;
    let r = x1;
    const sl = d(l) > 0;
    for (let i = 0; i < 40; i++) {
      const m = (l + r) / 2;
      if (d(m) > 0 === sl) l = m;
      else r = m;
    }
    return (l + r) / 2;
  };
  let prevX = a;
  let prevIn = d(a) > 0;
  if (prevIn) start = a;
  for (let i = 1; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    const inside = d(x) > 0;
    if (inside && !prevIn) start = refine(prevX, x);
    if (!inside && prevIn && start !== null) {
      zones.push({ lo: start, hi: refine(prevX, x), openLo: start === a, openHi: false });
      start = null;
    }
    prevX = x;
    prevIn = inside;
  }
  if (start !== null) zones.push({ lo: start, hi: b, openLo: start === a, openHi: true });
  return zones;
}

/** Handles [lo, hi] -> curve: centred, the range is +/- 1 sigma, floored. */
export function rangeToCurve(lo: number, hi: number, k: number, b: number): Gaussian {
  return { mu: (lo + hi) / 2, sigma: Math.max((hi - lo) / 2, minSigma(k, b)) };
}

/** Market-implied probability that the outcome lands in [lo, hi]. */
export function rangeProbability(lo: number, hi: number, g: Gaussian): number {
  return normalCdf(hi, g) - normalCdf(lo, g);
}

/** Smallest symmetric range around the mean holding `p` of the mass (for "80% of the crowd"). */
export function centralInterval(g: Gaussian, p: number): [number, number] {
  // z for two-sided p via bisection on the cdf: cheap and dependency-free.
  let lo = 0;
  let hi = 8;
  for (let i = 0; i < 50; i++) {
    const z = (lo + hi) / 2;
    if (erf(z / Math.SQRT2) < p) lo = z;
    else hi = z;
  }
  const z = (lo + hi) / 2;
  return [g.mu - z * g.sigma, g.mu + z * g.sigma];
}
