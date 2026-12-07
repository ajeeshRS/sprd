"use client";

import type { Gaussian } from "@/lib/dm";
import { payout } from "@/lib/dm";
import { formatAxis } from "@/lib/format";
import { linear, linePath } from "@/lib/geometry";

const W = 640;
const H = 260;
const PAD = { top: 16, right: 12, bottom: 28, left: 12 };

/**
 * Change in P&L from now to the close, across closing prices: the perp alone (dashed),
 * the hedge's payout (blue), and the two together (white). The perp is measured from its
 * P&L at today's price, so profit already made doesn't flatten the scale. Where the white
 * line sits above the dashed one, the hedge is helping.
 */
export function HedgeChart({
  crowd,
  target,
  k,
  perp: perpTotal,
  spot,
  liquidation,
  tick,
}: {
  crowd: Gaussian;
  target: Gaussian | null;
  k: number;
  perp: (x: number) => number;
  spot: number;
  liquidation: number | null;
  tick: number;
}) {
  const dom: [number, number] = [crowd.mu - 3.5 * crowd.sigma, crowd.mu + 3.5 * crowd.sigma];
  const base = perpTotal(spot);
  const perp = (x: number) => perpTotal(x) - base;
  const hedge = (x: number) => (target ? payout(x, crowd, target, k) : 0);
  const both = (x: number) => perp(x) + hedge(x);
  const N = 140;
  const xs = Array.from({ length: N + 1 }, (_, i) => dom[0] + ((dom[1] - dom[0]) * i) / N);
  const ys = xs.flatMap((x) => [perp(x), hedge(x), both(x)]);
  const lo = Math.min(0, ...ys);
  const hi = Math.max(0, ...ys);
  const padY = (hi - lo) * 0.08 || 1;
  const x = linear(dom, [PAD.left, W - PAD.right]);
  const y = linear([lo - padY, hi + padY], [H - PAD.bottom, PAD.top]);
  const ticks = [dom[0] + (dom[1] - dom[0]) * 0.1, crowd.mu, dom[1] - (dom[1] - dom[0]) * 0.1];
  const inDom = (v: number | null): v is number => v !== null && v > dom[0] && v < dom[1];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Profit and loss at the close: perp alone, hedge, and combined">
      <defs>
        <linearGradient id="hedge-line" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--color-brand-light)" />
          <stop offset="1" stopColor="var(--color-brand-deep)" />
        </linearGradient>
      </defs>
      <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} className="stroke-line" strokeWidth={1} />
      {inDom(spot) && <line x1={x(spot)} x2={x(spot)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-ghost" strokeWidth={1} strokeDasharray="2 4" />}
      {inDom(liquidation) && (
        <>
          <line x1={x(liquidation)} x2={x(liquidation)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-loss/60" strokeWidth={1} strokeDasharray="3 3" />
          <text x={x(liquidation) + 4} y={PAD.top + 10} className="fill-loss text-[11px]">
            Liquidation
          </text>
        </>
      )}
      <path d={linePath(perp, x, y, dom, N)} fill="none" className="stroke-crowd" strokeWidth={1.5} strokeDasharray="5 5" />
      {target && <path d={linePath(hedge, x, y, dom, N)} fill="none" stroke="url(#hedge-line)" strokeWidth={2} />}
      {target && <path d={linePath(both, x, y, dom, N)} fill="none" className="stroke-ink" strokeWidth={2.5} strokeLinecap="round" />}
      {ticks.map((t) => (
        <text key={t} x={x(t)} y={H - 8} textAnchor="middle" className="tnum fill-muted text-[11px]">
          ${formatAxis(t, tick)}
        </text>
      ))}
    </svg>
  );
}
