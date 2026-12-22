"use client";

import { useMemo } from "react";
import { useNow } from "../use-now";
import type { Market } from "../markets";
import { useMarkets } from "./hooks";

/** A market this long past its close without settling isn't going to: nobody is running the keeper for it. */
export const STUCK_SECS = 2 * 3600;

export const isStuck = (m: Market, now: number | null) => m.status === "open" && now !== null && now - m.expiry > STUCK_SECS;

/**
 * True when the bot that opens markets has stopped. It always keeps the next round open, so
 * once the list has loaded, "nothing closes in the future" means nobody is opening markets.
 * False while loading or when the RPC fails, so the page never claims it by mistake.
 */
export function useKeeperAsleep(): boolean {
  const { data } = useMarkets();
  const now = useNow(5000);
  return useMemo(() => data !== null && now !== null && !data.some((m) => m.status === "open" && m.expiry > now), [data, now]);
}
