"use client";

import { ArrowRight } from "lucide-react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { useRef, type CSSProperties } from "react";
import { CATEGORY } from "@/lib/brand";
import { FluidBg } from "./fluid-bg";
import { HeliusLogo, PhoenixLogo, PythLogo, SolanaLogo } from "./partner-logos";

const rise = (ms: number) => ({ "--delay": `${ms}ms` }) as CSSProperties;

// What the product actually runs on (we use these; none of them sponsors us, hence "Built with").
// Phoenix: the hedge page reads Phoenix perp positions from its public API.
const BUILT_WITH = [
  { name: "Solana", href: "https://solana.com", Logo: SolanaLogo, h: "h-[1.05rem]" },
  { name: "Pyth Network", href: "https://pyth.network", Logo: PythLogo, h: "h-[1.4rem]" },
  { name: "Phoenix", href: "https://phoenix.trade", Logo: PhoenixLogo, h: "h-[1.15rem]" },
  { name: "Helius", href: "https://www.helius.dev", Logo: HeliusLogo, h: "h-[1.6rem]" },
];

/**
 * Hero: centred headline and line, one button and one link, over "where it lands" in liquid
 * (a bell-curve body of ink with a price droplet landing on it); what it's built with sits on
 * the deep blue at the bottom.
 * One screen tall, with type and spacing that also scale with screen height; it grows (never
 * clips) if a very short screen needs more room. It tucks up under the transparent header, so
 * the light and the liquid run to the top of the screen; padding keeps the content in place.
 * One-shot entrance: headline, line, actions, then the built-with row rise in a short stagger.
 * Scroll-linked exit: as the hero leaves, the words drift up and fade a little faster than
 * the page, and the liquid sinks slower behind them (parallax), so the page peels away from
 * the background instead of sliding as one sheet. Transform and opacity only.
 */
export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const contentY = useTransform(p, [0, 1], [0, reduce ? 0 : -90]);
  const contentO = useTransform(p, [0, 0.65], [1, reduce ? 1 : 0]);
  const bgY = useTransform(p, [0, 1], [0, reduce ? 0 : 220]);
  const bgO = useTransform(p, [0, 1], [1, reduce ? 1 : 0.35]);
  return (
    <section ref={ref} className="relative isolate -mt-[calc(3.5rem+1px)] flex min-h-svh flex-col overflow-hidden pt-[calc(3.5rem+1px)]">
      {/* The liquid fades into the page at the hero's foot (a mask on a layer that doesn't move,
          so the fade stays put while the liquid sinks behind it): no hard edge into the next section. */}
      <div className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_78%,transparent)]">
        <motion.div className="absolute inset-0" style={{ y: bgY, opacity: bgO }}>
          {/* A light blur gives the soft, out-of-focus look; the slight scale hides the blurred edges. */}
          <FluidBg className="h-full w-full scale-105 blur-[0.12rem]" />
        </motion.div>
      </div>

      {/* A soft light from above: a wide, faint cone of brand blue onto the headline, so the
          top half is lit like the liquid below instead of flat black. Static, one gradient. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[75%] bg-[radial-gradient(55%_60%_at_50%_-8%,rgb(119_76_255/0.16),rgb(119_76_255/0.05)_45%,transparent_75%)]" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[45%] bg-[radial-gradient(22%_50%_at_50%_-10%,rgb(184_160_255/0.12),transparent_80%)]" />
      {/* Film grain: a barely visible noise over the whole hero, so black reads as rich black. */}
      <div aria-hidden className="hero-grain pointer-events-none absolute inset-0 -z-10" />

      <motion.div
        style={{ y: contentY, opacity: contentO }}
        className="mx-auto flex w-full max-w-[77.5rem] flex-1 flex-col items-center px-5 pt-[clamp(3.5rem,14vh,9.5rem)] text-center sm:px-8"
      >
        <h1 className="rise max-w-[15ch] text-[clamp(2.75rem,min(7.4vw,11vh),6.5rem)] leading-[0.98] font-medium tracking-[-0.05em] text-balance" style={rise(0)}>
          {CATEGORY}
        </h1>
        <p className="rise mt-[clamp(1rem,2.8vh,1.75rem)] max-w-[50ch] text-[0.9375rem] leading-relaxed text-pretty text-muted sm:text-base" style={rise(80)}>
          Trade which way a price goes and how much it moves, on one curve. Your max loss is set before you sign, and you&apos;re paid by how close it lands.
        </p>
        {/* Over the colourful liquid: a solid white primary and a frosted-glass secondary. */}
        <div data-fluid-ceiling className="rise mt-[clamp(1.25rem,4vh,2.25rem)] flex flex-wrap items-center justify-center gap-3" style={rise(160)}>
          <Link
            href="/start"
            className="pressable inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-5 text-sm font-medium text-canvas shadow-[0_8px_30px_-8px_rgb(255_255_255/0.35)] transition-[background-color,transform] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink [@media(hover:hover)]:hover:bg-ink-2"
          >
            Start trading
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
          <Link
            href="/markets"
            className="pressable inline-flex h-10 items-center rounded-full bg-white/[0.06] px-5 text-sm font-medium text-ink ring-1 ring-white/15 backdrop-blur-md transition-[background-color,transform] duration-150 ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink [@media(hover:hover)]:hover:bg-white/[0.12]"
          >
            View markets
          </Link>
        </div>

        {/* What it runs on, at the foot of the valley between the hills. */}
        <div className="rise relative mt-auto flex flex-col items-center gap-[clamp(0.6rem,1.6vh,1rem)] pt-[clamp(1.5rem,6vh,2.5rem)] pb-[clamp(1.25rem,4vh,2.5rem)]" style={rise(260)}>
          <p className="text-xs font-medium text-ink/70">Built with</p>
          <ul className="flex flex-wrap items-center justify-center gap-x-12 gap-y-4 text-ink/80">
            {BUILT_WITH.map(({ name, href, Logo, h }) => (
              <li key={name}>
                <a href={href} target="_blank" rel="noopener noreferrer" aria-label={name} className="block transition-colors duration-150 [@media(hover:hover)]:hover:text-ink">
                  <Logo className={`${h} w-auto`} />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </motion.div>
    </section>
  );
}
