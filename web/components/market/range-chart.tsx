"use client";

import { animate, useReducedMotion } from "motion/react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Tag } from "@/components/ui/tag";
import { collateral, curve, minSigma, payout, peak, rangeToCurve, type Gaussian } from "@/lib/dm";
import { formatAxis, formatPrice, formatUsd } from "@/lib/format";
import { readout } from "@/lib/readout";
import { areaPath, linear, linePath, niceTicks } from "@/lib/geometry";
import { chartWindow, type Market } from "@/lib/markets";
import { useRange } from "@/lib/range-store";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";

const PAD = { top: 56, right: 16, bottom: 34, left: 16 };
const RESIST = 0.18; // fraction of the overshoot that still moves past the width floor
const SETTLE = { type: "spring", duration: 0.35, bounce: 0 } as const;

type Drag = { kind: "lo" | "hi" | "band"; startX: number; lo: number; hi: number; rectLeft: number };

/**
 * `crowd` is the market's live curve (it glides when other trades land);
 * `spot` is the latest Pyth price. Both are props so the page owns the feeds.
 */
export function RangeChart({
  market,
  crowd,
  spot,
  mode = "range",
  preview = null,
}: {
  market: Market;
  crowd: Gaussian;
  spot: number | null;
  /** "quick": no handles; `preview` (a hovered quick trade) is drawn as a ghost. */
  mode?: "quick" | "range";
  preview?: Gaussian | null;
}) {
  const { k, b, tick } = market;
  const reduce = useReducedMotion();
  const lo = useRange((s) => s.lo);
  const hi = useRange((s) => s.hi);
  const view = useRange((s) => s.view);
  const version = useRange((s) => s.version);
  const source = useRange((s) => s.source);
  const setRange = useRange((s) => s.setRange);

  // ---- size (reserve height before measuring so nothing shifts) ----
  const wrapRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  // Height is set in rem (scales with the UI on large screens) and measured like the width.
  const [H, setH] = useState(380);
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      setW(Math.round(e.contentRect.width));
      setH(Math.round(e.contentRect.height));
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    setW(Math.round(r.width));
    setH(Math.round(r.height));
    return () => ro.disconnect();
  }, []);

  // ---- scales: fixed per market, so nothing rescales mid-drag ----
  const minW = 2 * minSigma(k, b);
  const domain = useMemo(() => chartWindow(market), [market]);
  const yTop = peak(minSigma(k, b), k) * 1.1;
  const X = useMemo(() => linear(domain, [PAD.left, Math.max(PAD.left + 1, W - PAD.right)]), [domain, W]);
  const Y = useMemo(() => linear([0, yTop], [H - PAD.bottom, PAD.top]), [yTop, H]);
  // Payout axis: fixed while dragging (nothing rescales under the finger); in quick
  // mode, sized to the previewed trade so its payoff is readable.
  const previewSpan = useMemo(() => {
    if (mode !== "quick" || !preview) return null;
    let m = 0;
    for (let i = 0; i <= 120; i++) {
      const v = domain[0] + ((domain[1] - domain[0]) * i) / 120;
      m = Math.max(m, Math.abs(payout(v, crowd, preview, k)));
    }
    return m * 1.25;
  }, [mode, preview, crowd, k, domain]);
  const YP = useMemo(
    () => (previewSpan ? linear([-previewSpan, previewSpan], [H - PAD.bottom, PAD.top]) : linear([-yTop * 0.75, yTop], [H - PAD.bottom, PAD.top])),
    [previewSpan, yTop, H],
  );
  const ticks = useMemo(() => niceTicks(domain, W < 520 ? 4 : 7), [domain, W]);
  const step = useMemo(() => Math.max(tick, Math.round(market.initial.sigma / 25 / tick) * tick), [market.initial.sigma, tick]);

  // ---- element refs for per-frame writes ----
  const youLine = useRef<SVGPathElement>(null);
  const youArea = useRef<SVGPathElement>(null);
  const payLine = useRef<SVGPathElement>(null);
  const payArea = useRef<SVGPathElement>(null);
  const payAreaLoss = useRef<SVGPathElement>(null);
  const band = useRef<SVGRectElement>(null);
  const loEl = useRef<HTMLDivElement>(null);
  const hiEl = useRef<HTMLDivElement>(null);
  const loLabel = useRef<HTMLSpanElement>(null);
  const hiLabel = useRef<HTMLSpanElement>(null);
  const hoverEl = useRef<HTMLDivElement>(null);
  const hoverText = useRef<HTMLSpanElement>(null);
  const floorNote = useRef<HTMLDivElement>(null);
  const live = useRef({ lo, hi });
  const drag = useRef<Drag | null>(null);

  const paths = useCallback(
    (l: number, h: number) => {
      const g = rangeToCurve(l, h, k, b);
      const fy = (v: number) => curve(v, g, k);
      const py = (v: number) => payout(v, crowd, g, k);
      return {
        youLine: linePath(fy, X, Y, domain),
        youArea: areaPath(fy, X, Y, domain, H - PAD.bottom),
        payLine: linePath(py, X, YP, domain, 220),
        payArea: areaPath(py, X, YP, domain, YP(0), 220),
      };
    },
    [k, b, crowd, X, Y, YP, domain, H],
  );

  /** Direct DOM write for one frame: no React render. */
  const draw = useCallback(
    (l: number, h: number) => {
      live.current = { lo: l, hi: h };
      const p = paths(l, h);
      youLine.current?.setAttribute("d", p.youLine);
      youArea.current?.setAttribute("d", p.youArea);
      payLine.current?.setAttribute("d", p.payLine);
      payArea.current?.setAttribute("d", p.payArea);
      payAreaLoss.current?.setAttribute("d", p.payArea);
      band.current?.setAttribute("x", String(X(l)));
      band.current?.setAttribute("width", String(Math.max(0, X(h) - X(l))));
      if (loEl.current) loEl.current.style.transform = `translateX(${X(l)}px)`;
      if (hiEl.current) hiEl.current.style.transform = `translateX(${X(h)}px)`;
      if (loLabel.current) loLabel.current.textContent = `$${formatPrice(l, tick)}`;
      if (hiLabel.current) hiLabel.current.textContent = `$${formatPrice(h, tick)}`;
      loEl.current?.setAttribute("aria-valuenow", String(l));
      hiEl.current?.setAttribute("aria-valuenow", String(h));
    },
    [paths, X, tick],
  );

  // Commits from elsewhere (presets) glide; everything else lands instantly.
  const prevVersion = useRef(version);
  useLayoutEffect(() => {
    if (version === prevVersion.current) return;
    prevVersion.current = version;
    const from = live.current;
    if (source !== "preset" || reduce || !W) {
      live.current = { lo, hi };
      return;
    }
    draw(from.lo, from.hi);
    const ctl = animate(0, 1, {
      ...SETTLE,
      duration: 0.45,
      onUpdate: (t) => draw(from.lo + (lo - from.lo) * t, from.hi + (hi - from.hi) * t),
    });
    return () => ctl.stop();
  }, [version, source, lo, hi, reduce, draw, W]);

  // Committed values are the truth whenever no drag is in flight.
  useLayoutEffect(() => {
    if (!drag.current) live.current = { lo, hi };
  }, [lo, hi]);

  // Keep the DOM in sync after a resize.
  useLayoutEffect(() => {
    if (W) draw(live.current.lo, live.current.hi);
  }, [W, view, draw]);

  const snap = (v: number) => Math.round(v / tick) * tick;
  const clampDomain = (v: number) => Math.min(domain[1], Math.max(domain[0], v));

  // ---------------- pointer: track phase ----------------
  const startDrag = (kind: Drag["kind"], e: PointerEvent<HTMLElement | SVGElement>) => {
    if (drag.current || e.button !== 0) return; // ignore second fingers
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const rect = wrapRef.current!.getBoundingClientRect();
    drag.current = { kind, startX: e.clientX, lo: live.current.lo, hi: live.current.hi, rectLeft: rect.left };
    hideHover();
  };

  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dv = X.invert(e.clientX - d.rectLeft) - X.invert(d.startX - d.rectLeft);
    let l = d.lo;
    let h = d.hi;
    if (d.kind === "band") {
      const w = d.hi - d.lo;
      l = Math.min(domain[1] - w, Math.max(domain[0], d.lo + dv));
      h = l + w;
    } else if (d.kind === "lo") {
      l = clampDomain(d.lo + dv);
      const w = h - l;
      if (w < minW) l = h - Math.max(minW * 0.55, minW - (minW - w) * RESIST);
    } else {
      h = clampDomain(d.hi + dv);
      const w = h - l;
      if (w < minW) h = l + Math.max(minW * 0.55, minW - (minW - w) * RESIST);
    }
    if (floorNote.current) floorNote.current.style.opacity = h - l < minW - 1e-9 ? "1" : "0";
    draw(l, h);
  };

  // ---------------- pointer: release phase ----------------
  const onPointerUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (floorNote.current) floorNote.current.style.opacity = "0";
    const { lo: l, hi: h } = live.current;
    const commit = (cl: number, ch: number) => {
      const sl = snap(cl);
      const sh = Math.max(snap(ch), sl + minW);
      draw(sl, sh);
      setRange(sl, sh, "drag");
    };
    if (h - l >= minW - 1e-9) return commit(l, h);
    // Under the floor: spring back to the minimum width, anchored at the handle not moved.
    const target = d.kind === "lo" ? { lo: h - minW, hi: h } : { lo: l, hi: l + minW };
    if (reduce) return commit(target.lo, target.hi);
    animate(0, 1, {
      ...SETTLE,
      onUpdate: (t) => draw(l + (target.lo - l) * t, h + (target.hi - h) * t),
      onComplete: () => commit(target.lo, target.hi),
    });
  };

  // ---------------- keyboard: instant, never animated ----------------
  const onKey = (kind: "lo" | "hi", e: KeyboardEvent) => {
    const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const s = step * (e.shiftKey ? 10 : 1) * dir;
    let { lo: l, hi: h } = live.current;
    if (kind === "lo") l = Math.min(h - minW, clampDomain(l + s));
    else h = Math.max(l + minW, clampDomain(h + s));
    l = snap(l);
    h = snap(h);
    draw(l, h);
    setRange(l, h, "keyboard");
  };

  // ---------------- hover readout (direct writes) ----------------
  const hideHover = () => {
    if (hoverEl.current) hoverEl.current.style.opacity = "0";
  };
  const onHover = (e: PointerEvent) => {
    if (drag.current || e.pointerType !== "mouse") return;
    const rect = wrapRef.current!.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const v = X.invert(px);
    if (v < domain[0] || v > domain[1] || !hoverEl.current || !hoverText.current) return hideHover();
    const g = quick ? preview : rangeToCurve(live.current.lo, live.current.hi, k, b);
    if (!g) return hideHover();
    const pnl = payout(v, crowd, g, k);
    hoverEl.current.style.opacity = "1";
    hoverEl.current.style.transform = `translateX(${px}px)`;
    hoverText.current.textContent = `At $${formatPrice(v, tick)}  ${formatUsd(pnl, true)}`;
    hoverText.current.dataset.sign = pnl >= 0 ? "gain" : "loss";
  };

  // ---------------- render (committed state) ----------------
  const p = W ? paths(lo, hi) : null;
  const crowdF = (v: number) => curve(v, crowd, k);
  const quick = mode === "quick";
  const g = quick ? preview : rangeToCurve(lo, hi, k, b);
  const cost = g ? collateral(crowd, g, k) : 0;
  const r = readout(crowd, tick);
  const previewF = preview ? (v: number) => curve(v, preview, k) : null;
  const previewPay = preview ? (v: number) => payout(v, crowd, preview, k) : null;

  return (
    <div className="select-none">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-[0.8125rem] text-ink-2">
          {view === "curve" ? (
            <>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-crowd" /> Crowd now
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-you" /> {quick ? (
                  <>
                    Your trade<span className="hidden [@media(hover:hover)]:inline"> (hover to preview)</span>
                  </>
                ) : (
                  "Your range"
                )}
              </span>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-gain" /> You profit
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-loss" /> You lose (capped)
              </span>
            </>
          )}
        </div>
        <ViewToggle />
      </div>

      <div
        ref={wrapRef}
        className="relative h-60 w-full touch-none card lg:h-[clamp(14rem,calc(100svh-19rem),22rem)]"
        onPointerMove={(e) => {
          onPointerMove(e);
          onHover(e);
        }}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={hideHover}
      >
        {p && (
          <svg width={W} height={H} className="absolute inset-0" role="img" aria-label={`Crowd curve and your range from $${formatPrice(lo, tick)} to $${formatPrice(hi, tick)}`}>
            <defs>
              <clipPath id="above-zero">
                <rect x={0} y={0} width={W} height={YP(0)} />
              </clipPath>
              <clipPath id="below-zero">
                <rect x={0} y={YP(0)} width={W} height={H} />
              </clipPath>
            </defs>

            {/* axis */}
            <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} className="stroke-line" />
            {ticks.map((t) => (
              <text key={t} x={X(t)} y={H - 12} textAnchor="middle" className="tnum fill-muted text-[0.6875rem]">
                {formatAxis(t, tick)}
              </text>
            ))}

            {/* the range band, draggable as a whole */}
            {!quick && <rect
              ref={band}
              x={X(lo)}
              y={PAD.top - 20}
              width={Math.max(0, X(hi) - X(lo))}
              height={H - PAD.bottom - PAD.top + 20}
              className="cursor-grab fill-you/[0.07] active:cursor-grabbing"
              onPointerDown={(e) => startDrag("band", e)}
            />}

            {view === "curve" ? (
              <g className="pointer-events-none">
                <clipPath id="crowd-band">
                  <rect x={X(crowd.mu - crowd.sigma)} y={0} width={Math.max(0, X(crowd.mu + crowd.sigma) - X(crowd.mu - crowd.sigma))} height={H} />
                </clipPath>
                <path d={areaPath(crowdF, X, Y, domain, H - PAD.bottom)} className="fill-crowd/10" />
                <path d={areaPath(crowdF, X, Y, domain, H - PAD.bottom)} className="fill-crowd/15" clipPath="url(#crowd-band)" />
                <path d={linePath(crowdF, X, Y, domain)} className="fill-none stroke-crowd" strokeWidth={2} />
                <text x={X(crowd.mu)} y={Y(crowdF(crowd.mu)) - 10} textAnchor="middle" className="tnum fill-crowd text-[0.6875rem] font-medium">
                  Most likely {r.mostLikely}
                </text>
                {!quick && (
                  <>
                    <path ref={youArea} d={p.youArea} className="fill-you/10" />
                    <path ref={youLine} d={p.youLine} className="fill-none stroke-you" strokeWidth={2.5} strokeLinejoin="round" />
                  </>
                )}
                {quick && previewF && (
                  <path d={linePath(previewF, X, Y, domain)} className="fill-none stroke-you" strokeWidth={2.5} strokeDasharray="6 5" />
                )}
              </g>
            ) : (
              <g className="pointer-events-none">
                <line x1={PAD.left} x2={W - PAD.right} y1={YP(0)} y2={YP(0)} className="stroke-ink/25" strokeDasharray="3 4" />
                <text x={W - PAD.right} y={YP(0) - 6} textAnchor="end" className="fill-muted text-[0.6875rem]">$0</text>
                {!quick && (
                  <>
                    <path ref={payArea} d={p.payArea} className="fill-gain/20" clipPath="url(#above-zero)" />
                    <path ref={payAreaLoss} d={p.payArea} className="fill-loss/15" clipPath="url(#below-zero)" />
                    <path ref={payLine} d={p.payLine} className="fill-none stroke-ink" strokeWidth={2} />
                  </>
                )}
                {quick && previewPay && (
                  <>
                    <path d={areaPath(previewPay, X, YP, domain, YP(0), 220)} className="fill-gain/20" clipPath="url(#above-zero)" />
                    <path d={areaPath(previewPay, X, YP, domain, YP(0), 220)} className="fill-loss/15" clipPath="url(#below-zero)" />
                    <path d={linePath(previewPay, X, YP, domain, 220)} className="fill-none stroke-ink" strokeWidth={2} />
                  </>
                )}
                {quick && !previewPay && (
                  <text x={W / 2} y={YP(0) - 14} textAnchor="middle" className="fill-muted text-[0.75rem]">
                    Hover a quick trade to see what it pays at every price
                  </text>
                )}
                {g && (
                  <text x={PAD.left + 4} y={YP(-cost) + 14} className="fill-loss text-[0.6875rem]">
                    max loss {formatUsd(-cost)}
                  </text>
                )}
              </g>
            )}

            {/* spot */}
            {spot !== null && market.outcome === null && (
              <line x1={X(spot)} x2={X(spot)} y1={PAD.top} y2={H - PAD.bottom - 40} className="pointer-events-none stroke-ink/40" strokeDasharray="2 4" />
            )}
            {/* settlement */}
            {market.outcome !== null && (
              <line x1={X(market.outcome)} x2={X(market.outcome)} y1={PAD.top - 20} y2={H - PAD.bottom} pathLength={1} className="line-draw pointer-events-none stroke-ink" strokeWidth={2} />
            )}
          </svg>
        )}

        {/* spot / settlement tag */}
        {W > 0 && market.outcome === null && spot !== null && (
          <div className="pointer-events-none absolute left-0" style={{ top: H - PAD.bottom - 40, transform: `translateX(${X(Math.min(domain[1], Math.max(domain[0], spot)))}px)` }}>
            <Tag tone="ink" tail="center" className="tnum -translate-x-1/2 text-xs">
              Now ${formatPrice(spot, tick)}
            </Tag>
          </div>
        )}
        {W > 0 && market.outcome !== null && (
          <div className="pointer-events-none absolute left-0" style={{ top: H - PAD.bottom - 40, transform: `translateX(${X(market.outcome)}px)` }}>
            <Tag tone="brand" tail="center" className="tnum -translate-x-1/2 text-xs">
              Closed ${formatPrice(market.outcome, tick)}
            </Tag>
          </div>
        )}

        {/* hover readout */}
        <div ref={hoverEl} className="pointer-events-none absolute top-0 bottom-[2.125rem] left-0 opacity-0" aria-hidden>
          <div className="absolute top-10 bottom-0 w-px bg-ink/20" />
          <span
            ref={hoverText}
            className="tnum absolute bottom-2 ml-2 rounded-md bg-sunken px-2 py-1 text-[0.6875rem] whitespace-pre text-ink ring-1 ring-line data-[sign=gain]:text-gain data-[sign=loss]:text-loss"
          />
        </div>

        {/* width-floor notice, shown while a handle is pressed into the floor */}
        <div
          ref={floorNote}
          className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2 rounded-full bg-sunken px-3 py-1 text-xs text-ink ring-1 ring-line opacity-0 transition-opacity duration-150"
          role="status"
        >
          Minimum width: narrower ranges would let the pool go short
        </div>

        {/* handles */}
        {W > 0 && !quick && (
          <>
            <Handle kind="lo" value={lo} x={X(lo)} tick={tick} domain={domain} rootRef={loEl} labelRef={loLabel} onStart={startDrag} onKey={onKey} />
            <Handle kind="hi" value={hi} x={X(hi)} tick={tick} domain={domain} rootRef={hiEl} labelRef={hiLabel} onStart={startDrag} onKey={onKey} />
          </>
        )}
      </div>
    </div>
  );
}

