"use client";

import { create } from "zustand";
import type { Gaussian } from "./dm";

/**
 * Trades signed but not yet confirmed, so the tape can show them at once
 * ("Confirming…") instead of after the next account refresh.
 */
export type PendingTrade = { key: string; market: string; label: string; target: Gaussian; cost: number };

export const usePending = create<{
  items: PendingTrade[];
  add: (t: PendingTrade) => void;
  remove: (key: string) => void;
}>((set) => ({
  items: [],
  add: (t) => set((s) => ({ items: [...s.items, t] })),
  remove: (key) => set((s) => ({ items: s.items.filter((i) => i.key !== key) })),
}));
