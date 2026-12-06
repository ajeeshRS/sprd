"use client";

import { create } from "zustand";

/**
 * Positions this browser just claimed. A claim closes the position account, and a closed
 * account doesn't fire the program-account subscription (its owner is no longer our
 * program), so without this the claimed position lingers, Claim button and all, until
 * the next slow poll. Position hooks filter these out as soon as the claim confirms.
 */
export const useClaimed = create<{ ids: ReadonlySet<string>; add: (ids: string[]) => void }>((set) => ({
  ids: new Set(),
  add: (ids) => set((s) => ({ ids: new Set([...s.ids, ...ids]) })),
}));
