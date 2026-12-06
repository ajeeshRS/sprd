import type { Metadata } from "next";
import { BackView } from "@/components/back/back-view";

export const metadata: Metadata = { title: "Back a market · sprd." };

/** Open and fund a market: the backer is the house, with a capped, known maximum loss. */
export default function BackPage() {
  return <BackView />;
}
