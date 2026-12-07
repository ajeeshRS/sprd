import type { Metadata } from "next";
import { PortfolioView } from "@/components/portfolio/portfolio-view";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: `Portfolio · ${BRAND}` };

export default function PortfolioPage() {
  return (
    <div className="pt-6">
      <PortfolioView />
    </div>
  );
}
