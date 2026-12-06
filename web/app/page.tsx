import { CompareTable } from "@/components/landing/compare-table";
import { Hero } from "@/components/landing/hero";
import { Features } from "@/components/landing/features";
import { ScrollStory } from "@/components/landing/scroll-story";
import { SiteFooter } from "@/components/site-footer";

/**
 * Landing: a centred hero over ASCII hills with the live product in a browser frame, the four trades on one
 * curve, how it is built, and how it compares. The footer is the closing call to action.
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
