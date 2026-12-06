"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import type { ReactNode } from "react";
import { RPC_URL } from "@/lib/chain/config";

/**
 * Solana connection + wallets. `wallets={[]}`: Phantom, Backpack, Solflare and
 * every other Wallet Standard wallet register themselves, no adapters to list.
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect>
        {children}
      </WalletProvider>
    </ConnectionProvider>
  );
}
