import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";

export const button = cva(
  "pressable inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap select-none disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-you",
  {
    variants: {
      intent: {
        primary: "btn-glass",
        secondary: "bg-raised text-ink ring-1 ring-inset ring-line [@media(hover:hover)]:hover:bg-sunken",
        you: "bg-you-soft text-brand-light ring-1 ring-inset ring-brand/40 [@media(hover:hover)]:hover:bg-brand/20",
      },
      size: {
        sm: "h-9 px-4 text-sm",
        md: "h-11 px-5 text-[0.9375rem]",
        lg: "h-14 px-7 text-base",
      },
      block: { true: "w-full" },
    },
    defaultVariants: { intent: "primary", size: "md" },
  },
);

type ButtonVariants = VariantProps<typeof button>;

export function Button({
  intent,
  size,
  block,
  className,
  ...props
}: ComponentProps<"button"> & ButtonVariants) {
  return <button className={button({ intent, size, block, className })} {...props} />;
}

export function ButtonLink({
  intent,
  size,
  block,
  className,
  ...props
}: ComponentProps<typeof Link> & ButtonVariants) {
  return <Link className={button({ intent, size, block, className })} {...props} />;
}
