import { DURATIONS } from "./chain/config";
import type { Market } from "./markets";

const YEAR = 365 * 24 * 3600;

/** How long the market's round runs (its curve's width is for that horizon); null for custom markets. */
export const horizonOf = (m: Market) => DURATIONS.find((d) => d.label === m.round)?.secs || null;

/**
 * The crowd's forecast as numbers: the expected move by the close (one width, as a share
 * of the price) and the annualised volatility it implies (move scaled by √(year / horizon)).
 */
export function implied(m: Market): { move: number; annual: number | null } {
  const move = m.crowd.sigma / m.crowd.mu;
  const h = horizonOf(m);
  return { move, annual: h ? move * Math.sqrt(YEAR / h) : null };
}
