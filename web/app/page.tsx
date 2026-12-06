import { CompareTable } from "@/components/landing/compare-table";
import { Hero } from "@/components/landing/hero";
import { Features } from "@/components/landing/features";
import { ScrollStory } from "@/components/landing/scroll-story";
import { SiteFooter } from "@/components/site-footer";

/**
 * Landing: the hero over the liquid bell curve, the four trades on one curve, the four ways to use the curve
 * (trade, hedge a perp, back a market, read the forecast), and how it compares. The footer is the closing call to action.
 */
export default function Home() {
  return (
    <>
      <Hero />
      <ScrollStory />
      <Features />
      <CompareTable />
      {/* Only the landing page has a footer: the trading pages are an app, not a website. */}
      <SiteFooter />
    </>
  );
}
