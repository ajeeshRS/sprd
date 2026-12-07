import { ArrowUpRight } from "lucide-react";
import { Reveal } from "./reveal";

type Stat = {
  figure: string;
  label: string;
  body: string;
  answer: string;
  source: { label: string; href: string };
};

// Three numbers, each with a source a judge can open. Checked 2026-12-07; the Polymarket count
// is a live market, so recheck it before changing the copy.
const STATS: Stat[] = [
  {
    figure: "$19B",
    label: "liquidated in one day",
    body: "On Oct 10, 2025, one sell-off force-closed leveraged positions belonging to about 1.6 million traders.",
    answer: "On Spread, what you pay is your max loss, set before you sign. Nothing gets liquidated.",
    source: {
      label: "CoinGlass, via Investopedia, Oct 2025",
      href: "https://finance.yahoo.com/news/heres-investors-know-weekends-massive-170219939.html",
    },
  },
  {
    figure: "47",
    label: "markets for one question",
    body: "Polymarket splits “What price will Bitcoin hit in 2026?” into 47 yes/no markets, each with its own order book.",
    answer: "On Spread, one pool prices every range of the question.",
    source: {
      label: "Polymarket, Dec 2026",
      href: "https://polymarket.com/event/what-price-will-bitcoin-hit-before-2027",
    },
  },
  {
    figure: "$45B",
    label: "of Bitcoin options on one exchange",
    body: "Deribit held about $45B of the roughly $50B in Bitcoin options open on crypto exchanges. Trading volatility means an offchain desk.",
    answer: "On Spread, Calm and Wild trade how much a price moves, on Solana.",
    source: {
      label: "The Block, Jul 2025",
      href: "https://www.theblock.co/post/364442/bitcoin-options-exposure-tops-57-billion-amid-soaring-institutional-hedging-demand",
    },
  },
];

/** The problem, in three sourced numbers, each answered by what Spread does instead. */
export function Problem() {
  return (
    <section className="mx-auto w-full max-w-[70rem] px-6 py-24 sm:px-12 lg:px-16" aria-labelledby="problem-h">
      <Reveal>
        <h2 id="problem-h" className="max-w-[20ch] text-[clamp(1.75rem,3.2vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.04em]">
          What traders deal with today
        </h2>
        <p className="mt-3 max-w-[52ch] text-base leading-relaxed text-ink-2">
          Perps can wipe you out on one wick, bracket markets split the money across separate books, and volatility trades offchain.
        </p>
      </Reveal>
      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {STATS.map((s, i) => (
          <Reveal key={s.figure} delay={i * 0.06} className="card flex flex-col p-5">
            <p className="tnum text-[clamp(2.25rem,4vw,3rem)] leading-none font-semibold tracking-[-0.045em]">{s.figure}</p>
            <h3 className="mt-2 text-base font-semibold tracking-[-0.02em]">{s.label}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.body}</p>
            <p className="mt-4 flex-1 border-t border-line pt-4 text-sm leading-relaxed text-ink-2">{s.answer}</p>
            <a
              href={s.source.href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-1 self-start text-xs text-muted transition-colors duration-150 [@media(hover:hover)]:hover:text-ink"
            >
              {s.source.label}
              <ArrowUpRight className="h-3 w-3" aria-hidden />
            </a>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
