"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { createStore, useStore, type StoreApi } from "zustand";

/**
 * Where a range change came from. Motion depends on it: a drag release or a
 * preset click may animate; keyboard and typed input never do (Emil: never
 * animate keyboard-initiated actions).
 */
export type RangeSource = "init" | "drag" | "preset" | "keyboard" | "input";

type RangeState = {
  lo: number;
  hi: number;
  source: RangeSource;
  /** Increments on every commit, so listeners can tell two equal commits apart. */
  version: number;
  view: "curve" | "payout";
  setRange: (lo: number, hi: number, source: RangeSource) => void;
  setView: (view: "curve" | "payout") => void;
};

const RangeContext = createContext<StoreApi<RangeState> | null>(null);

/**
 * One store per market page, created with the real starting range so the
 * server render and hydration agree (a global store would hydrate from zeros).
 */
export function RangeProvider({ lo, hi, children }: { lo: number; hi: number; children: ReactNode }) {
  const [store] = useState(() =>
    createStore<RangeState>()((set) => ({
      lo,
      hi,
      source: "init",
      version: 0,
      view: "curve",
      setRange: (l, h, source) => set((s) => ({ lo: l, hi: h, source, version: s.version + 1 })),
      setView: (view) => set({ view }),
    })),
  );
  return <RangeContext.Provider value={store}>{children}</RangeContext.Provider>;
}

export function useRange<T>(selector: (s: RangeState) => T): T {
  const store = useContext(RangeContext);
  if (!store) throw new Error("useRange must be used inside <RangeProvider>");
  return useStore(store, selector);
}
