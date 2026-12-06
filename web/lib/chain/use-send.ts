"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import type { PublicKey, Transaction } from "@solana/web3.js";
import { useCallback } from "react";
import { toast } from "sonner";
import { explainError } from "./tx";

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

/**
 * Sign, send and confirm one transaction behind a single toast that updates in
 * place: "Confirm in your wallet" -> `sending` -> `done` (with an explorer link),
 * or one plain-English error. Returns the signature, or null if it failed.
 */
export function useSendTx() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  return useCallback(
    async (build: (owner: PublicKey) => Promise<Transaction>, text: { sending: string; done: string }) => {
      if (!publicKey) return null;
      const id = toast.loading("Confirm in your wallet…");
      try {
        const tx = await build(publicKey);
        const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
        tx.recentBlockhash = blockhash;
        tx.feePayer = publicKey;
        const sig = await sendTransaction(tx, connection);
        toast.loading(text.sending, { id });
        const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
        if (res.value.err) throw new Error(JSON.stringify(res.value.err));
        toast.success(text.done, { id, action: { label: "View", onClick: () => window.open(explorerTx(sig), "_blank", "noopener") } });
        return sig;
      } catch (e) {
        toast.error(explainError(e), { id });
        return null;
      }
    },
    [connection, publicKey, sendTransaction],
  );
}
