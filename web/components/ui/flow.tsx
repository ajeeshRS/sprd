"use client";

import NumberFlow from "@number-flow/react";

/**
 * Numbers that roll digit by digit (NumberFlow). Used sparingly: only for the one number
 * a view is about, when it changes (the headline price, the quote you're shaping, a count
 * that moves). Tickers, countdowns and table cells stay plain so the page stays calm.
 * NumberFlow respects prefers-reduced-motion on its own.
 */

const TIMING = { duration: 650, easing: "cubic-bezier(0.23, 1, 0.32, 1)" };

/** "$12.40", optionally signed ("+$3.10"). */
export function FlowUsd({ value, signed = false, className }: { value: number; signed?: boolean; className?: string }) {
  return (
    <NumberFlow
      className={className}
      value={value}
      locales="en-US"
      format={{ style: "currency", currency: "USD", signDisplay: signed ? "exceptZero" : "auto" }}
      transformTiming={TIMING}
      spinTiming={TIMING}
    />
  );
}

/** A plain count ("19", "1,204"). */
export function FlowInt({ value, className }: { value: number; className?: string }) {
  return <NumberFlow className={className} value={value} locales="en-US" transformTiming={TIMING} spinTiming={TIMING} />;
}
