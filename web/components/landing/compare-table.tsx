import { Check, Minus } from "lucide-react";
import { Mark } from "@/components/brand/mark";
import { Reveal } from "./reveal";

type Cell = "yes" | "no" | string;

// Honest comparisons only: a dash where a product simply doesn't do it, a word where it's "sort of".
const ROWS: { label: string; sprd: Cell; brackets: Cell; perps: Cell }[] = [
  { label: "Trade any price range", sprd: "yes", brackets: "Fixed brackets", perps: "no" },
  { label: "Paid by how close you land", sprd: "yes", brackets: "no", perps: "no" },
  { label: "Max loss known before you sign", sprd: "yes", brackets: "yes", perps: "Isolated margin" },
  { label: "No liquidations", sprd: "yes", brackets: "yes", perps: "no" },
  { label: "One pool prices every outcome", sprd: "yes", brackets: "One book per bracket", perps: "no" },
  { label: "Trade volatility (Calm, Wild)", sprd: "yes", brackets: "no", perps: "no" },
  { label: "Hedge a perp at the close", sprd: "yes", brackets: "One price level", perps: "no" },
  { label: "Settles at a set time, on Pyth", sprd: "yes", brackets: "Varies", perps: "No expiry" },
];

function Value({ v, strong }: { v: Cell; strong?: boolean }) {
  if (v === "yes") return <Check className={strong ? "mx-auto h-5 w-5 text-gain" : "mx-auto h-5 w-5 text-ink-2"} aria-label="Yes" />;
  if (v === "no") return <Minus className="mx-auto h-5 w-5 text-ghost" aria-label="No" />;
  return <span className="text-xs text-muted">{v}</span>;
}

/** RAX-style comparison: the product against what traders use today. */
export function CompareTable() {
  return (
    <section className="mx-auto w-full max-w-[70rem] px-6 py-24 sm:px-12 lg:px-16">
      <Reveal className="grid gap-8 lg:grid-cols-[1fr_1.4fr] lg:items-center">
        <div>
          <h2 className="max-w-[16ch] text-[clamp(1.75rem,3.2vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.04em]">How it compares</h2>
          <p className="mt-3 max-w-[46ch] text-base leading-relaxed text-ink-2">
            Distribution markets come from a 2024 Paradigm paper. Instead of a yes/no contract per bracket, one curve prices
            every possible outcome.
          </p>
        </div>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[32.5rem] text-[0.875rem]">
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                <th className="px-5 py-3 text-left font-medium" />
                <th className="px-3 py-3 font-medium">
                  <span className="inline-flex items-center gap-1.5 text-ink">
                    <Mark className="h-4 w-4" />
                    sprd.
                  </span>
                </th>
                <th className="px-3 py-3 font-medium">Bracket markets</th>
                <th className="px-3 py-3 font-medium">Perps</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.label} className="border-b border-line last:border-0">
                  <td className="px-5 py-2.5 text-ink-2">{r.label}</td>
                  <td className="bg-brand-sky/40 px-3 py-2.5 text-center">
                    <Value v={r.sprd} strong />
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <Value v={r.brackets} />
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <Value v={r.perps} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>
    </section>
  );
}
