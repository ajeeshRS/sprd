/**
 * A wallet's open Phoenix perp positions, read-only, from Phoenix's public API
 * (no key): GET /trader/{wallet}/state for positions across subaccounts, plus
 * /v1/markets/stats/latest for each market's mark price.
 *
 *   GET /api/phoenix/<wallet>  ->  { positions: PhoenixPosition[] }
 *
 * Phoenix numbers come as { value, decimals, ui }; this returns plain numbers.
 * A liquidation price of -1 means the position has none (fully collateralised).
 */
const PHOENIX = "https://perp-api.phoenix.trade";
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type Num = { value: number; decimals: number; ui: string };
type RawPosition = {
  symbol: string;
  positionSize: Num;
  entryPrice: Num;
  liquidationPrice: Num;
  unrealizedPnl: Num;
  positionValue: Num;
  positionInitialMargin: Num;
};
type RawTrader = { traderSubaccountIndex: number; positions?: RawPosition[] | null };

export type PhoenixPosition = {
  symbol: string;
  subaccount: number;
  /** Signed size in the asset's units: positive long, negative short. */
  size: number;
  entry: number;
  mark: number | null;
  /** Null when the position can't be liquidated. */
  liquidation: number | null;
  pnl: number;
  value: number;
  margin: number;
};

const n = (x: Num | undefined) => (x ? Number(x.ui) : 0);

export async function GET(_req: Request, ctx: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await ctx.params;
  if (!BASE58.test(wallet)) return Response.json({ error: "That doesn't look like a Solana address." }, { status: 400 });

  const opts = { cache: "no-store" as const, signal: AbortSignal.timeout(12_000) };
  try {
    const [stateRes, statsRes] = await Promise.all([fetch(`${PHOENIX}/trader/${wallet}/state`, opts), fetch(`${PHOENIX}/v1/markets/stats/latest`, opts)]);
    if (!stateRes.ok) return Response.json({ error: `Phoenix returned ${stateRes.status}` }, { status: 502 });
    const state = (await stateRes.json()) as { traders?: RawTrader[] };
    const stats = statsRes.ok ? ((await statsRes.json()) as { markets: { symbol: string; mark_price: number }[] }).markets : [];
    const marks = new Map(stats.map((m) => [m.symbol, m.mark_price]));

    const positions: PhoenixPosition[] = (state.traders ?? []).flatMap((t) =>
      (t.positions ?? [])
        .map((p) => {
          const liq = n(p.liquidationPrice);
          return {
            symbol: p.symbol,
            subaccount: t.traderSubaccountIndex,
            size: n(p.positionSize),
            entry: n(p.entryPrice),
            mark: marks.get(p.symbol) ?? null,
            liquidation: liq > 0 ? liq : null,
            pnl: n(p.unrealizedPnl),
            value: Math.abs(n(p.positionValue)),
            margin: n(p.positionInitialMargin),
          };
        })
        .filter((p) => p.size !== 0),
    );
    positions.sort((a, b) => b.value - a.value);
    return Response.json({ positions }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Couldn't reach Phoenix. Try again in a moment." }, { status: 502 });
  }
}
