"use client";

import { clsx } from "clsx";
import { ChevronRight, Clock } from "lucide-react";
import Link from "next/link";
import { AssetIcon } from "@/components/ui/asset-icon";
import { Countdown } from "@/components/ui/countdown";
import { assetByFeed } from "@/lib/chain/config";
import { useOraclePrice } from "@/lib/chain/hooks";
import { formatClock, formatPrice, formatUsd } from "@/lib/format";
import type { Market } from "@/lib/markets";

const label = "text-[0.625rem] font-medium tracking-[0.12em] text-muted uppercase";

function Cell({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={clsx("min-w-0", className)}>
      <p className={label}>{title}</p>
      <p className="tnum mt-0.5 truncate text-sm text-ink">{children}</p>
    </div>
  );
}

/**
 * One market as a list row (after the earnings-calendar reference): the asset, the crowd's
 * most likely price and expected spread, Pyth's live price, and where the market stands.
 * The whole row opens the market page, where the trading happens.
 */
export function MarketRow({ market, now }: { market: Market; now: number | null }) {
  const oracle = useOraclePrice(market.feedId);
  const asset = assetByFeed(market.feedId);
  const closed = market.status === "settled";
  const settling = !closed && now !== null && now >= market.expiry;
  const spread = (market.crowd.sigma / market.crowd.mu) * 100;

  return (
    <Link
      href={`/m/${market.id}`}
      className="group grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-5 gap-y-2 border-b border-line py-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand md:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,0.75fr))_minmax(0,1.15fr)_auto] relative isolate before:pointer-events-none before:absolute before:-inset-x-4 before:inset-y-1 before:-z-10 before:rounded-xl before:bg-white/[0.035] before:opacity-0 before:transition-opacity before:duration-150 [@media(hover:hover)]:hover:before:opacity-100"
    >
      <div className="flex min-w-0 items-center gap-3.5">
        <AssetIcon symbol={market.symbol} size={32} />
        <div className="min-w-0">
          <p className="truncate text-[0.9375rem] font-medium text-ink">{asset?.name ?? market.symbol}</p>
          <p className="truncate text-xs text-muted">
            {market.symbol} · {market.round} · {closed || settling ? "closed" : "closes"} {formatClock(market.expiry)}
          </p>
        </div>
      </div>

      <Cell title="Most likely" className="hidden md:block">
        ${formatPrice(market.crowd.mu, market.tick)}
      </Cell>
      <Cell title="Expected" className="hidden md:block">
        ±{spread < 0.1 ? spread.toFixed(2) : spread.toFixed(1)}%
      </Cell>
      <Cell title={closed ? "Closed at" : "Pyth now"} className="hidden md:block">
        {closed ? `$${formatPrice(market.outcome!, market.tick)}` : oracle ? `$${formatPrice(oracle.price, market.tick)}` : "…"}
      </Cell>

      <div className="flex min-w-0 items-center justify-end gap-3 md:justify-start">
        {closed ? (
          <span className="tnum inline-flex items-center rounded-md bg-sunken px-2 py-1 text-xs whitespace-nowrap text-ink-2">Settled</span>
        ) : settling ? (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-sunken px-2 py-1 text-xs whitespace-nowrap text-ink-2">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-light motion-reduce:animate-none" aria-hidden />
            Settling
          </span>
        ) : (
          <span className="tnum inline-flex items-center gap-1.5 rounded-md bg-brand-sky px-2 py-1 text-xs whitespace-nowrap text-brand-light ring-1 ring-inset ring-brand/30">
            <Clock className="h-3 w-3" aria-hidden />
            <Countdown to={market.expiry} />
          </span>
        )}
        <span className="tnum hidden text-xs whitespace-nowrap text-muted xl:inline">
          {market.trades} {market.trades === 1 ? "trade" : "trades"} · pool {formatUsd(market.b)}
        </span>
      </div>

      <span className="flex items-center gap-1 text-sm text-muted transition-colors duration-150 group-hover:text-ink">
        <span className="hidden sm:inline">{closed ? "Result" : settling ? "View" : "Trade"}</span>
        <ChevronRight className="h-4 w-4" aria-hidden />
      </span>
    </Link>
  );
}

export function MarketRowSkeleton() {
  return (
    <div className="flex items-center gap-3.5 border-b border-line py-2.5" aria-hidden>
      <span className="h-10 w-10 animate-pulse rounded-xl bg-raised motion-reduce:animate-none" />
      <span className="h-4 w-40 animate-pulse rounded bg-raised motion-reduce:animate-none" />
    </div>
  );
}
