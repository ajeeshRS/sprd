import type { Metadata } from "next";
import { LiveFeed } from "@/components/feed/live-feed";

export const metadata: Metadata = { title: "Markets · sprd." };

/** The app's home for trading: every live market, filterable by asset, plus closed ones. */
export default function MarketsPage() {
  return (
    <div className="pt-6">
      <LiveFeed />
    </div>
  );
}
