"use client";

import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { KeeperAsleep } from "@/components/keeper-asleep";
import { MiniCurve } from "@/components/market/market-view";
import { AssetIcon } from "@/components/ui/asset-icon";
import { Countdown } from "@/components/ui/countdown";
import { useOraclePrice, useSettledCount } from "@/lib/chain/hooks";
import { useKeeperAsleep } from "@/lib/chain/keeper";
import { normalPdf } from "@/lib/dm";
import { implied } from "@/lib/forecast";
import { formatClock, formatPrice, formatUsd } from "@/lib/format";
import { linear } from "@/lib/geometry";
import type { Market } from "@/lib/markets";
import { MOVES, moveTarget, quote } from "@/lib/moves";
import { useFeaturedMarket } from "./featured-market";
import { Reveal } from "./reveal";

const REPO = "https://github.com/ajeeshRS/sprd";

/** The crowd's curve with the live Pyth price marked on it. */
function CrowdCurve({ m, spot }: { m: Market; spot: number | null }) {
  const W = 600;
  const H = 190;
  const g = m.crowd;
  const dom: [number, number] = [g.mu - 3.4 * g.sigma, g.mu + 3.4 * g.sigma];
  const x = linear(dom, [0, W]);
  const y = linear([0, normalPdf(g.mu, g) * 1.12], [H - 2, 6]);
  const N = 90;
  const pts = Array.from({ length: N + 1 }, (_, i) => {
    const v = dom[0] + ((dom[1] - dom[0]) * i) / N;
    return `${x(v).toFixed(1)},${y(normalPdf(v, g)).toFixed(1)}`;
  });
  const inView = spot !== null && spot > dom[0] && spot < dom[1];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-44 w-full" aria-hidden>
        <polygon points={`0,${H - 2} ${pts.join(" ")} ${W},${H - 2}`} className="fill-crowd/[0.1]" />
        <polyline points={pts.join(" ")} fill="none" className="stroke-crowd" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        {inView && <line x1={x(spot!)} x2={x(spot!)} y1={6} y2={H - 2} className="stroke-ink/60" strokeWidth={1} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
      </svg>
      <span className="tnum pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 text-xs text-ink-2">Most likely ${formatPrice(g.mu, m.tick)}</span>
      {inView && (
        <span
          className="tnum pointer-events-none absolute bottom-2 -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-medium text-canvas"
          style={{ left: `${((spot! - dom[0]) / (dom[1] - dom[0])) * 100}%` }}
        >
          Now ${formatPrice(spot!, m.tick)}
        </span>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card px-4 py-3.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tnum mt-1 text-xl font-medium tracking-[-0.02em]">{value}</dd>
    </div>
  );
}

/**
 * A real market, live from devnet, right on the landing page: the crowd's curve with the
 * Pyth price on it, the countdown, and the four trades priced as they are now. No wallet
 * needed to watch. Below it, counts read from the chain.
 */
export function LiveMarket() {
  const { market: m, markets, now } = useFeaturedMarket();
  const oracle = useOraclePrice(m?.feedId ?? "");
  const settled = useSettledCount();
  const asleep = useKeeperAsleep();
  const open = markets && now !== null ? markets.filter((x) => x.status === "open" && x.expiry > now) : null;
  const assets = open ? new Set(open.map((x) => x.symbol)).size : null;

  return (
    <section className="mx-auto w-full max-w-[70rem] px-6 pt-28 sm:px-12 lg:px-16" aria-labelledby="live-h">
      <Reveal>
        <h2 id="live-h" className="max-w-[20ch] text-[clamp(1.75rem,3.2vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.04em]">
          {asleep ? "A market, usually" : "A market, right now"}
        </h2>
        <p className="mt-3 max-w-[56ch] text-base leading-relaxed text-ink-2">
          {asleep
            ? "This is where a live devnet market sits: the crowd's curve, the four trades priced this second, and the Pyth price it settles on."
            : "Real data from Solana devnet: the crowd's curve, the four trades as they're priced this second, and the Pyth price it settles on."}
        </p>
      </Reveal>

      <Reveal className="mt-8">
        {asleep ? (
          <div className="card px-5 py-10">
            <KeeperAsleep />
          </div>
        ) : !m ? (
          <div className="h-80 animate-pulse rounded-card bg-sunken motion-reduce:animate-none" />
        ) : (
          <div className="card grid gap-5 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="flex items-center gap-2.5 text-[0.9375rem] font-medium">
                  <AssetIcon symbol={m.symbol} size={28} className="rounded-lg" />
                  Where will {m.symbol} be at {formatClock(m.expiry)}?
                </p>
                <span className="tnum rounded-full bg-brand-sky px-2.5 py-1 text-xs text-brand-light ring-1 ring-brand/30 ring-inset">
                  Closes in <Countdown to={m.expiry} />
                </span>
              </div>
              <div className="mt-4">
                <CrowdCurve m={m} spot={oracle?.price ?? null} />
              </div>
              <p className="tnum mt-3 text-[0.8125rem] text-ink-2">
                The crowd expects ±{(implied(m).move * 100).toFixed(2)}% by the close
                {implied(m).annual !== null && <>, {Math.round(implied(m).annual! * 100)}% volatility annualised</>}. This curve is a public forecast any
                Solana program can read.{" "}
                <Link href="/forecasts" className="inline-flex items-center gap-0.5 font-medium text-ink underline-offset-2 hover:underline">
                  See forecasts
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </p>
            </div>

            <div className="flex min-w-0 flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                {MOVES.map(({ kind, label }) => {
                  const q = quote(m, moveTarget(m, kind));
                  return (
                    <Link
                      key={kind}
                      href={`/m/${m.id}`}
                      className="pressable flex min-w-0 flex-col rounded-2xl bg-white/[0.025] p-3 ring-1 ring-white/[0.06] transition-[background-color,box-shadow] duration-200 ring-inset [@media(hover:hover)]:hover:bg-white/[0.05] [@media(hover:hover)]:hover:ring-white/[0.14]"
                    >
                      <MiniCurve crowd={m.crowd} you={q.target} id={`landing-${kind}`} />
                      <span className="mt-2 text-sm font-medium">{label}</span>
                      <span className="tnum mt-0.5 flex items-center gap-1 text-xs whitespace-nowrap">
                        <span className="text-ink-2">{formatUsd(q.cost)}</span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-ghost" aria-hidden />
                        <span className="text-gain">{formatUsd(q.cost + q.best)}</span>
                      </span>
                    </Link>
                  );
                })}
              </div>
              <Link href={`/m/${m.id}`} className="btn-glass pressable inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-5 text-sm font-medium">
                Open this market
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          </div>
        )}
      </Reveal>

      <Reveal className="mt-3">
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Markets settled by Pyth" value={settled === null ? "…" : settled.toLocaleString("en-US")} />
          <Stat label="Open right now" value={open === null ? "…" : open.length ? `${open.length} on ${assets} assets` : "None, it's asleep"} />
          <Stat label="Settles after the close" value="~1 minute" />
          <Stat label="Liquidations" value="None, ever" />
        </dl>
        <p className="mt-3 text-xs text-muted">
          Counts read live from the program on devnet.{" "}
          <a href={`${REPO}#proven-on-devnet`} target="_blank" rel="noopener noreferrer" className="text-ink-2 underline underline-offset-2 hover:text-ink">
            See a full market lifecycle, with transaction links
          </a>
        </p>
      </Reveal>
    </section>
  );
}
