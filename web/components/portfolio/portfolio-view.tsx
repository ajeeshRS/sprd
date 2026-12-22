"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { AssetIcon } from "@/components/ui/asset-icon";
import { useState } from "react";
import { BigUsd } from "@/components/ui/big-usd";
import { Button } from "@/components/ui/button";
import { Countdown } from "@/components/ui/countdown";
import { Tag } from "@/components/ui/tag";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { useConnectDialog } from "@/components/wallet/wallet-ui";
import { HistoryList } from "./history-list";
import { useMarketsById, useMyPositions, useOraclePrice } from "@/lib/chain/hooks";
import { isStuck } from "@/lib/chain/keeper";
import { useClaimed } from "@/lib/claimed";
import { buildClaims } from "@/lib/chain/tx";
import { useSendTx } from "@/lib/chain/use-send";
import { payout } from "@/lib/dm";
import { formatClock, formatPrice, formatUsd } from "@/lib/format";
import type { Market, Position } from "@/lib/markets";
import { readout } from "@/lib/readout";
import { useNow } from "@/lib/use-now";

type Row = { p: Position; value: number | null };
type Group = { market: Market; rows: Row[]; state: "live" | "settling" | "settled" };

function GroupCard({ g: raw }: { g: Group }) {
  const { connection } = useConnection();
  const send = useSendTx();
  const [busy, setBusy] = useState(false);
  const markClaimed = useClaimed((s) => s.add);
  const { market } = raw;
  const now = useNow(5000);
  // Live groups are valued at this market's own live Pyth price.
  const spot = useOraclePrice(market.feedId)?.price ?? null;
  const g: Group =
    raw.state === "live"
      ? { ...raw, rows: raw.rows.map((r) => ({ ...r, value: spot === null ? null : Math.max(0, r.p.collateral + payout(spot, r.p.from, r.p.to, market.k)) })) }
      : raw;
  const posted = g.rows.reduce((s, r) => s + r.p.collateral, 0);
  const value = g.rows.reduce((s, r) => s + (r.value ?? 0), 0);
  return (
    <article className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <AssetIcon symbol={market.symbol} size={32} />
          <div>
          <Link href={`/m/${market.id}`} className="text-base font-medium tracking-[-0.02em] [@media(hover:hover)]:hover:underline">
            Where will {market.symbol} be at {formatClock(market.expiry)}?
          </Link>
          <p className="mt-0.5 text-[0.8125rem] text-muted">
            {market.pair} · {market.round} market
          </p>
          </div>
        </div>
        <Tag tone={g.state === "live" ? "brand" : g.state === "settled" ? "ink" : "crowd"} tail="none" className="tnum">
          {g.state === "live" ? (
            <>
              <span className="mr-1 opacity-60">Closes in</span>
              <Countdown to={market.expiry} />
            </>
          ) : g.state === "settling" ? (
            isStuck(market, now) ? "Closed, never settled" : "Settling with Pyth…"
          ) : (
            `Closed at $${formatPrice(market.outcome!, market.tick)}`
          )}
        </Tag>
      </div>
      <ul className="mt-3 flex flex-col divide-y divide-line text-[0.8125rem]">
        {g.rows.map(({ p, value: v }) => {
          const r = readout(p.to, market.tick);
          return (
            <li key={p.id} className="tnum flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                Your curve: most likely <span className="font-medium">{r.mostLikely}</span>
                <span className="text-muted"> · 2 in 3 {r.band}</span>
              </span>
              <span className="text-right">
                <span className="text-muted">posted {formatUsd(p.collateral)}</span>
                {v !== null && (
                  <span className={`ml-3 font-medium ${v >= p.collateral ? "text-gain" : "text-loss"}`}>
                    {g.state === "settled" ? "pays " : "worth "}
                    {formatUsd(v)}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-[0.8125rem]">
        <span className="tnum text-muted">
          {g.state === "live" ? "If it closed at the Pyth price now: " : g.state === "settled" ? "You get back: " : "Waiting for the first Pyth price after close"}
          {g.state !== "settling" && <span className="font-medium text-ink">{formatUsd(value)}</span>}
          {g.state !== "settling" && <span> ({formatUsd(value - posted, true)})</span>}
        </span>
        {g.state === "settled" && (
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const ps = g.rows.map((r) => r.p);
              const sig = await send((owner) => buildClaims(connection, owner, ps), { sending: "Claiming…", done: `Claimed ${formatUsd(value)}.` });
              if (sig) markClaimed(ps.map((p) => p.id));
              setBusy(false);
            }}
          >
            Claim {formatUsd(value)}
          </Button>
        )}
      </div>
    </article>
  );
}

export function PortfolioView() {
  const { publicKey } = useWallet();
  const openConnect = useConnectDialog((s) => s.setOpen);
  const [tab, setTab] = useState<"open" | "history">("open");

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[clamp(1.625rem,3vw,2.25rem)] leading-[1.1] font-semibold tracking-[-0.035em]">Portfolio</h1>
        <p className="mt-1 text-sm text-muted">Your positions across every market, what you can claim, and how past ones closed.</p>
      </div>
      {publicKey && (
        <SegmentedTabs
          label="Positions"
          value={tab}
          onChange={setTab}
          options={[
            { value: "open", label: "Open" },
            { value: "history", label: "History" },
          ]}
        />
      )}
    </div>
  );
  return (
    <section className="mx-auto flex w-full max-w-[77.5rem] flex-col gap-5 px-5 pb-16 sm:px-8">
      {header}
      {!publicKey ? (
        <div className="card px-6 py-10 text-center">
          <p className="text-base font-medium">Connect a wallet to see your positions.</p>
          <Button className="mt-4" onClick={() => openConnect(true)}>
            Connect wallet
          </Button>
        </div>
      ) : tab === "open" ? (
        <OpenPositions />
      ) : (
        <HistoryList wallet={publicKey.toBase58()} />
      )}
    </section>
  );
}

function OpenPositions() {
  const { data: positions } = useMyPositions();
  // Only the markets this wallet holds positions in, not the whole list.
  const { data: markets } = useMarketsById(positions?.map((p) => p.market) ?? []);
  const now = useNow(5000);

  // Markets load after positions (they come from them): wait for both.
  if (!positions || !markets || (positions.length > 0 && markets.length === 0)) return <div className="h-64 animate-pulse rounded-card bg-sunken motion-reduce:animate-none" />;

  const byId = new Map(markets.map((m) => [m.id, m]));
  const groups: Group[] = [];
  for (const p of positions) {
    const market = byId.get(p.market);
    if (!market) continue;
    let g = groups.find((x) => x.market.id === market.id);
    if (!g) {
      const state = market.status === "settled" ? "settled" : now !== null && now >= market.expiry ? "settling" : "live";
      g = { market, rows: [], state };
      groups.push(g);
    }
    const x = g.state === "settled" ? market.outcome : null; // live groups are valued in GroupCard
    g.rows.push({ p, value: x === null ? null : Math.max(0, p.collateral + payout(x, p.from, p.to, market.k)) });
  }
  const order = { settled: 0, live: 1, settling: 2 } as const;
  groups.sort((a, b) => order[a.state] - order[b.state] || a.market.expiry - b.market.expiry);

  const posted = groups.flatMap((g) => g.rows).reduce((s, r) => s + r.p.collateral, 0);
  const claimable = groups.filter((g) => g.state === "settled").flatMap((g) => g.rows).reduce((s, r) => s + (r.value ?? 0), 0);

  if (groups.length === 0) {
    return (
      <div className="card px-6 py-10 text-center">
        <p className="text-base font-medium">No open positions.</p>
        <p className="mt-1 text-sm text-muted">Claimed positions move to History.</p>
        <Link href="/markets" className="mt-5 inline-block text-sm font-medium underline">
          View live markets
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card px-4 py-3.5">
          <div className="text-[0.8125rem] text-muted">Posted in open positions</div>
          <BigUsd value={posted} size="md" />
        </div>
        <div className="card px-4 py-3.5">
          <div className="text-[0.8125rem] text-muted">Ready to claim</div>
          <BigUsd value={claimable} size="md" className={claimable > 0 ? "text-gain" : undefined} />
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {groups.map((g) => (
          <GroupCard key={g.market.id} g={g} />
        ))}
      </div>
    </div>
  );
}
