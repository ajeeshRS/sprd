import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MarketSkeleton } from "@/components/market/market-skeleton";
import { MarketView } from "@/components/market/market-view";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: `Market · ${BRAND}` };

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function Round({ params }: { params: PageProps<"/m/[id]">["params"] }) {
  const { id } = await params;
  if (!BASE58.test(id)) notFound();
  return <MarketView address={id} />;
}

// The market address comes from the URL, read inside Suspense so navigation from
// the feed is instant: the skeleton (same footprint as the page) is the shell.
export default function RoundPage({ params }: PageProps<"/m/[id]">) {
  return (
    <Suspense fallback={<MarketSkeleton />}>
      <Round params={params} />
    </Suspense>
  );
}
