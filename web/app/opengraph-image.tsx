import { ImageResponse } from "next/og";

// The card shown when a link to the site is shared (X, Discord, the submission form).
export const alt = "sprd. · Distribution markets on Solana";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  const W = 1200;
  const H = 630;
  const N = 90;
  const curve = Array.from({ length: N + 1 }, (_, i) => {
    const t = -3.2 + (6.4 * i) / N;
    return `${(120 + (i / N) * 960).toFixed(1)},${(H - 70 - Math.exp(-0.5 * t * t) * 250).toFixed(1)}`;
  }).join(" ");
  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", alignItems: "center", background: "#0a0a0a", color: "#fff", paddingTop: 70, fontFamily: "sans-serif" }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0 }}>
          <defs>
            <linearGradient id="g" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#b8a0ff" />
              <stop offset="0.55" stopColor="#774cff" />
              <stop offset="1" stopColor="#5b2bf0" />
            </linearGradient>
            <radialGradient id="glow" cx="0.5" cy="1" r="0.7">
              <stop offset="0" stopColor="#774cff" stopOpacity="0.35" />
              <stop offset="1" stopColor="#774cff" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect x="0" y="0" width={W} height={H} fill="url(#glow)" />
          <polygon points={`120,${H - 70} ${curve} 1080,${H - 70}`} fill="#774cff" fillOpacity="0.18" />
          <polyline points={curve} fill="none" stroke="url(#g)" strokeWidth="7" strokeLinecap="round" />
        </svg>
        <div style={{ display: "flex", fontSize: 40, fontWeight: 700, letterSpacing: -1 }}>
          sprd<span style={{ color: "#b8a0ff" }}>.</span>
        </div>
        <div style={{ display: "flex", marginTop: 28, fontSize: 76, fontWeight: 700, letterSpacing: -3, lineHeight: 1 }}>Distribution markets on Solana</div>
        <div style={{ display: "flex", marginTop: 22, fontSize: 30, color: "#c7c7c9" }}>Trade where a price will land, on one live curve.</div>
      </div>
    ),
    size,
  );
}
