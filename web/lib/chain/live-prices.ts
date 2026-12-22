"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { OraclePrice } from "./codec";

/**
 * One shared poller for live Pyth prices: every component that needs a feed
 * subscribes, and a single request per second fetches them all through
 * /api/prices (which holds the API key server-side). If the route is
 * unavailable (no key, or Hermes down), `available` turns false and callers
 * fall back to Pyth's devnet push-feed accounts.
 */
const POLL_MS = 1000;

const prices = new Map<string, OraclePrice>();
const wanted = new Map<string, number>(); // feed -> subscriber count
const listeners = new Set<() => void>();
let available: boolean | null = null; // null = not known yet
let timer: ReturnType<typeof setInterval> | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
const RETRY_MS = 60_000;
let version = 0;

function emit() {
  version++;
  for (const l of listeners) l();
}

async function poll() {
  const ids = [...wanted.keys()];
  if (ids.length === 0) return;
  try {
    const r = await fetch(`/api/prices?ids=${ids.join(",")}`, { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const list = (await r.json()) as (OraclePrice & { id: string })[];
    for (const p of list) prices.set(p.id.toLowerCase(), { price: p.price, conf: p.conf, publishTime: p.publishTime });
    available = true;
  } catch {
    available = false;
    // The route is down (no or expired Hermes key): stop the per-second poll, retry in a minute.
    if (timer) {
      clearInterval(timer);
      timer = null;
      retry = setTimeout(() => {
        retry = null;
        if (wanted.size && !timer) {
          timer = setInterval(poll, POLL_MS);
          void poll();
        }
      }, RETRY_MS);
    }
  }
  emit();
}

function want(feed: string) {
  const f = feed.toLowerCase();
  wanted.set(f, (wanted.get(f) ?? 0) + 1);
  if (!timer && !retry) {
    timer = setInterval(poll, POLL_MS);
    void poll();
  }
  return () => {
    const n = (wanted.get(f) ?? 1) - 1;
    if (n <= 0) wanted.delete(f);
    else wanted.set(f, n);
    if (wanted.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Latest Hermes price for `feed` (null until the first poll), and whether the route works. */
export function useLivePrice(feed: string): { price: OraclePrice | null; available: boolean | null } {
  useEffect(() => (feed ? want(feed) : undefined), [feed]); // "" = no market yet
  useSyncExternalStore(subscribe, () => version, () => 0);
  return { price: prices.get(feed.toLowerCase()) ?? null, available };
}
