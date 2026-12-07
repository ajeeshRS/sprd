import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { PIXEL_COIN, PIXEL_EYE, PIXEL_POOL, PIXEL_RANGE, PixelObject } from "./pixel-object";
import { Reveal } from "./reveal";

// The product's four uses of one curve, each a door into the app.
const USES = [
  {
    map: PIXEL_RANGE,
    title: "Trade a price",
    body: "Higher, Lower, Calm or Wild in one tap, or drag any range. What you pay is your max loss, shown before you sign.",
    href: "/markets",
    cta: "Open markets",
  },
  {
    map: PIXEL_COIN,
    title: "Hedge a perp",
    body: "Load a Phoenix position and get the curve that pays where it loses at the close. Your perp isn't touched.",
    href: "/hedge",
    cta: "Hedge a position",
  },
  {
    map: PIXEL_POOL,
    title: "Back a market",
    body: "Fund a pool and be the other side of every trade. Your worst case is the backing, fixed when you open it.",
    href: "/back",
    cta: "Back a market",
  },
  {
    map: PIXEL_EYE,
    title: "Read the forecast",
    body: "Every market's curve is a live forecast of price and volatility, priced by traders and readable by any program.",
    href: "/forecasts",
    cta: "See forecasts",
  },
];

/** What you can do with the curve: four cards, each with a pixel object that assembles as it scrolls in. */
export function Features() {
  return (
    <section className="mx-auto w-full max-w-[70rem] px-6 py-24 sm:px-12 lg:px-16">
      <Reveal>
        <h2 className="max-w-[20ch] text-[clamp(1.75rem,3.2vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.04em]">Built around one curve</h2>
        <p className="mt-3 max-w-[52ch] text-base leading-relaxed text-ink-2">
          Every market is one live curve of where a price will land, settled by Pyth. Here&apos;s what you can do with it.
        </p>
      </Reveal>
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {USES.map((u, i) => (
          <Reveal key={u.title} delay={i * 0.06}>
            <Link
              href={u.href}
              className="card group flex h-full flex-col p-5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-you [@media(hover:hover)]:hover:border-ghost"
            >
              <div className="grid h-24 place-items-center">
                <PixelObject map={u.map} className="h-20 w-20" />
              </div>
              <h3 className="mt-3 text-base font-semibold tracking-[-0.02em]">{u.title}</h3>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted">{u.body}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-ink-2 transition-colors duration-150 group-hover:text-ink">
                {u.cta}
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 ease-[var(--ease-out)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
              </span>
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
