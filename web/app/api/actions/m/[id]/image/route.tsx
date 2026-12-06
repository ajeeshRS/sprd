import { ImageResponse } from "next/og";
import { readMarket } from "@/lib/chain/actions";
import { formatPrice } from "@/lib/format";

/** The Blink card image: the market's question and the crowd's live curve, on the brand's dark canvas. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await readMarket(id);
  const W = 800;
  const H = 800;
  const N = 80;
  const curveW = 680;
  const curveH = 300;
  const pts = Array.from({ length: N + 1 }, (_, i) => {
    const t = -3.2 + (6.4 * i) / N;
    return `${(60 + (i / N) * curveW).toFixed(1)},${(H - 120 - Math.exp(-0.5 * t * t) * curveH).toFixed(1)}`;
  }).join(" ");

  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", background: "#0a0a0a", color: "#fff", padding: 60, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 34, fontWeight: 700, letterSpacing: -1 }}>
          sprd<span style={{ color: "#5dd1fe" }}>.</span>
        </div>
        <div style={{ display: "flex", marginTop: 48, fontSize: 56, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>
          {m ? `Where will ${m.symbol} land?` : "Market not found"}
        </div>
        {m && (
          <div style={{ display: "flex", marginTop: 20, fontSize: 30, color: "#c7c7c9" }}>
            Crowd: ${formatPrice(m.crowd.mu, m.tick)} ± ${formatPrice(m.crowd.sigma, m.tick)}
          </div>
        )}
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0 }}>
          <defs>
            <linearGradient id="g" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#5dd1fe" />
              <stop offset="0.55" stopColor="#4081f9" />
              <stop offset="1" stopColor="#313ffe" />
            </linearGradient>
          </defs>
          <polygon points={`60,${H - 120} ${pts} ${60 + curveW},${H - 120}`} fill="#4081f9" fillOpacity="0.14" />
          <polyline points={pts} fill="none" stroke="url(#g)" strokeWidth="6" strokeLinecap="round" />
          <line x1="60" x2={60 + curveW} y1={H - 120} y2={H - 120} stroke="#28272a" strokeWidth="2" />
        </svg>
      </div>
    ),
    { width: W, height: H, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" } },
  );
}
