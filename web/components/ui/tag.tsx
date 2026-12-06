import { clsx } from "clsx";
import type { CSSProperties, ReactNode } from "react";

// Literal class names so Tailwind sees them.
const tones = {
  ink: { body: "bg-ink text-canvas", tail: "fill-ink" },
  you: { body: "bg-you text-white", tail: "fill-you" },
  crowd: { body: "bg-crowd text-canvas", tail: "fill-crowd" },
  brand: { body: "bg-brand-gradient text-white", tail: "fill-brand" },
  sky: { body: "bg-brand-sky text-brand-light ring-1 ring-inset ring-brand/30", tail: "fill-brand-sky" },
} as const;

export type TagTone = keyof typeof tones;

/**
 * Speech-bubble tag from the reference ("@robin"). The tail points down at
 * whatever the tag labels; `tail` picks which side of the bubble it sits on.
 */
export function Tag({
  children,
  tone = "ink",
  tail = "left",
  className,
  style,
}: {
  children: ReactNode;
  tone?: TagTone;
  tail?: "left" | "center" | "right" | "none";
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      style={style}
      className={clsx(
        "relative inline-flex h-7 items-center rounded-full px-3 text-[0.8125rem] font-medium whitespace-nowrap",
        tones[tone].body,
        className,
      )}
    >
      {children}
      {tail !== "none" && (
        <svg
          aria-hidden
          viewBox="0 0 10 6"
          className={clsx(
            "absolute top-full -mt-px h-[0.375rem] w-[0.625rem]",
            tones[tone].tail,
            tail === "left" && "left-3",
            tail === "center" && "left-1/2 -translate-x-1/2",
            tail === "right" && "right-3",
          )}
        >
          <path d="M0 0h10L5 6z" />
        </svg>
      )}
    </span>
  );
}
