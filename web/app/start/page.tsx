import type { Metadata } from "next";
import { AsleepGate } from "@/components/keeper-asleep";
import { Onboarding } from "@/components/onboarding/onboarding";

export const metadata: Metadata = { title: "Get started · sprd." };

export default function StartPage() {
  return (
    <AsleepGate>
      <Onboarding />
    </AsleepGate>
  );
}
