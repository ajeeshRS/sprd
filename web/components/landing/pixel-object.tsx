"use client";

import { useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import { LOGO_BANDS } from "@/components/brand/mark";

/**
 * A small pixel-art object that assembles from scattered pixels as it scrolls up into view,
 * and drifts apart again if you scroll back: scrubbed by scroll, not played once. Pixels
 * settle from the centre outward so it reads as forming, not as noise.
 * One CSS variable (--p, 0..1) carries the scroll progress; every pixel derives its own
 * eased offset and opacity from it in CSS, so a scroll frame costs one style write.
 * Reduced motion: drawn in place.
 *
 * Map characters: '#' a pixel in the logo's bands, 'o' a bright highlight, 'g' grey structure.
 */
const BRIGHT = "#e8f8ff";
const GREY = "#4a4a50";

// Deterministic scatter (same on server and client, no hydration mismatch).
// Integer maths only: transcendental functions can differ in the last digit between engines.
const hash = (n: number) => (Math.imul(n, 2654435761) >>> 0) / 4294967296;

export function PixelObject({ map, className }: { map: string[]; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const reduce = useReducedMotion();
  // From the object's top entering the bottom of the screen to its centre reaching ~55% up.
  const { scrollYProgress } = useScroll({ target: ref as unknown as RefObject<HTMLElement>, offset: ["start end", "center 0.55"] });
  const write = (v: number) => ref.current?.style.setProperty("--p", String(reduce ? 1 : Math.round(v * 1000) / 1000));
  useMotionValueEvent(scrollYProgress, "change", write);
  useEffect(() => write(scrollYProgress.get()), [reduce]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = map.length;
  const cols = Math.max(...map.map((r) => r.length));
  const cx = (cols - 1) / 2;
  const cy = (rows - 1) / 2;
  const maxDist = Math.sqrt(cx * cx + cy * cy) || 1;
  const cells: { r: number; c: number; fill: string }[] = [];
  map.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === "#") cells.push({ r, c, fill: LOGO_BANDS[Math.min(LOGO_BANDS.length - 1, Math.floor(((c + r * 0.4) / (cols + rows * 0.4)) * LOGO_BANDS.length))] });
      else if (ch === "o") cells.push({ r, c, fill: BRIGHT });
      else if (ch === "g") cells.push({ r, c, fill: GREY });
    }),
  );

  return (
    <svg ref={ref} viewBox={`-1 -1 ${cols + 2} ${rows + 2}`} shapeRendering="crispEdges" className={className} style={{ "--p": 1 } as CSSProperties} aria-hidden>
      {cells.map(({ r, c, fill }, i) => {
        const dist = Math.sqrt((c - cx) ** 2 + (r - cy) ** 2); // sqrt is exact in every engine
        const dx = Math.round((hash(i + 1) - 0.5) * 140) / 10;
        const dy = Math.round((hash(i + 101) - 0.5) * 140) / 10;
        // Centre pixels start settling first; each takes 45% of the scroll window.
        const delay = Math.round(((dist / maxDist) * 0.4 + hash(i + 7) * 0.15) * 1000) / 1000;
        return (
          <rect
            key={i}
            x={c}
            y={r}
            width="1.02"
            height="1.02"
            fill={fill}
            className="pixel-scrub"
            style={{ "--dx": dx, "--dy": dy, "--d": delay } as CSSProperties}
          />
        );
      })}
    </svg>
  );
}

export const PIXEL_COIN = [
  "....####....",
  "..########..",
  ".###....###.",
  ".##..oo..##.",
  "##..oooo..##",
  "##..oo....##",
  "##..oooo..##",
  "##....oo..##",
  ".##.oooo.##.",
  ".###.oo.###.",
  "..########..",
  "....####....",
];

export const PIXEL_POOL = [
  ".....#......",
  "............",
  "..#......#..",
  "g..........g",
  "g..........g",
  "g##########g",
  "g##########g",
  "g##########g",
  "g##########g",
  "gggggggggggg",
];

export const PIXEL_EYE = [
  "....####....",
  "..##....##..",
  ".#...oo...#.",
  "#...oooo...#",
  "#...oooo...#",
  ".#...oo...#.",
  "..##....##..",
  "....####....",
];

export const PIXEL_RANGE = [
  "###......###",
  "#..........#",
  "#..........#",
  "#....oo....#",
  "#....oo....#",
  "#..........#",
  "#..........#",
  "###......###",
];

/** Capped loss: a shield with a bright core. */
export const PIXEL_SHIELD = [
  ".##########.",
  ".##########.",
  ".##......##.",
  ".##..oo..##.",
  ".##.oooo.##.",
  ".##.oooo.##.",
  ".##..oo..##.",
  "..##....##..",
  "...##..##...",
  "....####....",
  ".....##.....",
];

/** One pool for every range: the crowd's bell, drawn as a curve over a single pool. */
export const PIXEL_BELL = [
  ".....oo.....",
  "....#..#....",
  "....#..#....",
  "...#....#...",
  "...#....#...",
  "..#......#..",
  ".##......##.",
  "##........##",
  "gggggggggggg",
  "gggggggggggg",
];

/** Paid for by trading: three coins stacked, each a lit face over a dark edge. */
export const PIXEL_COINS = [
  "..########..",
  ".##oooooo##.",
  "..########..",
  ".gggggggggg.",
  "..########..",
  ".##########.",
  "..########..",
  ".gggggggggg.",
  "..########..",
  ".##########.",
  "..########..",
  "..gggggggg..",
];
