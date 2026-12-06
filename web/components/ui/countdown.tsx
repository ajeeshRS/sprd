"use client";

import { formatCountdown } from "@/lib/format";
import { useNow } from "@/lib/use-now";

/** Live countdown to `to`. Plain text on purpose: it ticks every second, and a rolling
 *  digit there would pull the eye all the time. Tabular figures keep the width steady. */
export function Countdown({ to, className }: { to: number; className?: string }) {
  const now = useNow();
  return (
    <span className={`tnum ${className ?? ""}`} suppressHydrationWarning>
      {now === null ? "—" : formatCountdown(to - now)}
    </span>
  );
}
