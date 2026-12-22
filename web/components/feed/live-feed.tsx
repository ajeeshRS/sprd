"use client";

import { clsx } from "clsx";
import { useState } from "react";
import { KeeperAsleep } from "@/components/keeper-asleep";
import { Button } from "@/components/ui/button";
import { US_EQUITIES } from "@/lib/chain/config";
import { useMarkets } from "@/lib/chain/hooks";
import { isStuck, useKeeperAsleep } from "@/lib/chain/keeper";
import { useNow } from "@/lib/use-now";
import { formatClock, formatCountdown } from "@/lib/format";
import type { Market } from "@/lib/markets";
import { MarketRow, MarketRowSkeleton } from "./market-row";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { FlowInt } from "@/components/ui/flow";

type Tab = "live" | "closed";

/** Markets grouped by close time, in the order they arrive (live: soonest first; closed: newest first). */
function groupByClose(markets: Market[]): [number, Market[]][] {
  const groups = new Map<number, Market[]>();
  for (const m of markets) groups.set(m.expiry, [...(groups.get(m.expiry) ?? []), m]);
  return [...groups.entries()];
}

/** The opportunity feed: every live round, soonest to close first. */
export function LiveFeed() {
  const [tab, setTab] = useState<Tab>("live");
  // Settled markets are the long tail: only download them for the Closed tab.
  const { data, error, reload } = useMarkets(tab === "closed" ? "all" : "open");
  const now = useNow(5000);
  const asleep = useKeeperAsleep();
  const [asset, setAsset] = useState<string | null>(null);

  // Live: tradable now, soonest to close first. Closed: past expiry, newest first,
  // whether settled or still waiting for the first Pyth price after close (but not ones that never will).
  const all = data ?? [];
  const live = all.filter((m) => m.status === "open" && (now === null || m.expiry > now));
  const closed = all
    .filter((m) => m.status === "settled" || (now !== null && m.expiry <= now && !isStuck(m, now)))
    .sort((a, b) => b.expiry - a.expiry)
    .slice(0, 12);
  const pool = tab === "live" ? live : closed;
  // Chips for the assets that have markets in this tab, in the order they first appear.
  const symbols = [...new Set(pool.map((m) => m.symbol))];
  const shown = asset && symbols.includes(asset) ? pool.filter((m) => m.symbol === asset) : pool;
  const closingSoon = now === null ? 0 : live.filter((m) => m.expiry - now < 5 * 60 && m.expiry > now).length;

  return (
    <section id="live" className="mx-auto w-full max-w-[77.5rem] scroll-mt-20 px-5 pb-16 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[clamp(1.625rem,3vw,2.25rem)] leading-[1.1] font-semibold tracking-[-0.035em]">Markets</h1>
          <p className="mt-1 text-sm text-muted">Where will each price be at the close? Open a market to trade it.</p>
        </div>
        <SegmentedTabs
          label="Markets"
          value={tab}
          onChange={setTab}
          itemClassName="tnum"
          options={[
            { value: "live", label: data ? <>Live · <FlowInt value={live.length} /></> : "Live" },
            { value: "closed", label: "Closed" },
          ]}
        />
      </div>

      {symbols.length > 1 && (
        <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Filter by asset">
          {[null, ...symbols].map((sym) => {
            const active = (asset && symbols.includes(asset) ? asset : null) === sym;
            return (
              <button
                key={sym ?? "all"}
                onClick={() => setAsset(sym)}
                aria-pressed={active}
                className={clsx(
                  "pressable tnum h-7 rounded-full px-3 text-xs font-medium",
                  active ? "bg-ink text-canvas" : "bg-raised text-ink-2 ring-1 ring-inset ring-line [@media(hover:hover)]:hover:bg-sunken",
                )}
              >
                {sym ?? "All"}
                {sym && <span className={clsx("ml-1.5", active ? "text-canvas/60" : "text-muted")}>{pool.filter((m) => m.symbol === sym).length}</span>}
              </button>
            );
          })}
        </div>
      )}

      {tab === "live" && data !== null && !asleep && !live.some((m) => US_EQUITIES.has(m.symbol)) && (
        <p className="mt-3 text-xs text-muted">
          Stock markets (TSLA, QQQ) open with the US market: Monday to Friday, 9:30 AM to 4:00 PM ET.
        </p>
      )}

      {closingSoon > 0 && tab === "live" && (
        <p className="mt-3 text-xs text-ink-2">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-loss align-middle" aria-hidden />
          {closingSoon} {closingSoon === 1 ? "market closes" : "markets close"} in under 5 minutes
        </p>
      )}

      {/* Grouped by close time, like an earnings calendar. */}
      <div className="mt-2">
        {data === null && !error && (
          <div className="pt-8">
            {[0, 1, 2, 3].map((i) => (
              <MarketRowSkeleton key={i} />
            ))}
          </div>
        )}
        {groupByClose(shown).map(([expiry, markets]) => (
          <section key={expiry} aria-label={`Markets closing at ${formatClock(expiry)}`}>
            <div className="flex items-baseline justify-between gap-4 border-b border-line pt-6 pb-2">
              <h2 className="text-lg font-semibold tracking-[-0.03em]">{formatClock(expiry)}</h2>
              <span className="tnum text-xs text-muted">
                {now === null ? "" : expiry > now ? `closes in ${formatCountdown(expiry - now)}` : "closed"} · {markets.length}{" "}
                {markets.length === 1 ? "market" : "markets"}
              </span>
            </div>
            {markets.map((m) => (
              <MarketRow key={m.id} market={m} now={now} />
            ))}
          </section>
        ))}
      </div>

      {error && (
        <div className="mt-8 flex items-center justify-between gap-4 card px-6 py-5 text-sm">
          <span>Couldn&apos;t reach Solana devnet: {error}</span>
          <Button size="sm" intent="secondary" onClick={reload}>
            Retry
          </Button>
        </div>
      )}
      {tab === "live" && asleep && <KeeperAsleep className="pt-10" />}
      {data !== null && shown.length === 0 && !(tab === "live" && asleep) && (
        <div className={clsx("mt-8 card px-6 py-10 text-center text-[0.9375rem] text-ink-2")}>
          {tab === "live"
            ? "No live markets right now. New SOL and BTC markets open every 15 minutes."
            : "No closed markets yet. Markets settle on the first Pyth price after close."}
        </div>
      )}
    </section>
  );
}
