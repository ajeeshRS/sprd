"use client";

import { clsx } from "clsx";
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMarkets } from "@/lib/chain/hooks";
import { curve, type Gaussian } from "@/lib/dm";
import { formatUsd } from "@/lib/format";
import { areaPath, linear, linePath } from "@/lib/geometry";
import { moveTarget, quote, type MoveKind } from "@/lib/moves";
import { MOVE_ICONS } from "@/lib/move-icons";
import { useAnimatedGaussian } from "@/lib/use-animated-gaussian";
import { useNow } from "@/lib/use-now";
import { Reveal } from "./reveal";

// The illustration uses a unit crowd curve; the dollar figures come from a live market.
const CROWD: Gaussian = { mu: 0, sigma: 1 };
const SHAPES: Record<MoveKind, Gaussian> = {
  higher: { mu: 0.9, sigma: 1 },
  lower: { mu: -0.9, sigma: 1 },
  calm: { mu: 0, sigma: 0.55 },
  wild: { mu: 0, sigma: 1.7 },
};

const STEPS: { kind: MoveKind; title: string; body: string; Icon: (typeof MOVE_ICONS)[MoveKind] }[] = [
  { kind: "higher", title: "Higher", body: "You think it ends above where the crowd expects. Your curve shifts right; you're paid most if it lands there.", Icon: MOVE_ICONS.higher },
  { kind: "lower", title: "Lower", body: "The mirror image: your curve shifts left, and the payout follows it.", Icon: MOVE_ICONS.lower },
  { kind: "calm", title: "Calm", body: "You think it barely moves. Your curve narrows and gets taller: a big payout if it stays close.", Icon: MOVE_ICONS.calm },
  { kind: "wild", title: "Wild", body: "You think it breaks out, either way. Your curve widens; you win if it lands far from the middle.", Icon: MOVE_ICONS.wild },
];

/** The band between two curves wherever `top` is above `bottom`: one closed shape per stretch. */
function bandPath(top: (v: number) => number, bottom: (v: number) => number, x: (v: number) => number, y: (v: number) => number, [a, b]: [number, number], n = 240) {
  let d = "";
  let run: [number, number][] = [];
  const flush = () => {
    if (run.length > 1) {
      d += `M${run.map(([v, t]) => `${x(v).toFixed(1)},${y(t).toFixed(1)}`).join("L")}`;
      d += `L${[...run].reverse().map(([v]) => `${x(v).toFixed(1)},${y(bottom(v)).toFixed(1)}`).join("L")}Z`;
    }
    run = [];
  };
  for (let i = 0; i <= n; i++) {
    const v = a + ((b - a) * i) / n;
    const t = top(v);
    if (t > bottom(v)) run.push([v, t]);
    else flush();
  }
  flush();
  return d;
}

const W = 640;
const H = 300;
const DOM: [number, number] = [-4.2, 4.2];

/** The pinned stage: the crowd's curve, your curve gliding to each view, and where you profit. */
function Stage({ you }: { you: Gaussian }) {
  const x = linear(DOM, [0, W]);
  const y = linear([0, curve(0, SHAPES.calm, 1) * 1.08], [H - 24, 8]);
  const crowdF = (v: number) => curve(v, CROWD, 1);
  const youF = (v: number) => curve(v, you, 1);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="story-you" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--color-brand-light)" />
          <stop offset="1" stopColor="var(--color-brand-deep)" />
        </linearGradient>
      </defs>
      {/* Pixel floor, echoing the bean machine. */}
      {Array.from({ length: 40 }, (_, i) => (
        <rect key={i} x={i * 16 + 4} y={H - 16} width="8" height="8" className="fill-sunken" />
      ))}
      <path d={areaPath(crowdF, x, y, DOM, H - 24, 200)} className="fill-crowd/10" />
      {/* Where you profit: wherever your curve sits above the crowd's. */}
      <path d={bandPath(youF, crowdF, x, y, DOM)} className="fill-gain/25" />
      <path d={linePath(crowdF, x, y, DOM, 200)} className="fill-none stroke-crowd" strokeWidth={2} strokeDasharray="5 5" />
      <path d={linePath(youF, x, y, DOM, 200)} fill="none" stroke="url(#story-you)" strokeWidth={3.5} strokeLinecap="round" />
    </svg>
  );
}

