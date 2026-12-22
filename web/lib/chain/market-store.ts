"use client";

import type { Connection, PublicKey } from "@solana/web3.js";
import { decodeMarket, type Market } from "../markets";
import { programFor } from "./program";

/**
 * One shared copy of the market list for the whole app, so ten components showing
 * markets cost one RPC read, not ten. The program keeps every market it ever opened
 * (thousands), so reads are split by status:
 *   - open markets (a few hundred): every OPEN_MS while any component watches;
 *   - settled markets (the long tail): every SETTLED_MS, only while a component asks
 *     for them (closed lists, forecasts, backers);
 * Concurrent requests share one read. Polls pause while the tab is hidden. (The landing
 * page's settled count comes from /api/stats, cached at the edge, not from here.)
 */
const OPEN_MS = 20_000;
const SETTLED_MS = 5 * 60_000;
const STATUS_OFFSET = 273; // Market::status (the keeper filters on the same offset)
const OPEN = "1"; // base58 of byte 0
const SETTLED = "2"; // base58 of byte 1

type Listener = () => void;
type State = { open: Market[] | null; settled: Market[] | null; error: string | null };

let connection: Connection | null = null;
let state: State = { open: null, settled: null, error: null };
const listeners = new Set<Listener>();
const want = { open: 0, settled: 0 };
let openInFlight: Promise<void> | null = null;
let slowInFlight: Promise<void> | null = null;
let openTimer: ReturnType<typeof setInterval> | null = null;
let slowTimer: ReturnType<typeof setInterval> | null = null;
let lastSlow = 0;

const emit = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const visible = () => typeof document === "undefined" || document.visibilityState === "visible";
const decodeAll = (rows: { publicKey: PublicKey; account: unknown }[]) =>
  rows.map((a) => decodeMarket(a.publicKey.toBase58(), a.account as never)).filter((m): m is Market => m !== null);

function loadOpen(): Promise<void> {
  openInFlight ??= readOpen().finally(() => (openInFlight = null));
  return openInFlight;
}

function loadSlow(): Promise<void> {
  slowInFlight ??= readSettled().finally(() => (slowInFlight = null));
  return slowInFlight;
}

async function readOpen() {
  if (!connection) return;
  try {
    const before = state.open;
    const open = decodeAll(await programFor(connection).account.market.all([{ memcmp: { offset: STATUS_OFFSET, bytes: OPEN } }]));
    // Markets that just settled left the open list: fetch just those, so closed lists stay current between slow reads.
    const gone = before?.filter((m) => !open.some((o) => o.id === m.id)) ?? [];
    let settled = state.settled;
    if (gone.length && settled) {
      const fresh = await programFor(connection).account.market.fetchMultiple(gone.map((m) => m.id));
      const now = gone.flatMap((m, i) => (fresh[i] ? [decodeMarket(m.id, fresh[i] as never)] : [])).filter((m): m is Market => m !== null);
      settled = [...settled.filter((m) => !now.some((n) => n.id === m.id)), ...now];
    }
    emit({ open, settled, error: null });
  } catch (e) {
    emit({ error: (e as Error).message });
  }
}

async function readSettled() {
  if (!connection || want.settled === 0) return;
  lastSlow = Date.now();
  try {
    const settled = decodeAll(await programFor(connection).account.market.all([{ memcmp: { offset: STATUS_OFFSET, bytes: SETTLED } }]));
    emit({ settled });
  } catch (e) {
    emit({ error: (e as Error).message });
  }
}

function onVisible() {
  if (!visible()) return;
  if (want.open > 0) loadOpen();
  if (want.settled > 0 && Date.now() - lastSlow > SETTLED_MS) loadSlow();
}

function schedule() {
  const anyOpen = want.open > 0;
  const anySlow = want.settled > 0;
  if (anyOpen && !openTimer) openTimer = setInterval(() => visible() && loadOpen(), OPEN_MS);
  if (!anyOpen && openTimer) {
    clearInterval(openTimer);
    openTimer = null;
  }
  if (anySlow && !slowTimer) slowTimer = setInterval(() => visible() && loadSlow(), SETTLED_MS);
  if (!anySlow && slowTimer) {
    clearInterval(slowTimer);
    slowTimer = null;
  }
}

export type Scope = "open" | "all";

/** Start watching; returns the stop function. "all" adds settled markets. */
export function watchMarkets(conn: Connection, scope: Scope, listener: Listener): () => void {
  if (connection !== conn) {
    connection = conn;
    state = { open: null, settled: null, error: null };
    lastSlow = 0;
  }
  listeners.add(listener);
  want.open++;
  if (scope === "all") want.settled++;
  if (typeof document !== "undefined" && listeners.size === 1) document.addEventListener("visibilitychange", onVisible);
  schedule();
  if (state.open === null) loadOpen();
  if (scope === "all" && (state.settled === null || Date.now() - lastSlow > SETTLED_MS)) loadSlow();
  return () => {
    listeners.delete(listener);
    want.open--;
    if (scope === "all") want.settled--;
    if (typeof document !== "undefined" && listeners.size === 0) document.removeEventListener("visibilitychange", onVisible);
    schedule();
  };
}

export const marketState = () => state;
export const reloadMarkets = () => loadOpen();
