"use client";

import { Menu } from "@base-ui/react/menu";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";
import dep from "@/lib/chain/devnet.json";
import { Wordmark } from "./brand/mark";
import { ConnectDialog, WalletButton } from "./wallet/wallet-ui";

// The product is trading the curve. Hedge sits at the top too: it's the perps tie-in
// (Phoenix), the feature the hackathon track is about. The quieter uses of the curve sit
// under More, so the bar still reads as one product.
const LINKS = [
  { label: "Markets", href: "/markets" },
  { label: "Hedge", href: "/hedge" },
  { label: "Portfolio", href: "/portfolio" },
  { label: "Get started", href: "/start" },
];

type MenuLink = { label: string; hint: string; href: string };

const MORE: MenuLink[] = [
  { label: "Back a market", hint: "Fund a pool, with your worst case fixed up front", href: "/back" },
  { label: "Forecasts", hint: "Every curve as a live, on-chain price and volatility forecast", href: "/forecasts" },
];

const LEARN: MenuLink[] = [
  { label: "How it works", hint: "One curve, one pool, every range", href: "/#how" },
  { label: "Source on GitHub", hint: "Program, keeper and app, open source", href: "https://github.com/ajeeshRS/sprd" },
  { label: "Program on devnet", hint: "The Anchor program on Solana Explorer", href: `https://explorer.solana.com/address/${dep.programId}?cluster=devnet` },
  { label: "Distribution markets", hint: "The Paradigm paper behind it", href: "https://www.paradigm.xyz/2024/12/distribution-markets" },
  { label: "Pyth price feeds", hint: "Where every market settles", href: "https://www.pyth.network/price-feeds" },
];

// Plain text links; the hover background is one shared highlight that glides between them.
const navItem =
  "relative z-10 inline-flex h-8 items-center gap-1 rounded-full px-3 text-[0.8125rem] text-ink-2 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-you/50 [@media(hover:hover)]:hover:text-ink";

/**
 * A hover menu. One persistent highlight glides between items, following the pointer or
 * keyboard focus. A spring keeps its velocity when retargeted, so sweeping across items
 * reads as one continuous glide instead of an ease-out that brakes on every row. When it
 * appears (from hidden) it snaps into place and only fades in.
 */
function NavMenu({
  label,
  items,
  width = "w-72",
  onHover,
}: {
  label: string;
  items: MenuLink[];
  width?: string;
  /** Moves the nav bar's gliding highlight onto this trigger. */
  onHover?: (el: HTMLElement) => void;
}) {
  const [hl, setHl] = useState({ top: 0, height: 0, on: false, snap: true });
  const reduce = useReducedMotion();
  const moveTo = (el: HTMLElement) => setHl((h) => ({ top: el.offsetTop, height: el.offsetHeight, on: true, snap: !h.on }));
  return (
    <Menu.Root>
      <Menu.Trigger openOnHover delay={60} className={navItem} onPointerEnter={(e) => onHover?.(e.currentTarget)} onFocus={(e) => onHover?.(e.currentTarget)}>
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
/**
 * Clear at the top of the page, so the hero's light runs behind it; frosted glass once you
 * scroll, with no bottom line. The links sit in a centred glass pill.
 */
export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const reduce = useReducedMotion();
  const [bar, setBar] = useState({ left: 0, width: 0, on: false, snap: true });
  const moveBar = (el: HTMLElement) => setBar((h) => ({ left: el.offsetLeft, width: el.offsetWidth, on: true, snap: !h.on }));
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header
      className={`sticky top-0 z-40 border-b border-transparent transition-[background-color,backdrop-filter] duration-300 ease-[var(--ease-out)] ${
        scrolled ? "bg-canvas/70 backdrop-blur-xl backdrop-saturate-150" : "bg-transparent"
      }`}
    >
      <div className="mx-auto grid h-14 max-w-[77.5rem] grid-cols-[1fr_auto_1fr] items-center gap-6 px-5 sm:px-8">
        <Link href="/" aria-label={`${BRAND} home`} className="shrink-0 justify-self-start">
          <Wordmark />
        </Link>
        <nav onPointerLeave={() => setBar((h) => ({ ...h, on: false }))} className="relative hidden items-center gap-0.5 md:flex">
          {/* One highlight glides between the links (a spring keeps its speed between items,
              so a sweep reads as one motion); it snaps in place when it first appears. */}
          <motion.span
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-0 h-8 -translate-y-1/2 rounded-full bg-white/[0.07]"
            initial={false}
            animate={{ x: bar.left, width: bar.width, opacity: bar.on ? 1 : 0 }}
            transition={
              bar.snap || reduce
                ? { duration: 0, opacity: { duration: reduce ? 0 : 0.15 } }
                : { type: "spring", visualDuration: 0.25, bounce: 0, opacity: { duration: 0.15 } }
            }
          />
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={navItem} onPointerEnter={(e) => moveBar(e.currentTarget)} onFocus={(e) => moveBar(e.currentTarget)}>
              {l.label}
            </Link>
          ))}
          <NavMenu label="More" items={MORE} width="w-80" onHover={moveBar} />
          <NavMenu label="Learn" items={LEARN} onHover={moveBar} />
        </nav>
        <div className="col-start-3 justify-self-end">
          <WalletButton />
        </div>
      </div>
      <ConnectDialog />
    </header>
  );
}
