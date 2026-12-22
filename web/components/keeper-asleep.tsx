"use client";

import { clsx } from "clsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { useSettledCount } from "@/lib/chain/hooks";
import { useKeeperAsleep } from "@/lib/chain/keeper";
import { curve, type Gaussian } from "@/lib/dm";
import { areaPath, linear, linePath } from "@/lib/geometry";
import { useAnimatedGaussian } from "@/lib/use-animated-gaussian";

const REPO = "https://github.com/ajeeshRS/sprd";
const W = 560;
const H = 230;
const FLOOR = H - 14;
const DOM: [number, number] = [-4.2, 4.2];
const AWAKE_MS = 2200;

const ASLEEP: Gaussian = { mu: 0, sigma: 1.15 };
/** What each poke does: the four trades, then back to bed. */
const POKES: { shape: Gaussian; says: string }[] = [
  { shape: { mu: 1.1, sigma: 0.9 }, says: "Higher? It's my day off." },
  { shape: { mu: -1.1, sigma: 0.9 }, says: "Lower your voice." },
  { shape: { mu: 0, sigma: 0.62 }, says: "I was so Calm." },
  { shape: { mu: 0, sigma: 2 }, says: "Now I'm Wild." },
  { shape: { mu: 0.5, sigma: 1 }, says: "Max loss: my nap." },
];

/** A bell curve, asleep. Poke it and it wakes into one of the four trades, complains, and dozes off. */
function SleepyCurve({ className }: { className?: string }) {
  const [poke, setPoke] = useState<number | null>(null);
  const count = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const awake = poke !== null;
  const g = useAnimatedGaussian(awake ? POKES[poke].shape : ASLEEP);
  const x = linear(DOM, [0, W]);
  const y = linear([0, curve(0, POKES[2].shape, 1) * 1.12], [FLOOR, 8]);
  const f = (v: number) => curve(v, g, 1);
  const cx = x(g.mu);
  const eyes = y(f(g.mu)) + 34;

  const onPoke = () => {
    setPoke(count.current++ % POKES.length);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPoke(null), AWAKE_MS);
  };

  return (
    <button
      type="button"
      onClick={onPoke}
      aria-label="Poke the sleeping curve"
      className={clsx("group relative block w-full cursor-pointer rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-you", className)}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id="sleepy" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--color-brand-light)" />
            <stop offset="1" stopColor="var(--color-brand-deep)" />
          </linearGradient>
        </defs>
        <line x1="0" x2={W} y1={FLOOR} y2={FLOOR} className="stroke-sunken" strokeWidth={2} />
        <g className={awake ? undefined : "snooze"} style={{ transformOrigin: `${cx}px ${FLOOR}px` }}>
          <path d={areaPath(f, x, y, DOM, FLOOR, 160)} className="fill-brand/15" />
          <path d={linePath(f, x, y, DOM, 160)} fill="none" stroke="url(#sleepy)" strokeWidth={3.5} strokeLinecap="round" />
          <g className="stroke-ink" strokeWidth={3} strokeLinecap="round" fill="none">
            {awake ? (
              <>
                <circle cx={cx - 15} cy={eyes} r={3} className="fill-ink" />
                <circle cx={cx + 15} cy={eyes} r={3} className="fill-ink" />
                <path d={`M${cx - 6},${eyes + 17} q6,-6 12,0`} />
              </>
            ) : (
              <>
                <path d={`M${cx - 22},${eyes} q7,6 14,0`} />
                <path d={`M${cx + 8},${eyes} q7,6 14,0`} />
                <circle cx={cx} cy={eyes + 16} r={3} />
              </>
            )}
          </g>
        </g>
        {!awake &&
          [0, 1, 2].map((i) => (
            <text
              key={i}
              x={cx + 46 + i * 20}
              y={eyes - 26 - i * 20}
              className="zzz fill-brand-light font-semibold"
              fontSize={15 + i * 6}
              style={{ animationDelay: `${i * 0.5}s` }}
            >
              z
            </text>
          ))}
      </svg>
      <span className="mt-2 block h-5 text-center text-sm text-muted" aria-live="polite">
        {awake ? <span className="text-ink">&ldquo;{POKES[poke].says}&rdquo;</span> : "Go on, poke it."}
      </span>
    </button>
  );
}

/** Shown in place of live markets once the keeper has stopped (see lib/chain/keeper). */
export function KeeperAsleep({ heading: Heading = "h2", className }: { heading?: "h1" | "h2"; className?: string }) {
  const settled = useSettledCount();
  return (
    <section className={clsx("step-in mx-auto flex w-full max-w-[34rem] flex-col items-center text-center", className)} aria-labelledby="asleep-h">
      <SleepyCurve className="max-w-[26rem]" />
      <Heading id="asleep-h" className="mt-6 text-[clamp(1.625rem,3vw,2.25rem)] leading-[1.1] font-semibold tracking-[-0.035em]">
        The market is taking a nap
      </Heading>
      <p className="mt-3 text-[0.9375rem] leading-relaxed text-pretty text-ink-2">
        A little bot used to open new markets here every 15 minutes, day and night.
        {settled !== null && <span className="tnum"> It settled {settled.toLocaleString("en-US")} of them, then its server time ran out.</span>}
        {settled === null && <> Then its server time ran out.</>} The Solana program is still on devnet, just with nobody ringing the opening bell.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2.5">
        <ButtonLink href="/forecasts" size="sm">
          See how it did
        </ButtonLink>
        <ButtonLink href={REPO} target="_blank" rel="noopener noreferrer" size="sm" intent="secondary">
          Read the code
        </ButtonLink>
      </div>
    </section>
  );
}

/** Pages that need a live market to do anything (start, hedge) show the nap instead once there are none. */
export function AsleepGate({ children }: { children: ReactNode }) {
  return useKeeperAsleep() ? <KeeperAsleep heading="h1" className="px-5 pt-14 pb-24" /> : children;
}
