"use client";

import { useMemo } from "react";
import { useMarkets } from "@/lib/chain/hooks";
import type { Market } from "@/lib/markets";
import { useNow } from "@/lib/use-now";

/**
 * The market the landing page shows live: an open market with at least two minutes left,
 * SOL hourly first (the steadiest demo), else the soonest to close. Real devnet data, no
 * wallet needed. Re-picked once a minute, not every tick.
 */
export function useFeaturedMarket(): { market: Market | null; markets: Market[] | null; now: number | null } {
  const { data } = useMarkets();
  const now = useNow(1000);
  const minute = now === null ? null : Math.floor(now / 60);
  const market = useMemo(() => {
    if (!data || minute === null) return null;
    const t = minute * 60;
    const open = data.filter((m) => m.status === "open" && m.expiry - t > 180).sort((a, b) => a.expiry - b.expiry);
    return open.find((m) => m.symbol === "SOL" && m.round === "Hourly") ?? open.find((m) => m.symbol === "SOL") ?? open[0] ?? null;
  }, [data, minute]);
  return { market, markets: data, now };
}
