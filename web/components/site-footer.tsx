import Link from "next/link";
import { DotMark } from "@/components/brand/dot-mark";
import { Reveal } from "@/components/landing/reveal";
import { BRAND, CATEGORY, SHORT } from "@/lib/brand";
import dep from "@/lib/chain/devnet.json";

type FooterLink = { label: string; href: string };

const COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Markets", href: "/markets" },
      { label: "Hedge a perp", href: "/hedge" },
      { label: "Back a market", href: "/back" },
      { label: "Forecasts", href: "/forecasts" },
      { label: "Portfolio", href: "/portfolio" },
    ],
  },
  {
    title: "Markets",
    links: [
      { label: "15-min crypto", href: "/markets" },
      { label: "Hourly crypto", href: "/markets" },
      { label: "US stocks (TSLA, QQQ)", href: "/markets" },
    ],
  },
  {
    title: "Proof",
    links: [
      { label: "Program on devnet", href: `https://explorer.solana.com/address/${dep.programId}?cluster=devnet` },
      { label: "Distribution markets paper", href: "https://www.paradigm.xyz/2024/12/distribution-markets" },
    ],
  },
  {
    title: "Built on",
    links: [
      { label: "Solana", href: "https://solana.com" },
      { label: "Pyth", href: "https://pyth.network" },
      { label: "Phoenix", href: "https://phoenix.trade" },
      { label: "Anchor", href: "https://www.anchor-lang.com" },
    ],
  },
];

const pill =
  "pressable inline-flex h-11 items-center justify-center rounded-full px-5 text-[0.9375rem] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

function FooterLinkItem({ label, href }: FooterLink) {
  const external = href.startsWith("http");
  const cls = "text-muted transition-colors duration-150 [@media(hover:hover)]:hover:text-ink";
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {label}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {label}
    </Link>
  );
}

/** Closing call to action, the mark as a glowing halftone, and the site map. */
export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-canvas text-ink">
      <div className="mx-auto max-w-[77.5rem] px-5 sm:px-8">
        <div className="grid items-center gap-6 pt-14 lg:grid-cols-12 lg:pt-16">
          <Reveal className="lg:col-span-5">
            <h2 className="max-w-[14ch] text-[clamp(1.875rem,3.4vw,2.75rem)] leading-[1.04] font-semibold tracking-[-0.045em]">
              Make your first trade in one tap.
            </h2>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/start" className={`${pill} btn-glass`}>
                Start trading
              </Link>
              <Link
                href="/#how"
                className={`${pill} bg-raised text-ink ring-1 ring-inset ring-line [@media(hover:hover)]:hover:bg-sunken`}
              >
                How it works
              </Link>
            </div>
            <p className="mt-6 text-sm text-muted">It&apos;s on devnet: grab free test USDC from the wallet menu.</p>
          </Reveal>
          <DotMark className="h-[14rem] w-full sm:h-[17rem] lg:col-span-7 lg:h-[19rem]" />
        </div>

        <div className="grid gap-12 border-t border-line py-10 md:grid-cols-12">
          <div className="md:col-span-4">
            <p className="text-[2rem] leading-none font-semibold tracking-[-0.05em]">
              {SHORT}
              <span className="text-brand-on-dark">.</span>
            </p>
            <p className="mt-3 max-w-[30ch] text-sm leading-relaxed text-muted">
              {BRAND} · {CATEGORY}
            </p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 text-sm sm:grid-cols-4 md:col-span-8">
            {COLUMNS.map((col) => (
              <div key={col.title}>
                <p className="font-medium text-ink">{col.title}</p>
                <ul className="mt-5 flex flex-col gap-3.5">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      <FooterLinkItem {...l} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="flex flex-wrap justify-between gap-3 border-t border-line py-5 text-xs text-ghost">
          <span>Running on Solana devnet with test USDC. Not financial advice.</span>
          <span>© 2026 {SHORT}.</span>
        </div>
      </div>
    </footer>
  );
}
