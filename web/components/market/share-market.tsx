"use client";

import { Menu } from "@base-ui/react/menu";
import { Link2, Share2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { siX } from "simple-icons";
import { toast } from "sonner";
import type { Market } from "@/lib/markets";

/**
 * Share a market. Its page link is also a Blink (via /actions.json), so on X or in a
 * Blink-aware wallet it unfolds into a card with Higher / Lower / Calm / Wild priced live.
 * Styled like the nav menus: the same panel, a label and a hint per item, and one
 * highlight that glides between items (a spring, so a sweep reads as one motion).
 */
export function ShareMarket({ market }: { market: Market }) {
  const reduce = useReducedMotion();
  const [hl, setHl] = useState({ top: 0, height: 0, on: false, snap: true });
  const moveTo = (el: HTMLElement) => setHl((h) => ({ top: el.offsetTop, height: el.offsetHeight, on: true, snap: !h.on }));
  const url = () => `${window.location.origin}/m/${market.id}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url());
      toast.success("Link copied. On X it unfolds as a Blink with the four trades.");
    } catch {
      toast.error("Couldn't copy. Copy the address from your browser instead.");
    }
  };
  const post = () => {
    const text = `Where will ${market.symbol} be at the close? Pick your view:`;
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url())}`, "_blank", "noopener");
  };

  const items: { label: string; hint: string; icon: ReactNode; onClick: () => void }[] = [
    { label: "Copy link", hint: "Unfolds as a Blink on X and in wallets", icon: <Link2 className="h-4 w-4" aria-hidden />, onClick: copy },
    {
      label: "Post on X",
      hint: "Opens a ready-to-send post",
      icon: (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden>
          <path d={siX.path} />
        </svg>
      ),
      onClick: post,
    },
  ];

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Share this market"
        className="pressable inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.06] px-3 text-[0.8125rem] font-medium text-ink ring-1 ring-white/[0.1] transition-colors duration-150 ring-inset [@media(hover:hover)]:hover:bg-white/[0.1] data-[popup-open]:bg-white/[0.1]"
      >
        <Share2 className="h-3.5 w-3.5" aria-hidden />
        Share
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={8} align="end" className="z-50">
          <Menu.Popup
            onPointerLeave={() => setHl((h) => ({ ...h, on: false }))}
            className="relative w-72 origin-[var(--transform-origin)] rounded-2xl border border-line bg-surface p-1.5 shadow-[0_24px_48px_-16px_rgb(0_0_0/0.6)] transition-[opacity,scale] duration-150 ease-[var(--ease-out)] data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.97] data-[starting-style]:opacity-0"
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
            {items.map((it) => (
              <Menu.Item
                key={it.label}
                onClick={it.onClick}
                onPointerEnter={(e) => moveTo(e.currentTarget)}
                onFocus={(e) => moveTo(e.currentTarget)}
                className="relative flex cursor-default items-start gap-3 rounded-xl px-3 py-2.5 outline-none select-none"
              >
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-ink-2 ring-1 ring-white/[0.06] ring-inset">
                  {it.icon}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-[0.8125rem] font-medium text-ink">{it.label}</span>
                  <span className="text-xs text-muted">{it.hint}</span>
                </span>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
