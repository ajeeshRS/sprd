import type { Metadata } from "next";
import { ForecastView } from "@/components/forecast/forecast-view";

export const metadata: Metadata = { title: "Forecasts · sprd." };

/** Every market's curve as a public forecast: live, scored against outcomes, and readable on-chain. */
export default function ForecastsPage() {
  return <ForecastView />;
}
