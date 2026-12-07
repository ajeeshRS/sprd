"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { HistoryRow } from "@/app/api/history/[wallet]/route";
import { AssetIcon } from "@/components/ui/asset-icon";
import { explorerTx } from "@/lib/chain/use-send";
import { useClaimed } from "@/lib/claimed";
import { formatClock, formatPrice, formatUsd } from "@/lib/format";
import { readout } from "@/lib/readout";

const day = (t: number) => new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Closed (claimed) positions, rebuilt server-side from the program's events. */
export function HistoryList({ wallet }: { wallet: string }) {
  const claimedCount = useClaimed((s) => s.ids.size); // refetch after a claim
  const [state, setState] = useState<{ key: string; rows: HistoryRow[] | null; error: string | null }>({ key: "", rows: null, error: null });
  const key = `${wallet}:${claimedCount}`;

  useEffect(() => {
    let live = true;
    fetch(`/api/history/${wallet}`)
      .then(async (r) => {
        const j = (await r.json()) as { rows?: HistoryRow[]; error?: string };
        if (!live) return;
        setState(r.ok && j.rows ? { key, rows: j.rows, error: null } : { key, rows: null, error: j.error ?? "Couldn't load history" });
      })
      .catch(() => live && setState({ key, rows: null, error: "Couldn't load history" }));
    return () => {
      live = false;
    };
  }, [wallet, key]);

  const rows = state.key === key ? state.rows : null;
  const error = state.key === key ? state.error : null;

  if (error) return <div className="card px-6 py-10 text-center text-sm text-muted">{error}</div>;
  if (!rows) return <div className="h-64 animate-pulse rounded-card bg-sunken motion-reduce:animate-none" />;
  if (rows.length === 0) {
    return (
      <div className="card px-6 py-10 text-center">
        <p className="text-base font-medium">No closed positions yet.</p>
        <p className="mt-1 text-sm text-muted">Once a market settles and you claim, the result shows up here.</p>
      </div>
    );
  }

  const staked = rows.reduce((s, r) => s + (r.staked ?? 0), 0);
  const received = rows.reduce((s, r) => s + r.received, 0);
  const known = rows.every((r) => r.staked !== null);
  const wins = rows.filter((r) => r.staked !== null && r.received > r.staked).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card px-4 py-3.5">
          <div className="text-[0.8125rem] text-muted">Closed positions</div>
          <div className="tnum mt-0.5 text-xl font-medium">{rows.length}</div>
        </div>
        <div className="card px-4 py-3.5">
          <div className="text-[0.8125rem] text-muted">Paid out</div>
          <div className="tnum mt-0.5 text-xl font-medium">{formatUsd(received)}</div>
        </div>
        <div className="card px-4 py-3.5">
          <div className="text-[0.8125rem] text-muted">Net result</div>
          {known ? (
            <div className={`tnum mt-1 text-2xl font-medium ${received >= staked ? "text-gain" : "text-loss"}`}>{formatUsd(received - staked, true)}</div>
          ) : (
            <div className="tnum mt-0.5 text-xl font-medium text-muted">—</div>
          )}
          <div className="mt-0.5 text-xs text-muted">
            {wins} of {rows.length} paid more than staked
          </div>
        </div>
      </div>

      <ul className="card flex flex-col divide-y divide-line p-0">
        {rows.map((r) => {
          const net = r.staked === null ? null : r.received - r.staked;
          const rd = r.curve ? readout(r.curve, r.tick) : null;
          return (
            <li key={r.position} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-start gap-3.5">
                <AssetIcon symbol={r.symbol} size={32} />
                <div className="min-w-0">
                  <Link href={`/m/${r.market}`} className="font-medium tracking-[-0.01em] [@media(hover:hover)]:hover:underline">
                    {r.symbol} at {formatClock(r.expiry)}
                    <span className="text-muted"> · {day(r.expiry)}</span>
                  </Link>
                  <p className="tnum mt-0.5 text-[0.8125rem] text-muted">
                    {r.round} · closed at {r.outcome === null ? "…" : `$${formatPrice(r.outcome, r.tick)}`}
                    {rd && (
                      <>
                        {" "}
                        · you said {rd.mostLikely}
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="tnum flex items-center gap-4 text-[0.875rem]">
                <span className="text-right">
                  <span className="block text-muted">
                    {r.staked === null ? "" : `${formatUsd(r.staked)} → `}
                    {formatUsd(r.received)}
                  </span>
                  {net !== null && <span className={`block font-medium ${net >= 0 ? "text-gain" : "text-loss"}`}>{formatUsd(net, true)}</span>}
                </span>
                <a
                  href={explorerTx(r.tx)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Claim transaction on Solana Explorer"
                  className="pressable grid h-8 w-8 place-items-center rounded-full text-muted ring-1 ring-line ring-inset [@media(hover:hover)]:hover:bg-raised [@media(hover:hover)]:hover:text-ink"
                >
                  <ArrowUpRight className="h-4 w-4" aria-hidden />
                </a>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">Read from the program&apos;s events in your wallet&apos;s recent transactions. Each result links to its claim on Solana Explorer.</p>
    </div>
  );
}