/** One range handle: a 44px-wide grab area around a thin line and a grip. */
function Handle({
  kind,
  value,
  x,
  tick,
  domain,
  rootRef,
  labelRef,
  onStart,
  onKey,
}: {
  kind: "lo" | "hi";
  value: number;
  x: number;
  tick: number;
  domain: [number, number];
  rootRef: RefObject<HTMLDivElement | null>;
  labelRef: RefObject<HTMLSpanElement | null>;
  onStart: (kind: "lo" | "hi", e: PointerEvent<HTMLElement>) => void;
  onKey: (kind: "lo" | "hi", e: KeyboardEvent) => void;
}) {
  const lo = kind === "lo";
  return (
    <div
      ref={rootRef}
      role="slider"
      tabIndex={0}
      aria-label={lo ? "Range start" : "Range end"}
      aria-valuemin={domain[0]}
      aria-valuemax={domain[1]}
      aria-valuenow={value}
      aria-valuetext={`$${formatPrice(value, tick)}`}
      onPointerDown={(e) => onStart(kind, e)}
      onKeyDown={(e) => onKey(kind, e)}
      className="group absolute top-0 left-0 -ml-[1.375rem] flex h-[calc(100%-2.125rem)] w-11 cursor-ew-resize justify-center outline-none"
      style={{ transform: `translateX(${x}px)` }}
    >
      <span className="absolute top-[2.125rem] h-[calc(100%-2.125rem)] w-[0.125rem] rounded-full bg-you" />
      <span className="absolute top-1/2 h-9 w-3.5 -translate-y-1/2 rounded-full border-2 border-you bg-white shadow-sm transition-transform duration-150 ease-[var(--ease-out)] group-focus-visible:ring-4 group-focus-visible:ring-you/25 group-active:scale-110" />
      <span className={`absolute top-0 ${lo ? "right-1/2" : "left-1/2"}`}>
        <Tag tone="you" tail={lo ? "right" : "left"} className={`tnum text-xs ${lo ? "-mr-2.5" : "-ml-2.5"}`}>
          <span ref={labelRef}>${formatPrice(value, tick)}</span>
        </Tag>
      </span>
    </div>
  );
}

/** Curve / Payout. A sliding pill: occasional, so a short transform transition. */
function ViewToggle() {
  const view = useRange((s) => s.view);
  const setView = useRange((s) => s.setView);
  return (
    <SegmentedTabs
      label="Chart view"
      value={view}
      onChange={setView}
      options={[
        { value: "curve", label: "Curve" },
        { value: "payout", label: "Payout" },
      ]}
    />
  );
}
