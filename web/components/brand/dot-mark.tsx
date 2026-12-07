"use client";

import { useEffect, useRef } from "react";
import { bandOf, LOGO_BANDS, LOGO_PIXELS } from "./mark";

/**
 * The sprd mark at footer scale: each logo pixel a glowing square cell. Footer brand moment
 * (rare, so it may idle-animate) but cheap: glow sprites are drawn once per size, each frame
 * only stamps them. On first view the pixels light up in a left-to-right sweep; after that the
 * loose trail pixels drift away from their bars and fade back, so the two sides keep spreading
 * apart. 30fps, paused off-screen, one static frame under reduced motion.
 */

const FPS = 30;
const DRIFT_PERIOD = 3.2; // seconds per drift cycle of a loose pixel
const INTRO_MS = 900;

/** A square pixel with a soft glow in its band colour, drawn once per size. */
function makeSprite(color: string, cell: number, dpr: number): HTMLCanvasElement {
  const pad = cell * 0.9;
  const s = document.createElement("canvas");
  s.width = s.height = Math.ceil((cell + pad * 2) * dpr);
  const g = s.getContext("2d")!;
  g.scale(dpr, dpr);
  g.shadowColor = color;
  g.shadowBlur = cell * 0.9;
  g.fillStyle = color;
  g.fillRect(pad, pad, cell, cell);
  g.shadowBlur = 0;
  g.fillRect(pad, pad, cell, cell); // a second pass keeps the pixel itself solid
  return s;
}

export function DotMark({ className, align = "center" }: { className?: string; align?: "center" | "end" }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let sprites: HTMLCanvasElement[] = [];
    let cell = 0;
    let ox = 0;
    let oy = 0;
    let W = 0;
    let dprNow = 1;
    let raf = 0;
    let last = 0;
    let shownAt: number | null = null;
    // Each loose pixel drifts on its own phase, so the trail never moves in lockstep.
    const phase = LOGO_PIXELS.map((_, i) => (i * 0.37) % 1);

    const draw = (now: number) => {
      const t = now / 1000;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const intro = reduce ? 1 : shownAt === null ? 0 : Math.min(1, (now - shownAt) / INTRO_MS);
      LOGO_PIXELS.forEach((p, i) => {
        // Entrance: a left-to-right sweep, each pixel easing in (ease-out) as it passes.
        const local = Math.min(1, Math.max(0, (intro * 1.4 - p.c / 16) / 0.4));
        if (local <= 0) return;
        const e = 1 - (1 - local) ** 3;
        let dx = 0;
        let alpha = e;
        if (p.loose && !reduce && intro >= 1) {
          // Drift away from its bar by up to one cell (top bar's trail left, bottom bar's right), fading out, then back.
          const u = (t / DRIFT_PERIOD + phase[i]) % 1;
          const away = p.r < 8 ? -1 : 1;
          dx = away * cell * 0.9 * u;
          alpha = 1 - u * u;
        } else if (!reduce && intro >= 1) {
          alpha = 0.9 + 0.1 * Math.sin(t * 1.6 + p.c * 0.5 + p.r * 0.3); // a slow shimmer through the bars
        }
        const s = sprites[bandOf(p)];
        const size = s.width / dprNow; // sprite is drawn at device resolution
        ctx.globalAlpha = alpha;
        ctx.drawImage(s, ox + p.c * cell + dx - (size - cell) / 2, oy + p.r * cell - (size - cell) / 2, size, size);
      });
      ctx.globalAlpha = 1;
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 1000 / FPS) return;
      last = now;
      draw(now);
    };
    const start = () => {
      if (reduce || raf) return;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || Math.abs(rect.width - W) < 1) return;
      W = rect.width;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      dprNow = dpr;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Whole-pixel cells keep the art crisp; the 16x16 grid is centred, the trail has room to drift.
      cell = Math.max(4, Math.floor(Math.min(rect.width / 19, rect.height / 15)));
      // Centred, or flush with the right edge (keeping half a cell for the glow).
      ox = align === "end" ? Math.round(rect.width - 16 * cell - cell * 0.5) : Math.round((rect.width - 16 * cell) / 2);
      oy = Math.round((rect.height - 16 * cell) / 2);
      sprites = LOGO_BANDS.map((c) => makeSprite(c, cell, dpr));
      draw(performance.now());
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (shownAt === null) shownAt = performance.now();
          start();
        } else stop();
      },
      { threshold: 0.15 },
    );
    io.observe(canvas);
    resize();
    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
    };
  }, [align]);

  return <canvas ref={ref} className={className} aria-hidden />;
}
