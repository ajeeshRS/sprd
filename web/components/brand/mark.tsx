import { clsx } from "clsx";
import { SHORT } from "@/lib/brand";

/**
 * The sprd mark, "Trail": pixel art on a 16x16 grid. Two slanted bars, the two sides of a
 * market, spread apart: the top bar moving right, the bottom bar moving left, each leaving
 * loose pixels behind it. Square pixels that touch, edges stepping one pixel per row, six
 * flat colour bands from cyan to deep blue. Draw it at multiples of 16 px so it stays crisp.
 */
export type Pixel = { r: number; c: number; loose?: boolean };

const span = (r: number, from: number, to: number): Pixel[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ r, c: from + i }));
const loose = (r: number, c: number): Pixel => ({ r, c, loose: true });

export const LOGO_PIXELS: Pixel[] = [
  // Top bar (moving right): loose pixels trail on its left.
  ...span(3, 7, 14), loose(3, 4),
  ...span(4, 6, 13), loose(4, 3),
  ...span(5, 5, 12), loose(5, 2), loose(5, 3),
  ...span(6, 4, 11), loose(6, 1), loose(6, 2),
  // Bottom bar (moving left): loose pixels trail on its right.
  ...span(9, 4, 11), loose(9, 13), loose(9, 14),
  ...span(10, 3, 10), loose(10, 12), loose(10, 13),
  ...span(11, 2, 9), loose(11, 12),
  ...span(12, 1, 8), loose(12, 11),
];

/** Six flat bands, cyan to deep blue: the moodboard's button gradient, quantised like pixel art. */
export const LOGO_BANDS = ["#b8a0ff", "#a68bff", "#9475ff", "#8460ff", "#7449fb", "#5b2bf0"] as const;
export const bandOf = (p: Pixel) => Math.min(LOGO_BANDS.length - 1, Math.floor((p.c + p.r * 0.35) / 2.9));

export function Mark({ className, mono }: { className?: string; mono?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={clsx("h-8 w-8", className)} aria-hidden>
      {LOGO_PIXELS.map((p) => (
        // 1.02 so neighbouring pixels overlap by a hair: no hairline seams at any zoom.
        <rect key={`${p.r}-${p.c}`} x={p.c} y={p.r} width="1.02" height="1.02" fill={mono ? "currentColor" : LOGO_BANDS[bandOf(p)]} />
      ))}
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={clsx("flex items-center gap-2 text-[1.25rem] font-semibold tracking-[-0.045em] text-ink", className)}>
      <Mark />
      <span>
        {SHORT}
        <span className="text-brand-light">.</span>
      </span>
    </span>
  );
}
