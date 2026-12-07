import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { PIXEL_BELL, PIXEL_COINS, PIXEL_SHIELD, PixelObject } from "./pixel-object";
import { Reveal } from "./reveal";

// The first question about any prediction market: who takes the other side, and why.
const POINTS = [
  {
    map: PIXEL_SHIELD,
    title: "Backers with a capped loss",
    body: "Anyone can open a market and fund its pool. The most a backer can lose is the backing, fixed when the market opens.",
  },
  {
    map: PIXEL_BELL,
    title: "One pool for every range",
    body: "Bracket markets split money across separate yes/no books. Here one pool prices every outcome, so each dollar goes further.",
  },
  {
    map: PIXEL_COINS,
    title: "Paid for by trading",
    body: "Planned: a small fee on each trade, shared between the protocol and the backers of that market.",
  },
];

/** Liquidity and the business model, answered before a judge asks. */
export function Liquidity() {
  return (
    <section className="mx-auto w-full max-w-[70rem] px-6 py-24 sm:px-12 lg:px-16" aria-labelledby="liq-h">
      <Reveal className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="liq-h" className="max-w-[20ch] text-[clamp(1.75rem,3.2vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.04em]">
            Who&apos;s on the other side
          </h2>
          <p className="mt-3 max-w-[52ch] text-base leading-relaxed text-ink-2">Every trade is against the market&apos;s pool, funded by its backers.</p>
        </div>
        <Link href="/back" className="inline-flex items-center gap-1 text-sm font-medium text-ink-2 transition-colors duration-150 hover:text-ink">
          Back a market
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </Reveal>
      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {POINTS.map(({ map, title, body }, i) => (
          <Reveal key={title} delay={i * 0.06} className="card p-5">
            {/* Same pixel objects as the "Built around one curve" cards: they assemble as you scroll. */}
            <div className="grid h-24 place-items-center">
              <PixelObject map={map} className="h-20 w-20" />
            </div>
            <h3 className="mt-3 text-base font-semibold tracking-[-0.02em]">{title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{body}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
