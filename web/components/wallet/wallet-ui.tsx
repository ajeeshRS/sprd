"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { ArrowUpRight, ChevronDown, Copy, Droplets, LogOut } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { shortAddr } from "@/lib/chain/codec";
import { useUsdcBalance } from "@/lib/chain/hooks";

/** Anything can ask for the connect dialog (e.g. a one-tap move while disconnected). */
export const useConnectDialog = create<{ open: boolean; setOpen: (o: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

export function ConnectDialog() {
  const { open, setOpen } = useConnectDialog();
  const { wallets, select } = useWallet();
  const ready = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] transition-opacity duration-200 ease-[var(--ease-out)] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[min(92vw,23.75rem)] -translate-x-1/2 -translate-y-1/2 card p-6 shadow-[0_32px_64px_-24px_rgb(0_0_0/0.35)] transition-[opacity,scale] duration-200 ease-[var(--ease-out)] data-[ending-style]:scale-[0.96] data-[ending-style]:opacity-0 data-[ending-style]:duration-150 data-[starting-style]:scale-[0.96] data-[starting-style]:opacity-0 motion-reduce:transition-opacity">
          <Dialog.Title className="text-xl font-medium tracking-[-0.03em]">Connect a wallet</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-muted">Devnet only. Nothing here touches real funds.</Dialog.Description>
          <div className="mt-5 flex flex-col gap-2">
            {ready.length === 0 && (
              <a
                href="https://phantom.com/download"
                target="_blank"
                rel="noopener noreferrer"
                className="pressable flex items-center justify-between rounded-xl bg-raised px-4 py-3 text-sm ring-1 ring-inset ring-line [@media(hover:hover)]:hover:bg-sunken"
              >
                No Solana wallet found. Get Phantom
                <ArrowUpRight className="h-4 w-4 text-muted" aria-hidden />
              </a>
            )}
            {ready.map((w) => (
              <button
                key={w.adapter.name}
                onClick={() => {
                  select(w.adapter.name);
                  setOpen(false);
                }}
                className="pressable flex items-center gap-3 rounded-xl bg-raised px-4 py-3 text-left text-[0.9375rem] font-medium ring-1 ring-inset ring-line [@media(hover:hover)]:hover:bg-sunken"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={w.adapter.icon} alt="" className="h-7 w-7 rounded-lg" />
                {w.adapter.name}
                <span className="ml-auto text-xs text-muted">Detected</span>
              </button>
            ))}
          </div>
          <Dialog.Close className="pressable absolute top-4 right-4 grid h-9 w-9 place-items-center rounded-full text-muted [@media(hover:hover)]:hover:bg-sunken" aria-label="Close">
            ✕
          </Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export async function requestFaucet(owner: string): Promise<string> {
  const r = await fetch("/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner }) });
  const j = (await r.json()) as { message?: string; error?: string };
  if (!r.ok) throw new Error(j.error ?? "Faucet failed");
  return j.message ?? "Sent";
}

export function WalletButton() {
  const { publicKey, connecting, disconnect, wallet } = useWallet();
  const setOpen = useConnectDialog((s) => s.setOpen);
  const { balance, reload } = useUsdcBalance();
  const [funding, setFunding] = useState(false);

  if (!publicKey) {
    return (
      <Button size="sm" onClick={() => setOpen(true)} disabled={connecting} className="h-8 rounded-full px-4 text-[0.8125rem]">
        {connecting ? "Connecting…" : "Connect wallet"}
      </Button>
    );
  }
  const addr = publicKey.toBase58();
  const fund = async () => {
    setFunding(true);
    const id = toast.loading("Sending test USDC…");
    try {
      toast.success(await requestFaucet(addr), { id });
      reload();
    } catch (e) {
      toast.error((e as Error).message, { id });
    } finally {
      setFunding(false);
    }
  };
  return (
    <div className="flex shrink-0 items-center gap-2">
      {/* The moodboard's white "Deposit" pill: on devnet, deposits are the faucet. */}
      <button
        onClick={fund}
        disabled={funding}
        className="pressable hidden h-8 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[0.8125rem] font-medium whitespace-nowrap text-canvas disabled:opacity-50 lg:inline-flex [@media(hover:hover)]:hover:bg-ink-2"
      >
        <Droplets className="h-3.5 w-3.5" aria-hidden />
        Get test USDC
      </button>
      <Menu.Root>
        <Menu.Trigger className="pressable inline-flex h-8 shrink-0 items-center gap-2 rounded-full bg-raised px-3 whitespace-nowrap text-[0.8125rem] ring-1 ring-inset ring-line [@media(hover:hover)]:hover:bg-sunken">
          {wallet && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={wallet.adapter.icon} alt="" className="h-4 w-4 rounded" />
          )}
          <span className="tnum">{balance === null ? "…" : `${balance.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC`}</span>
          <span className="hidden text-muted xl:inline">{shortAddr(addr)}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner sideOffset={8} align="end" className="z-50">
            <Menu.Popup className="min-w-52 origin-[var(--transform-origin)] rounded-2xl border border-line bg-surface p-1.5 text-sm shadow-[0_16px_40px_-12px_rgb(0_0_0/0.25)] ring-1 ring-line transition-[opacity,scale] duration-150 ease-[var(--ease-out)] data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.97] data-[starting-style]:opacity-0">
              <Menu.Item onClick={fund} disabled={funding} className="flex cursor-default items-center gap-2 rounded-xl px-3 py-2 outline-none select-none data-[highlighted]:bg-raised data-[disabled]:opacity-40">
                <Droplets className="h-4 w-4 text-muted" aria-hidden />
                Get test USDC + SOL
              </Menu.Item>
              <Menu.Item
                onClick={() => {
                  navigator.clipboard.writeText(addr);
                  toast("Address copied");
                }}
                className="flex cursor-default items-center gap-2 rounded-xl px-3 py-2 outline-none select-none data-[highlighted]:bg-raised"
              >
                <Copy className="h-4 w-4 text-muted" aria-hidden />
                Copy address
                <span className="ml-auto pl-3 text-xs text-muted">{shortAddr(addr)}</span>
              </Menu.Item>
              <Menu.Separator className="mx-2 my-1 h-px bg-line" />
              <Menu.Item onClick={() => disconnect()} className="flex cursor-default items-center gap-2 rounded-xl px-3 py-2 text-loss outline-none select-none data-[highlighted]:bg-raised">
                <LogOut className="h-4 w-4" aria-hidden />
                Disconnect
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}
