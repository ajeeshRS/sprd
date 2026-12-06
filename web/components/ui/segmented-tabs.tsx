"use client";

import clsx from "clsx";
import { motion, useReducedMotion, useSpring, useTransform, useVelocity } from "motion/react";
import { useEffect, type ReactNode } from "react";

export type TabOption<T extends string> = { value: T; label: ReactNode };

/**
 * Segmented tabs with a liquid-glass thumb. The thumb rides a spring, and its velocity
 * drives a squash-and-stretch: it elongates along the slide and flattens a touch, then
 * settles back into a pill, like a drop of glass being dragged. Equal-width segments.
 */
export function SegmentedTabs<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
  itemClassName,
}: {
  label: string;
  options: readonly TabOption<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  itemClassName?: string;
}) {
  const reduce = useReducedMotion();
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const pos = useSpring(index, { visualDuration: 0.38, bounce: 0.22 });
  useEffect(() => {
    if (reduce) pos.jump(index);
    else pos.set(index);
  }, [index, pos, reduce]);

  const x = useTransform(pos, (v) => `${v * 100}%`);
  const vel = useVelocity(pos);
  const scaleX = useTransform(vel, [-12, 0, 12], [1.28, 1, 1.28], { clamp: true });
  const scaleY = useTransform(vel, [-12, 0, 12], [0.86, 1, 0.86], { clamp: true });

  return (
    <div
      role="tablist"
      aria-label={label}
      className={clsx(
        "relative grid rounded-full bg-sunken p-1 text-[0.8125rem] font-medium shadow-[inset_0_1px_2px_rgb(0_0_0/0.45)]",
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <motion.span
        aria-hidden
        className="glass-thumb pointer-events-none absolute inset-y-1 left-1 rounded-full"
        style={{ width: `calc((100% - 0.5rem) / ${options.length})`, x, scaleX, scaleY }}
      />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={clsx(
              "relative z-10 h-8 px-4 whitespace-nowrap transition-colors duration-200",
              on ? "text-ink" : "text-muted [@media(hover:hover)]:hover:text-ink-2",
              itemClassName,
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
