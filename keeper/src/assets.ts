/**
 * What the keeper runs. Order matters: an asset's index is baked into its
 * market ids (expiry * 100 + asset * 10 + duration), so only append, and at
 * most 10 assets (index 0-9).
 *
 * - push: Pyth keeps this feed's devnet push account fresh, so markets settle
 *   keyless (fallback when Hermes is unavailable).
 * - volFrac: crypto: starting width as a fraction of price for a 15-min market
 *   (hourly = 2x). US equity: per hour of trading.
 * - kind "us-equity": markets only during the US regular session, closing
 *   inside it (Pyth publishes stock prices only while the market is open).
 */
export type Asset = {
  symbol: string;
  kind: "crypto" | "us-equity";
  push: boolean;
  volFrac: number;
  durations: ("15m" | "1h" | "close")[];
};

export const ASSETS: Asset[] = [
  { symbol: "SOL", kind: "crypto", push: true, volFrac: 0.0025, durations: ["15m", "1h"] },
  { symbol: "BTC", kind: "crypto", push: true, volFrac: 0.002, durations: ["15m", "1h"] },
  { symbol: "ETH", kind: "crypto", push: true, volFrac: 0.003, durations: ["15m", "1h"] },
  { symbol: "BNB", kind: "crypto", push: false, volFrac: 0.0025, durations: ["1h"] },
  { symbol: "XRP", kind: "crypto", push: false, volFrac: 0.0035, durations: ["1h"] },
  { symbol: "DOGE", kind: "crypto", push: false, volFrac: 0.004, durations: ["1h"] },
  { symbol: "HYPE", kind: "crypto", push: false, volFrac: 0.005, durations: ["1h"] },
  { symbol: "PYTH", kind: "crypto", push: false, volFrac: 0.005, durations: ["1h"] },
  { symbol: "TSLA", kind: "us-equity", push: false, volFrac: 0.007, durations: ["1h", "close"] },
  { symbol: "QQQ", kind: "us-equity", push: false, volFrac: 0.0025, durations: ["1h", "close"] },
];

/** Index = the duration digit in market ids. */
export const DURATIONS = [
  { key: "15m" as const, label: "15m", secs: 15 * 60, volMult: 1 },
  { key: "1h" as const, label: "1h", secs: 60 * 60, volMult: 2 },
  { key: "close" as const, label: "close", secs: 0, volMult: 0 },
];

/** Stop opening Hermes-only markets this long before the API key expires. */
export const KEY_EXPIRES = Date.parse(process.env.PYTH_KEY_EXPIRES ?? "2026-12-12T00:00:00Z");
export const KEY_MARGIN_MS = 3 * 60 * 60 * 1000;

// ---------- US regular session (America/New_York) ----------

const ET = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});

function etParts(unix: number) {
  const p = Object.fromEntries(ET.formatToParts(new Date(unix * 1000)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, wd: p.weekday };
}

/** Unix seconds for a wall-clock time in New York on the given ET date. */
export function etToUnix(y: number, mo: number, d: number, h: number, mi: number): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi) / 1000;
  const p = etParts(guess);
  const offset = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) / 1000 - guess;
  return guess - offset;
}

// Full-day NYSE closures in the hackathon window (MM-DD), from Pyth's feed schedule.
const CLOSED = new Set(["12-25", "01-01"]);

/**
 * Today's stock-market closes, if the US market trades today: hourly closes
 * 10:00-15:00 ET and a "daily close" market at 15:55 ET (just before the bell,
 * so a Pyth update for that second is certain). Plus the session's open time.
 */
export function usSessionToday(now: number): { open: number; hourly: number[]; close: number } | null {
  const p = etParts(now);
  if (p.wd === "Sat" || p.wd === "Sun") return null;
  if (CLOSED.has(`${String(p.mo).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`)) return null;
  const at = (h: number, mi: number) => etToUnix(p.y, p.mo, p.d, h, mi);
  return { open: at(9, 30), hourly: [10, 11, 12, 13, 14, 15].map((h) => at(h, 0)), close: at(15, 55) };
}
