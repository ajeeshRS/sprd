import { Blinks } from "@/components/landing/blinks";
import { CompareTable } from "@/components/landing/compare-table";
import { Features } from "@/components/landing/features";
import { Hero } from "@/components/landing/hero";
import { Liquidity } from "@/components/landing/liquidity";
import { LiveMarket } from "@/components/landing/live-market";
import { Problem } from "@/components/landing/problem";
import { ScrollStory } from "@/components/landing/scroll-story";
import { SiteFooter } from "@/components/site-footer";

/**
 * Landing: the hero; a real market live from devnet with counts read from the chain; the
 * problem in three sourced numbers; the four trades on one curve; the four ways to use the
 * curve; every market as a Blink; who's on the other side; and how it compares. The footer is the closing call to action.
 */
export default function Home() {
  return (
    <>
      <Hero />
      <LiveMarket />
      <Problem />
      <ScrollStory />
      <Features />
      <Blinks />
      <Liquidity />
      <CompareTable />
      {/* Only the landing page has a footer: the trading pages are an app, not a website. */}
      <SiteFooter />
    </>
  );
}