export function ScrollStory() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLElement | null)[]>([]);
  const { data } = useMarkets();
  const now = useNow();

  // The step crossing the middle of the viewport is the active one.
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  // Real numbers from a live market, when one is open.
  const live = useMemo(() => (data ?? []).find((m) => m.status === "open" && now !== null && m.expiry - now > 60) ?? null, [data, now]);
  const quotes = useMemo(
    () => (live ? Object.fromEntries(STEPS.map((s) => [s.kind, quote(live, moveTarget(live, s.kind))])) : null),
    [live],
  );
  const kind = STEPS[active].kind;

  // Scroll-scrubbed morph: the curve's shape follows the scroll position through the steps,
  // resting on each view while its text is centred and blending between neighbours in the
  // gaps, so scrolling back and forth plays it like a timeline. Reduced motion: the curve
  // snaps to the active step (the glide hook jumps).
  const reduce = useReducedMotion();
  const stepsRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: stepsRef, offset: ["start center", "end center"] });
  const [scrubbed, setScrubbed] = useState<Gaussian>(SHAPES.higher);
  useMotionValueEvent(scrollYProgress, "change", (p) => {
    const f = Math.min(STEPS.length - 1, Math.max(0, p * STEPS.length - 0.5));
    const i = Math.min(STEPS.length - 2, Math.floor(f));
    const t = Math.min(1, Math.max(0, (f - i - 0.2) / 0.6));
    const e = t * t * (3 - 2 * t); // smoothstep: hold, blend, hold
    const a = SHAPES[STEPS[i].kind];
    const b = SHAPES[STEPS[i + 1].kind];
    setScrubbed({ mu: a.mu + (b.mu - a.mu) * e, sigma: a.sigma + (b.sigma - a.sigma) * e });
  });
  const snapped = useAnimatedGaussian(SHAPES[kind]);
  const you = reduce ? snapped : scrubbed;

  return (
    <section id="how" className="relative mx-auto w-full max-w-[70rem] scroll-mt-14 px-6 sm:px-12 lg:px-16">
      <Reveal className="pt-28 pb-4">
        <h2 className="max-w-[20ch] text-[clamp(1.75rem,3.2vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.04em]">Four ways to trade a price</h2>
        <p className="mt-3 max-w-[52ch] text-base leading-relaxed text-ink-2">
          Every market has one curve: where the crowd thinks the price will be at the close. Each trade reshapes it, and you&apos;re
          paid by how close the real price lands to your shape.
        </p>
      </Reveal>

      {/* Flex on phones so the stage can stay pinned above the steps; two columns from lg. */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[1fr_1.2fr] lg:gap-10">
        {/* Steps: each one fills most of a screen, so scrolling walks through them. */}
        <div ref={stepsRef} className="order-2 lg:order-1">
          {STEPS.map((s, i) => {
            const q = quotes?.[s.kind];
            const on = i === active;
            return (
              <article
                key={s.kind}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                data-i={i}
                className={clsx(
                  "flex min-h-[44vh] flex-col justify-center transition-[opacity,filter] duration-500 ease-[var(--ease-out)] motion-reduce:transition-none",
                  on ? "opacity-100" : "opacity-30 blur-[1.5px]",
                )}
              >
                <span className="tnum text-sm text-muted">0{i + 1}</span>
                <h3 className="mt-2 flex items-center gap-3 text-[clamp(1.75rem,3vw,2.5rem)] leading-none font-semibold tracking-[-0.04em]">
                  <s.Icon className="h-[0.8em] w-[0.8em] text-brand-light" aria-hidden />
                  {s.title}
                </h3>
                <p className="mt-3 max-w-[40ch] text-base leading-relaxed text-ink-2">{s.body}</p>
                {q && live && (
                  <p className="tnum mt-4 text-sm text-muted">
                    Right now on {live.symbol}: max loss <span className="text-ink">{formatUsd(q.cost)}</span>, pays up to{" "}
                    <span className="text-gain">{formatUsd(q.cost + q.best)}</span>
                  </p>
                )}
              </article>
            );
          })}
        </div>

        {/* The pinned stage. */}
        <div className="sticky top-14 z-10 order-1 -mx-6 bg-canvas/90 px-6 pt-3 pb-3 backdrop-blur sm:-mx-12 sm:px-12 lg:static lg:order-2 lg:mx-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <div className="lg:sticky lg:top-[calc(50vh-12rem)]">
            <div className="card p-5 sm:p-6">
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5">
                    <span className="h-0.5 w-4 border-t-2 border-dashed border-crowd" />
                    The crowd
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-1 w-4 rounded-full bg-brand-gradient" />
                    Your trade
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-gain/30" />
                    Where you profit
                  </span>
                </span>
                <span className="tnum hidden sm:inline">0{active + 1} / 04</span>
              </div>
              <div className="mt-4 h-[clamp(11rem,28vh,17rem)]">
                <Stage you={you} />
              </div>
              {/* How far through the four views you are, tied to the scroll. */}
              <div className="mt-4 h-px w-full overflow-hidden bg-line" aria-hidden>
                <motion.div className="h-full origin-left bg-brand-gradient" style={{ scaleX: reduce ? (active + 1) / STEPS.length : scrollYProgress }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
