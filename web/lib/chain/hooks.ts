"use client";

import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useClaimed } from "../claimed";
import { decodeMarket, decodePosition, type Market, type Position } from "../markets";
import { decodePriceUpdate, pushFeedAddress, type OraclePrice } from "./codec";
import { PROGRAM_ID, USDC_DECIMALS, USDC_MINT } from "./config";
import { useLivePrice } from "./live-prices";
import { programFor } from "./program";

const POLL_MS = 15_000;

/** Run `load`, then again whenever any account of our program changes (debounced) and on a slow poll. */
function useProgramFeed<T>(load: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; reload: () => void } {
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
  useEffect(() => {
    reload();
    let t: ReturnType<typeof setTimeout> | undefined;
    const sub = connection.onProgramAccountChange(PROGRAM_ID, () => {
      clearTimeout(t);
      t = setTimeout(reload, 400);
    });
    const poll = setInterval(reload, POLL_MS);
    return () => {
      clearTimeout(t);
      clearInterval(poll);
      connection.removeProgramAccountChangeListener(sub).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, reload, ...deps]);
  return { data, error, reload };
}

/** Every market the app can show, newest expiry first. */
export function useMarkets() {
  const { connection } = useConnection();
  return useProgramFeed(async () => {
    const all = await programFor(connection).account.market.all();
    return all
      .map((a) => decodeMarket(a.publicKey.toBase58(), a.account as never))
      .filter((m): m is Market => m !== null)
      .sort((a, b) => a.expiry - b.expiry);
  }, []);
}

export function useMarket(address: string) {
  const { connection } = useConnection();
  return useProgramFeed(async () => {
    const acc = await programFor(connection).account.market.fetch(new PublicKey(address));
    return decodeMarket(address, acc as never);
  }, [address]);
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
  const feed = useProgramFeed(async () => {
    const all = await programFor(connection).account.position.all([{ memcmp: { offset: 8, bytes: market } }]);
    return all.map((a) => decodePosition(a.publicKey.toBase58(), a.account as never));
  }, [market]);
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
