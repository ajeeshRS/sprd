import type { Gaussian } from "./dm";
import { formatPrice } from "./format";

/**
 * The crowd's curve in words a non-quant reads in under 3 seconds:
 * the peak is "most likely", ±1 sigma is "2 in 3 chance between".
 */
export function readout(g: Gaussian, tick: number) {
  const p = (v: number) => `$${formatPrice(v, tick)}`;
  return {
    mostLikely: p(g.mu),
    low: p(g.mu - g.sigma),
    high: p(g.mu + g.sigma),
    band: `${p(g.mu - g.sigma)} – ${p(g.mu + g.sigma)}`,
  };
}
