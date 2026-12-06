"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { clsx } from "clsx";
import { useState, type ReactNode } from "react";
import { BigUsd } from "@/components/ui/big-usd";
import { Button } from "@/components/ui/button";
import { useConnectDialog } from "@/components/wallet/wallet-ui";
import { buildTrade } from "@/lib/chain/tx";
import { useSendTx } from "@/lib/chain/use-send";
import { maxProfit, minSigma, profitZones, rangeProbability, rangeToCurve, type Gaussian } from "@/lib/dm";
import { formatPct, formatPrice, formatUsd, formatZones } from "@/lib/format";
import { chartWindow, type Market } from "@/lib/markets";
import { quote } from "@/lib/moves";
import { useRange } from "@/lib/range-store";

/** Re-mounts on each animated commit so the blur crossfade plays; static otherwise. */
function Swap({ k, animateOn, children, className }: { k: number; animateOn: boolean; children: ReactNode; className?: string }) {
  return (
    <span key={animateOn ? k : "static"} className={clsx(animateOn && "quote-swap", "inline-block", className)}>
      {children}
    </span>
  );
}

function PriceInput({ label, value, tick, onCommit }: { label: string; value: number; tick: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? formatPrice(value, tick).replace(/,/g, "");
  const commit = () => {
    if (draft === null) return;
    const v = Number(draft.replace(/[$,\s]/g, ""));
    setDraft(null);
    if (Number.isFinite(v)) onCommit(v);
  };
  return (
    <label className="flex-1 rounded-xl bg-sunken px-3 py-2 focus-within:ring-2 focus-within:ring-you/40">
      <span className="block text-[0.6875rem] text-muted">{label}</span>
      <span className="flex items-baseline text-base font-medium tracking-[-0.02em]">
        <span className="text-muted">$</span>
        <input
          inputMode="decimal"
          value={shown}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          className="tnum w-full min-w-0 bg-transparent outline-none"
          aria-label={`${label} price`}
        />
      </span>
    </label>
  );
}

/** Pick your own range: handles on the chart, or these inputs, then one trade. */
export function TradeTicket({ market, crowd, spot, tradable }: { market: Market; crowd: Gaussian; spot: number | null; tradable: boolean }) {
  const { k, b, tick } = market;
  const lo = useRange((s) => s.lo);
  const hi = useRange((s) => s.hi);
  const version = useRange((s) => s.version);
  const source = useRange((s) => s.source);
  const setRange = useRange((s) => s.setRange);
  const animateOn = source === "drag" || source === "preset";
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const openConnect = useConnectDialog((s) => s.setOpen);
  const send = useSendTx();
  const [busy, setBusy] = useState(false);

  const live: Market = { ...market, crowd };
  const minW = 2 * minSigma(k, b);
  const g = rangeToCurve(lo, hi, k, b);
  const q = quote(live, g);
  const best = maxProfit(crowd, g, k);
  const zones = profitZones(crowd, g, k, chartWindow(market));
  const odds = rangeProbability(lo, hi, crowd);
  const snap = (v: number) => Math.round(v / tick) * tick;
  const centre = spot ?? crowd.mu;

  const presets: { label: string; range: () => [number, number] }[] = [
    { label: "Tight", range: () => [centre - minW / 2, centre + minW / 2] },
    { label: "Balanced", range: () => [centre - crowd.sigma / 2, centre + crowd.sigma / 2] },
    { label: "Wide", range: () => [centre - crowd.sigma, centre + crowd.sigma] },
    { label: "Follow crowd", range: () => [crowd.mu - 0.6745 * crowd.sigma, crowd.mu + 0.6745 * crowd.sigma] },
  ];

  const setFromInput = (which: "lo" | "hi") => (v: number) => {
    let l = which === "lo" ? v : lo;
    let h = which === "hi" ? v : hi;
    if (which === "lo") l = Math.min(l, h - minW);
    else h = Math.max(h, l + minW);
    setRange(snap(l), snap(h), "input");
  };

  const place = async () => {
    if (!publicKey) return openConnect(true);
    setBusy(true);
    await send((owner) => buildTrade(connection, owner, market, g, q.cost), {
      sending: `Placing $${formatPrice(lo, tick)} – $${formatPrice(hi, tick)} on ${market.symbol}…`,
      done: `Trade placed. Max loss ${formatUsd(q.cost)}, pays up to ${formatUsd(q.cost + best.v)}.`,
    });
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center gap-2">
        <PriceInput label="From" value={lo} tick={tick} onCommit={setFromInput("lo")} />
        <span className="text-muted">–</span>
        <PriceInput label="To" value={hi} tick={tick} onCommit={setFromInput("hi")} />
      </div>

      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button
            key={p.label}
            onClick={() => {
              const [l, h] = p.range();
              setRange(snap(l), Math.max(snap(h), snap(l) + minW), "preset");
            }}
            className="pressable h-7 rounded-full border border-line px-3 text-xs font-medium text-ink-2 [@media(hover:hover)]:hover:border-ink/30 [@media(hover:hover)]:hover:text-ink"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-canvas p-3.5">
        <div className="text-xs text-muted">You pay · this is your max loss</div>
        <BigUsd value={q.cost} size="lg" className="mt-1" />
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-[0.8125rem]">
          <div>
            <dt className="text-muted">Pays up to</dt>
            <dd className="tnum mt-0.5 font-medium text-gain">
              <Swap k={version} animateOn={animateOn}>{formatUsd(q.cost + best.v)}</Swap>
            </dd>
          </div>
          <div>
            <dt className="text-muted">Pays most at</dt>
            <dd className="tnum mt-0.5 font-medium">
              <Swap k={version} animateOn={animateOn}>${formatPrice(best.x, tick)}</Swap>
            </dd>
          </div>
          <div>
            <dt className="text-muted">You profit if it closes</dt>
            <dd className="tnum mt-0.5 font-medium">
              <Swap k={version} animateOn={animateOn}>{formatZones(zones, tick)}</Swap>
            </dd>
          </div>
          <div>
            <dt className="text-muted">Crowd&apos;s odds</dt>
            <dd className="tnum mt-0.5 font-medium">
              <Swap k={version} animateOn={animateOn}>{formatPct(odds)}</Swap>
            </dd>
          </div>
        </dl>
      </div>

      <Button block onClick={place} disabled={!tradable || busy || (publicKey !== null && !q.valid)}>
        {!tradable ? "Market closed" : !publicKey ? "Connect wallet to trade" : `Place trade · ${formatUsd(q.cost)}`}
      </Button>
    </div>
  );
}
