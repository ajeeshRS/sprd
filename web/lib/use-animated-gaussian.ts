"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Gaussian } from "./dm";

/**
 * Glide a curve to its new shape when the market moves (someone's trade
 * landed). Purpose: state indication; it happens occasionally, so a 0.6s
 * no-bounce spring. Reduced motion: jump.
 */
export function useAnimatedGaussian(target: Gaussian): Gaussian {
  const reduce = useReducedMotion();
  const [g, setG] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    if (reduce || (from.mu === target.mu && from.sigma === target.sigma)) {
      current.current = target;
      return;
    }
    const ctl = animate(0, 1, {
      type: "spring",
      duration: 0.6,
      bounce: 0,
      onUpdate: (t) => {
        const v = { mu: from.mu + (target.mu - from.mu) * t, sigma: from.sigma + (target.sigma - from.sigma) * t };
        current.current = v;
        setG(v);
      },
    });
    return () => ctl.stop();
  }, [target, reduce]);
  return reduce ? target : g;
}
