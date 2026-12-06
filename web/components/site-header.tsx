"use client";

import { Menu } from "@base-ui/react/menu";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { BRAND } from "@/lib/brand";
import dep from "@/lib/chain/devnet.json";
import { Wordmark } from "./brand/mark";
import { ConnectDialog, WalletButton } from "./wallet/wallet-ui";

// The product is trading the curve: Markets and Portfolio stay top level. The other uses
// of the curve sit one level down under Tools, so the bar reads as one product.
const LINKS = [
  { label: "Markets", href: "/markets" },
  { label: "Portfolio", href: "/portfolio" },
  { label: "Get started", href: "/start" },
];

type MenuLink = { label: string; hint: string; href: string };

const TOOLS: MenuLink[] = [
  { label: "Hedge a perp", hint: "Load a Phoenix position, get the curve that pays where it loses", href: "/hedge" },
  { label: "Back a market", hint: "Fund a pool, with your worst case fixed up front", href: "/back" },
  { label: "Forecasts", hint: "Every curve as a live, on-chain price and volatility forecast", href: "/forecasts" },
];

const LEARN: MenuLink[] = [
  { label: "How it works", hint: "One curve, one pool, every range", href: "/#how" },
  { label: "Program on devnet", hint: "The Anchor program on Solana Explorer", href: `https://explorer.solana.com/address/${dep.programId}?cluster=devnet` },
  { label: "Distribution markets", hint: "The Paradigm paper behind it", href: "https://www.paradigm.xyz/2024/12/distribution-markets" },
  { label: "Pyth price feeds", hint: "Where every market settles", href: "https://www.pyth.network/price-feeds" },
];

const navItem =
  "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[0.8125rem] text-ink-2 transition-colors duration-150 [@media(hover:hover)]:hover:bg-raised [@media(hover:hover)]:hover:text-ink";

/**
 * A hover menu. One persistent highlight glides between items, following the pointer or
 * keyboard focus. A spring keeps its velocity when retargeted, so sweeping across items
 * reads as one continuous glide instead of an ease-out that brakes on every row. When it
 * appears (from hidden) it snaps into place and only fades in.
 */
function NavMenu({ label, items, width = "w-72" }: { label: string; items: MenuLink[]; width?: string }) {
  const [hl, setHl] = useState({ top: 0, height: 0, on: false, snap: true });
  const reduce = useReducedMotion();
  const moveTo = (el: HTMLElement) => setHl((h) => ({ top: el.offsetTop, height: el.offsetHeight, on: true, snap: !h.on }));
  return (
    <Menu.Root>
      <Menu.Trigger openOnHover delay={60} className={navItem}>
        {label}
        <ChevronDown className="h-3.5 w-3.5 text-muted transition-transform duration-200 ease-[var(--ease-out)] [[data-popup-open]>&]:rotate-180" aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={8} align="start" className="z-50">
          <Menu.Popup
            onPointerLeave={() => setHl((h) => ({ ...h, on: false }))}
            className={`relative ${width} origin-[var(--transform-origin)] rounded-2xl border border-line bg-surface p-1.5 shadow-[0_24px_48px_-16px_rgb(0_0_0/0.6)] transition-[opacity,scale] duration-150 ease-[var(--ease-out)] data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.97] data-[starting-style]:opacity-0`}
          >
            <motion.span
              aria-hidden
              className="pointer-events-none absolute inset-x-1.5 top-0 rounded-xl bg-raised"
              initial={false}
              animate={{ y: hl.top, height: hl.height, opacity: hl.on ? 1 : 0 }}
              transition={
                hl.snap || reduce
                  ? { duration: 0, opacity: { duration: reduce ? 0 : 0.12 } }
                  : { type: "spring", visualDuration: 0.22, bounce: 0, opacity: { duration: 0.12 } }
              }
            />
            {items.map((l) => {
              const external = l.href.startsWith("http");
              return (
                <Menu.Item
                  key={l.label}
                  render={external ? <a href={l.href} target="_blank" rel="noopener noreferrer" /> : <Link href={l.href} />}
                  onPointerEnter={(e) => moveTo(e.currentTarget)}
                  onFocus={(e) => moveTo(e.currentTarget)}
                  className="relative flex cursor-default flex-col rounded-xl px-3 py-2.5 outline-none select-none"
                >
                  <span className="flex items-center gap-1 text-[0.8125rem] font-medium text-ink">
                    {l.label}
                    {external && <ArrowUpRight className="h-3.5 w-3.5 text-muted" aria-hidden />}
                  </span>
                  <span className="text-xs text-muted">{l.hint}</span>
                </Menu.Item>
              );
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Trading-app top bar (after SoDEX on the moodboard): compact, hairline edge, menus open on hover. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[77.5rem] items-center gap-6 px-5 sm:px-8">
        <Link href="/" aria-label={`${BRAND} home`} className="shrink-0">
          <Wordmark />
        </Link>
        <nav className="hidden items-center gap-0.5 md:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={navItem}>
              {l.label}
            </Link>
          ))}
          <NavMenu label="Tools" items={TOOLS} width="w-80" />
          <NavMenu label="Learn" items={LEARN} />
        </nav>
        <div className="ml-auto">
          <WalletButton />
        </div>
      </div>
      <ConnectDialog />
    </header>
  );
}
