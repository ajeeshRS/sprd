"use client";

import { clsx } from "clsx";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Mark } from "@/components/brand/mark";
import { useKeeperAsleep } from "@/lib/chain/keeper";
import { useFeaturedMarket } from "./featured-market";
import { Reveal } from "./reveal";

type Action = { title: string; description: string; disabled?: boolean; links?: { actions: { label: string }[] } };

/**
 * Every market is a Solana Action (Blink). This shows what one looks like where it lives:
 * a post on X that unfolds into a card with the four trades priced live. The card is the
 * real action for the featured market, fetched from this site's own /api/actions route.
 */
export function Blinks() {
  const { market: m } = useFeaturedMarket();
  const asleep = useKeeperAsleep();
  const [action, setAction] = useState<Action | null>(null);

  const id = m?.id;
  useEffect(() => {
    if (!id) return;
    let alive = true;
    const load = () =>
      fetch(`/api/actions/m/${id}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((a: Action | null) => alive && a && setAction(a))
        .catch(() => {});
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 20_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [id]);

  return (
    <section className="mx-auto grid w-full max-w-[70rem] items-center gap-10 px-6 py-24 sm:px-12 lg:px-16 lg:grid-cols-[minmax(0,1fr)_24rem]" aria-labelledby="blinks-h">
      <Reveal>
        <h2 id="blinks-h" className="max-w-[18ch] text-[clamp(1.75rem,3.2vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.04em]">
          Trade it from any post
        </h2>
        <p className="mt-3 max-w-[48ch] text-base leading-relaxed text-ink-2">
          Every market is a Solana Action. Share its link on X or in a wallet, and it unfolds into a card with the four trades, priced live.
          One tap, one signature.
        </p>
        <p className="mt-4 text-sm text-muted">
          Served from <code className="rounded bg-raised px-1.5 py-0.5 text-[0.8125rem] text-ink-2">/actions.json</code> and{" "}
          <code className="rounded bg-raised px-1.5 py-0.5 text-[0.8125rem] text-ink-2">/api/actions/m/&lt;market&gt;</code>.
        </p>
      </Reveal>

      <Reveal>
        {/* A post on X, as a Blink client renders it. */}
        <article className="card p-3.5" aria-label="Example post with a Blink">
          <header className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-raised ring-1 ring-line">
              <Mark className="h-5 w-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold">sprd.</span>
              <span className="block text-xs text-muted">@sprd · now</span>
            </span>
          </header>
          <p className="mt-2.5 text-sm text-ink-2">{m ? `Where will ${m.symbol} close? Pick your view right here.` : "Where will SOL close? Pick your view right here."}</p>

          <div className="mt-2.5 overflow-hidden rounded-2xl ring-1 ring-line">
            {m ? (
              // eslint-disable-next-line @next/next/no-img-element -- the action's own generated image
              <img src={`/api/actions/m/${m.id}/image`} alt="" className="aspect-[2.4/1] w-full object-cover object-[center_78%]" />
            ) : (
              <div className={clsx("grid aspect-[2.4/1] w-full place-items-center bg-sunken", !asleep && "animate-pulse motion-reduce:animate-none")}>
                {asleep && <Mark className="h-14 w-14 opacity-80" />}
              </div>
            )}
            <div className="p-3">
              <p className="text-sm font-semibold">{action?.title ?? "Where will SOL land?"}</p>
              <p className="mt-1 line-clamp-2 text-xs text-muted">{action?.description ?? "The crowd's forecast, priced live."}</p>
              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                {(action?.links?.actions ?? [{ label: "Higher" }, { label: "Lower" }, { label: "Calm" }, { label: "Wild" }]).map((a) => (
                  <Link
                    key={a.label}
                    href={m ? `/m/${m.id}` : "/markets"}
                    className="tnum pressable rounded-full bg-ink px-3 py-2 text-center text-xs font-medium text-canvas transition-colors duration-150 [@media(hover:hover)]:hover:bg-ink-2"
                  >
                    {a.label}
                  </Link>
                ))}
              </div>
              <p className="mt-2 text-[0.6875rem] text-ghost">Solana Action · devnet</p>
            </div>
          </div>
        </article>
      </Reveal>
    </section>
  );
}
