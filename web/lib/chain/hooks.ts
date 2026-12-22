"use client";

import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useClaimed } from "../claimed";
import { decodeMarket, decodePosition, type Market, type Position } from "../markets";
import { decodePriceUpdate, pushFeedAddress, type OraclePrice } from "./codec";
import { USDC_DECIMALS, USDC_MINT } from "./config";
import { marketState, reloadMarkets, watchMarkets } from "./market-store";
import { useLivePrice } from "./live-prices";
import { programFor } from "./program";

const POLL_MS = 20_000;

const visible = () => typeof document === "undefined" || document.visibilityState === "visible";

/**
 * Run `load` now, on a slow poll while the tab is visible, and (debounced) whenever the
 * `watch` account changes. Watching one account is cheap; never subscribe to the whole
 * program, which changes every time the keeper opens or settles any market.
 */
function useProgramFeed<T>(
  load: () => Promise<T>,
  deps: unknown[],
  watch?: PublicKey | null,
): { data: T | null; error: string | null; reload: () => void } {
  const { connection } = useConnection();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const reload = useCallback(() => {
    loadRef
      .current()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  const watchKey = watch?.toBase58() ?? null;
  useEffect(() => {
    reload();
    let t: ReturnType<typeof setTimeout> | undefined;
    const sub = watchKey
      ? connection.onAccountChange(new PublicKey(watchKey), () => {
          clearTimeout(t);
          t = setTimeout(reload, 400);
        })
      : null;
    const poll = setInterval(() => visible() && reload(), POLL_MS);
    const onVisible = () => visible() && reload();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(t);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      if (sub !== null) connection.removeAccountChangeListener(sub).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, reload, watchKey, ...deps]);
  return { data, error, reload };
}

/**
 * Markets the app can show, soonest expiry first, from one shared store (lib/chain/market-store).
 * "open" (default): open markets, including ones closed and waiting to settle. "all": plus
 * settled markets, for closed lists and track records; heavier, so ask only where needed.
 */
export function useMarkets(scope: "open" | "all" = "open") {
  const { connection } = useConnection();
  const subscribe = useCallback((l: () => void) => watchMarkets(connection, scope, l), [connection, scope]);
  const s = useSyncExternalStore(subscribe, marketState, marketState);
  const data = useMemo(() => {
    if (!s.open || (scope === "all" && !s.settled)) return null;
    const list = scope === "all" ? [...s.open, ...s.settled!] : s.open;
    return [...list].sort((a, b) => a.expiry - b.expiry);
  }, [s.open, s.settled, scope]);
  return { data, error: s.error, reload: reloadMarkets };
}

let statsRead: Promise<number | null> | null = null;
/** How many markets have settled, from /api/stats (counted on the server, cached at the edge). */
export function useSettledCount(): number | null {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    statsRead ??= fetch("/api/stats")
      .then((r) => (r.ok ? (r.json() as Promise<{ settled: number }>) : null))
      .then((j) => j?.settled ?? null)
      .catch(() => null);
    statsRead.then((v) => alive && setN(v));
    return () => {
      alive = false;
    };
  }, []);
  return n;
}

/** Specific markets by address (e.g. the ones a wallet holds positions in). */
export function useMarketsById(ids: string[]) {
  const { connection } = useConnection();
  const key = [...new Set(ids)].sort().join(",");
  return useProgramFeed(async () => {
    const list = key ? key.split(",") : [];
    if (!list.length) return [] as Market[];
    const accs = await programFor(connection).account.market.fetchMultiple(list);
    return list.flatMap((id, i) => (accs[i] ? [decodeMarket(id, accs[i] as never)] : [])).filter((m): m is Market => m !== null);
  }, [key]);
}

export function useMarket(address: string) {
  const { connection } = useConnection();
  const key = useMemo(() => new PublicKey(address), [address]);
  return useProgramFeed(
    async () => {
      const acc = await programFor(connection).account.market.fetch(key);
      return decodeMarket(address, acc as never);
    },
    [address],
    key,
  );
}

/** Drop positions this browser has just claimed (see lib/claimed). */
function useWithoutClaimed(feed: { data: Position[] | null; error: string | null; reload: () => void }) {
  const claimed = useClaimed((s) => s.ids);
  const data = useMemo(() => (feed.data && claimed.size ? feed.data.filter((p) => !claimed.has(p.id)) : feed.data), [feed.data, claimed]);
  return { ...feed, data };
}

/** Open positions on one market (claimed positions are closed accounts). */
export function usePositions(market: string) {
  const { connection } = useConnection();
  const key = useMemo(() => new PublicKey(market), [market]);
  const feed = useProgramFeed(
    async () => {
      const all = await programFor(connection).account.position.all([{ memcmp: { offset: 8, bytes: market } }]);
      return all.map((a) => decodePosition(a.publicKey.toBase58(), a.account as never));
    },
    [market],
    key, // every trade rewrites the market account
  );
  return useWithoutClaimed(feed);
}

/** The connected wallet's open positions, across markets. */
export function useMyPositions() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const owner = publicKey?.toBase58() ?? null;
  const feed = useProgramFeed(async () => {
    if (!owner) return [] as Position[];
    const all = await programFor(connection).account.position.all([{ memcmp: { offset: 8 + 32, bytes: owner } }]);
    return all.map((a) => decodePosition(a.publicKey.toBase58(), a.account as never));
  }, [owner]);
  return useWithoutClaimed(feed);
}

/** Pyth's devnet push-feed account (refreshed every ~30-65s), subscribed only when `enabled`. */
function usePushPrice(feedId: string, enabled: boolean): OraclePrice | null {
  const { connection } = useConnection();
  const [price, setPrice] = useState<OraclePrice | null>(null);
  const address = useMemo(() => pushFeedAddress(feedId), [feedId]);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    connection.getAccountInfo(address).then((a) => alive && a && setPrice(decodePriceUpdate(a.data)));
    const sub = connection.onAccountChange(address, (a) => setPrice(decodePriceUpdate(a.data)));
    return () => {
      alive = false;
      connection.removeAccountChangeListener(sub).catch(() => {});
    };
  }, [connection, address, enabled]);
  return price;
}

/**
 * Live Pyth price: every second from Hermes through /api/prices when the app has
 * an API key, otherwise from the devnet push-feed account.
 */
export function useOraclePrice(feedId: string): OraclePrice | null {
  const live = useLivePrice(feedId);
  const push = usePushPrice(feedId, live.available === false && feedId !== "");
  return live.available && live.price ? live.price : push;
}

/** Test-USDC balance of the connected wallet (null while unknown or disconnected). */
export function useUsdcBalance(): { balance: number | null; reload: () => void } {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [balance, setBalance] = useState<number | null>(null);
  const reload = useCallback(() => {
    if (!publicKey) return;
    const ata = getAssociatedTokenAddressSync(USDC_MINT, publicKey);
    connection
      .getTokenAccountBalance(ata)
      .then((r) => setBalance(Number(r.value.amount) / 10 ** USDC_DECIMALS))
      .catch(() => setBalance(0)); // no token account yet
  }, [connection, publicKey]);
  useEffect(() => {
    if (!publicKey) return;
    reload();
    const sub = connection.onAccountChange(getAssociatedTokenAddressSync(USDC_MINT, publicKey), () => reload());
    return () => {
      connection.removeAccountChangeListener(sub).catch(() => {});
    };
  }, [connection, publicKey, reload]);
  return { balance: publicKey ? balance : null, reload };
}
