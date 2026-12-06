/** Price with as many decimals as the market's tick needs. */
export function formatPrice(x: number, tick: number): string {
  const decimals = tick >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(tick) - 1e-9));
  return x.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Profit zones as one short phrase: "$136 – $141", "Above $145.8", "Below $120 or above $160". */
export function formatZones(zones: { lo: number; hi: number; openLo: boolean; openHi: boolean }[], tick: number): string {
  if (zones.length === 0) return "—";
  const p = (v: number) => `$${formatPrice(v, tick)}`;
  const one = (z: (typeof zones)[number]) =>
    z.openLo && z.openHi ? "Anywhere" : z.openLo ? `Below ${p(z.hi)}` : z.openHi ? `Above ${p(z.lo)}` : `${p(z.lo)} – ${p(z.hi)}`;
  if (zones.length === 1) return one(zones[0]);
  return zones.map((z, i) => (i === 0 ? one(z) : one(z).replace(/^Above/, "above").replace(/^Below/, "below"))).join(" or ");
}

/** Axis labels: no decimals when the value is whole. */
export function formatAxis(x: number, tick: number): string {
  if (Math.abs(x) >= 10_000) return `${(x / 1000).toFixed(x % 1000 === 0 ? 0 : 1)}k`;
  return Number.isInteger(x) ? x.toLocaleString("en-US") : formatPrice(x, tick);
}

/** Compact price for tight spots (axis labels, tags): 96.5k. */
export function formatPriceShort(x: number, tick: number): string {
  if (Math.abs(x) >= 10_000) return `${(x / 1000).toFixed(1)}k`;
  return formatPrice(x, tick);
}

/** Dollar amount split for the big-price style: $ | 12 | .40 */
export function splitUsd(x: number, decimals = 2): { sign: string; whole: string; cents: string } {
  const sign = x < 0 ? "−" : "";
  const abs = Math.abs(x);
  if (decimals === 2 && abs > 0 && abs < 0.01) return { sign, whole: "<0", cents: ".01" };
  const [w, c] = abs.toFixed(decimals).split(".");
  return { sign, whole: Number(w).toLocaleString("en-US"), cents: c ? `.${c}` : "" };
}

export function formatUsd(x: number, signed = false): string {
  const s = signed && x > 0 ? "+" : x < 0 ? "−" : "";
  const abs = Math.abs(x);
  if (abs > 0 && abs < 0.01) return `${s}<$0.01`;
  return `${s}$${abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatPct(p: number): string {
  if (p > 0 && p < 0.01) return "<1%";
  if (p > 0.99 && p < 1) return ">99%";
  return `${Math.round(p * 100)}%`;
}

/** "Dec 8, 4:00 PM ET" */
export function formatExpiry(unix: number): string {
  const d = new Date(unix * 1000);
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
  return `${date}, ${time} ET`;
}

/** "3d 4h", "4h 12m", "12m 05s" */
export function formatCountdown(seconds: number): string {
  if (seconds <= 0) return "Settling";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

/** "4:15 PM" in the viewer's own time zone (render client-side only). */
export function formatClock(unix: number): string {
  return new Date(unix * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** Decimals a price needs at this tick (at least 2, like cents). */
export function priceDecimals(tick: number): number {
  return Math.max(2, tick >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(tick) - 1e-9)));
}
