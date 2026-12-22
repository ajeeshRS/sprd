"use client";

import Link from "next/link";
import { useMemo } from "react";
import { AssetIcon } from "@/components/ui/asset-icon";
import { assetByFeed, PROGRAM_ID } from "@/lib/chain/config";
import { useMarkets } from "@/lib/chain/hooks";
import { normalCdf } from "@/lib/dm";
import { implied } from "@/lib/forecast";
import { formatClock, formatPrice } from "@/lib/format";
import type { Market } from "@/lib/markets";
import { useNow } from "@/lib/use-now";


const pct = (x: number, digits = 2) => `${(x * 100).toFixed(digits)}%`;

/** Live forecasts, grouped by asset, soonest close first. */
function LiveForecasts({ markets }: { markets: Market[] }) {
  const byAsset = useMemo(() => {
    const groups = new Map<string, Market[]>();
    for (const m of markets) groups.set(m.symbol, [...(groups.get(m.symbol) ?? []), m]);
    return [...groups.entries()].map(([symbol, ms]) => ({ symbol, markets: ms.sort((a, b) => a.expiry - b.expiry) }));
  }, [markets]);

  if (byAsset.length === 0) return <p className="text-sm text-ink-2">No live markets right now. New ones open every 15 minutes.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {byAsset.map(({ symbol, markets: ms }) => (
        <article key={symbol} className="card p-4">
          <header className="flex items-center gap-2.5">
            <AssetIcon symbol={symbol} size={28} className="rounded-lg" />
            <h3 className="text-[0.9375rem] font-medium">{assetByFeed(ms[0].feedId)?.name ?? symbol}</h3>
          </header>
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {ms.map((m) => {
              const { move, annual } = implied(m);
              return (
                <li key={m.id}>
                  <Link href={`/m/${m.id}`} className="tnum flex items-baseline justify-between gap-3 py-2 text-sm [@media(hover:hover)]:hover:text-ink">
                    <span className="text-muted">
                      by {formatClock(m.expiry)}
                      <span className="block text-xs text-ghost">{m.round}</span>
                    </span>
                    <span className="text-right">
                      <span className="text-ink">
                        ${formatPrice(m.crowd.mu, m.tick)} <span className="text-muted">±</span> {pct(move)}
                      </span>
                      {annual !== null && <span className="block text-xs text-muted">{Math.round(annual * 100)}% vol, annualised</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </article>
      ))}
    </div>
  );
}

const BINS = Array.from({ length: 12 }, (_, i) => -3 + i * 0.5); // left edges, width 0.5

/**
 * Where each settled price landed on the crowd's final curve, in crowd widths (z). A
 * calibrated forecast puts about 68% of closes within one width and matches the dashed
 * bell. Bars beyond ±3 are folded into the end bins.
 */
function Calibration({ settled }: { settled: Market[] }) {
  const zs = settled.map((m) => (m.outcome! - m.crowd.mu) / m.crowd.sigma);
  const n = zs.length;
  const within1 = zs.filter((z) => Math.abs(z) <= 1).length / Math.max(n, 1);
  const within2 = zs.filter((z) => Math.abs(z) <= 2).length / Math.max(n, 1);
  const counts = BINS.map((lo, i) => zs.filter((z) => (i === 0 ? z < lo + 0.5 : i === BINS.length - 1 ? z >= lo : z >= lo && z < lo + 0.5)).length);
  const unit = { mu: 0, sigma: 1 };
  const expected = BINS.map((lo, i) => n * ((i === BINS.length - 1 ? 1 : normalCdf(lo + 0.5, unit)) - (i === 0 ? 0 : normalCdf(lo, unit))));
  const top = Math.max(1, ...counts, ...expected) * 1.1;
  const W = 600;
  const H = 180;
  const bw = W / BINS.length;
  const y = (v: number) => H - 22 - (v / top) * (H - 34);
  const traded = settled.filter((m) => m.trades > 0).length;

  if (n === 0) return <p className="text-sm text-ink-2">No settled markets yet.</p>;
  return (
    <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-center">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-1">
        <div className="card p-4">
          <dt className="text-xs text-muted">Closes inside the crowd&apos;s 2-in-3 band</dt>
          <dd className="tnum mt-1 text-2xl font-medium tracking-[-0.03em]">{pct(within1, 0)}</dd>
          <dd className="mt-1 text-xs text-muted">A calibrated forecast scores about 68%</dd>
        </div>
        <div className="card p-4">
          <dt className="text-xs text-muted">Inside two widths</dt>
          <dd className="tnum mt-1 text-2xl font-medium tracking-[-0.03em]">{pct(within2, 0)}</dd>
          <dd className="mt-1 text-xs text-muted">
            About 95% if calibrated · {n} markets, {traded} traded
          </dd>
        </div>
      </dl>
      <figure className="card p-4">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Where settled prices landed on the crowd's curve, in crowd widths">
          <rect x={(BINS.indexOf(-1) * bw) | 0} y={8} width={bw * 4} height={H - 30} className="fill-brand-sky/60" />
          {counts.map((c, i) => (
            <rect key={i} x={i * bw + 3} y={y(c)} width={bw - 6} height={H - 22 - y(c)} rx={3} className="fill-brand/80" />
          ))}
          <polyline
            points={expected.map((e, i) => `${i * bw + bw / 2},${y(e)}`).join(" ")}
            fill="none"
            className="stroke-crowd"
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
          {[-3, -2, -1, 0, 1, 2, 3].map((t) => (
            <text key={t} x={((t + 3) / 6) * W} y={H - 6} textAnchor={t === -3 ? "start" : t === 3 ? "end" : "middle"} className="tnum fill-muted text-[11px]">
              {t > 0 ? `+${t}` : t}
            </text>
          ))}
        </svg>
        <figcaption className="mt-2 text-xs text-muted">
          Where the close landed, in crowd widths from the crowd&apos;s best guess. Bars: actual. Dashed: a perfectly calibrated forecast. Shaded: the 2-in-3 band.
          {traded < n / 2 && " Most markets here closed without trades, so this mostly scores each market's opening curve."}
        </figcaption>
      </figure>
    </div>
  );
}

const SNIPPET = `import { Program } from "@anchor-lang/core";

// Any Solana program or client can read a market's forecast.
const m = await program.account.market.fetch(marketAddress);
const fp = (x) => Number(BigInt(x.toString())) / 2 ** 40; // Q40 fixed point

const bestGuess = fp(m.mu);    // the crowd's most likely close
const width = fp(m.sigma);     // one width: a 2-in-3 band either side
const closesAt = m.expiryTs;   // unix seconds`;

export function ForecastView() {
  const { data } = useMarkets("all");
  const now = useNow(5000);
  const live = useMemo(() => (data ?? []).filter((m) => m.status === "open" && now !== null && m.expiry > now), [data, now]);
  const settled = useMemo(() => (data ?? []).filter((m) => m.status === "settled" && m.outcome !== null && m.crowd.sigma > 0), [data]);

  return (
    <div className="mx-auto w-full max-w-[77.5rem] px-5 pt-6 pb-16 sm:px-8">
      <h1 className="text-[clamp(1.625rem,3vw,2.25rem)] leading-[1.1] font-semibold tracking-[-0.035em]">Forecasts</h1>
      <p className="mt-1 text-sm text-muted">Every market&apos;s curve is a live, on-chain forecast of price and volatility, priced by traders.</p>

      <section className="mt-8" aria-labelledby="live-h">
        <h2 id="live-h" className="mb-3 text-lg font-semibold tracking-[-0.02em]">
          Right now
        </h2>
        {data === null ? <div className="h-40 animate-pulse rounded-card bg-sunken motion-reduce:animate-none" /> : <LiveForecasts markets={live} />}
      </section>

      <section className="mt-10" aria-labelledby="cal-h">
        <h2 id="cal-h" className="mb-3 text-lg font-semibold tracking-[-0.02em]">
          How the forecasts did
        </h2>
        {data === null ? <div className="h-40 animate-pulse rounded-card bg-sunken motion-reduce:animate-none" /> : <Calibration settled={settled} />}
      </section>

      <section className="mt-10" aria-labelledby="read-h">
        <h2 id="read-h" className="mb-1 text-lg font-semibold tracking-[-0.02em]">
          Read it on-chain
        </h2>
        <p className="mb-3 text-sm text-muted">
          Markets are accounts of program{" "}
          <a
            href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`}
            target="_blank"
            rel="noopener noreferrer"
            className="tnum text-ink-2 underline underline-offset-2 [@media(hover:hover)]:hover:text-ink"
          >
            {PROGRAM_ID.toBase58().slice(0, 4)}…{PROGRAM_ID.toBase58().slice(-4)}
          </a>{" "}
          on devnet. No API, no key: the forecast is the account.
        </p>
        <pre className="card overflow-x-auto p-4 text-[0.8125rem] leading-relaxed text-ink-2">
          <code>{SNIPPET}</code>
        </pre>
      </section>
    </div>
  );
}
