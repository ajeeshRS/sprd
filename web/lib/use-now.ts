"use client";

import { useEffect, useState } from "react";

/**
 * Current unix time in seconds, read only in the browser (Cache Components
 * forbids reading the clock during prerender). `null` until mounted.
 */
export function useNow(intervalMs = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const id = setInterval(tick, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
