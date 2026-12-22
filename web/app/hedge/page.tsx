import type { Metadata } from "next";
import { HedgeView } from "@/components/hedge/hedge-view";
import { AsleepGate } from "@/components/keeper-asleep";

export const metadata: Metadata = { title: "Hedge a perp · sprd." };

/** Hedge a Phoenix perp (or a made-up one) with a distribution-market trade. */
export default function HedgePage() {
  return (
    <AsleepGate>
      <HedgeView />
    </AsleepGate>
  );
}
