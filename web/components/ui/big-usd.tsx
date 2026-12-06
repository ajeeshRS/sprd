"use client";

import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import { clsx } from "clsx";
import { splitUsd } from "@/lib/format";

const T = { duration: 650, easing: "cubic-bezier(0.23, 1, 0.32, 1)" };

/**
 * The reference's price style: small raised "$", large whole number, small cents.
 * Whole and cents roll digit by digit (NumberFlow) as the value changes.
 */
export function BigUsd({
  value,
  className,
  size = "lg",
  decimals = 2,
}: {
  value: number;
  /** Digits after the point: 2 for money, more for small prices (DOGE, PYTH). */
  decimals?: number;
  className?: string;
  size?: "md" | "lg" | "xl";
}) {
  const { sign, whole, cents } = splitUsd(value, decimals);
  const big = { md: "text-3xl", lg: "text-[2.75rem]", xl: "text-6xl" }[size];
  const small = { md: "text-sm", lg: "text-base", xl: "text-xl" }[size];
  const tiny = whole === "<0";
  return (
    <span className={clsx("tnum inline-flex items-start font-medium tracking-[-0.04em]", className)}>
      <span className={clsx(small, "mt-[0.35em] mr-0.5")}>
        {sign}$
      </span>
      {tiny ? (
        <>
          <span className={clsx(big, "leading-none")}>{whole}</span>
          <span className={clsx(small, "mt-auto mb-[0.15em] ml-0.5 opacity-60")}>{cents}</span>
        </>
      ) : (
        <NumberFlowGroup>
          <NumberFlow
            className={clsx(big, "leading-none")}
            value={Number(whole.replace(/,/g, ""))}
            locales="en-US"
            transformTiming={T}
            spinTiming={T}
          />
          {cents && (
            <NumberFlow
              className={clsx(small, "mt-auto mb-[0.15em] ml-0.5 opacity-60")}
              value={Number(cents.slice(1))}
              prefix="."
              format={{ minimumIntegerDigits: decimals, useGrouping: false }}
              transformTiming={T}
              spinTiming={T}
            />
          )}
        </NumberFlowGroup>
      )}
    </span>
  );
}
