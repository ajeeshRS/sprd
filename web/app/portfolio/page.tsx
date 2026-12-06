import type { Metadata } from "next";
import { PortfolioView } from "@/components/portfolio/portfolio-view";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: `Portfolio · ${BRAND}` };

export default function PortfolioPage() {
  return (
    <div className="mx-auto w-full max-w-[57.5rem] px-5 pt-10 pb-24 sm:px-8">
      <h1 className="text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-semibold tracking-[-0.04em]">Portfolio</h1>
      <p className="mt-2 mb-8 text-[0.9375rem] text-muted">Your positions across every market, and what you can claim.</p>
      <PortfolioView />
    </div>
  );
}
