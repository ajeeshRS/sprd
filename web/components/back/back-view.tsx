"use client";

import { BN } from "@anchor-lang/core";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { clsx } from "clsx";
import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { AssetIcon } from "@/components/ui/asset-icon";
import { Button } from "@/components/ui/button";
import { useConnectDialog } from "@/components/wallet/wallet-ui";
import { ASSETS, DURATIONS, PROGRAM_ID, US_EQUITIES } from "@/lib/chain/config";
import { useMarkets, useOraclePrice, useUsdcBalance } from "@/lib/chain/hooks";
import { useKeeperAsleep } from "@/lib/chain/keeper";
import { buildCreateMarket, buildWithdrawBacking } from "@/lib/chain/tx";
import { useSendTx } from "@/lib/chain/use-send";
import { curve, type Gaussian } from "@/lib/dm";
import { formatClock, formatPrice, formatUsd } from "@/lib/format";
import type { Market } from "@/lib/markets";
import { moveTarget, quote } from "@/lib/moves";
import { useNow } from "@/lib/use-now";

const CLOSES = [
  { label: "15 min", secs: 15 * 60 },
  { label: "1 hour", secs: 3600 },
  { label: "4 hours", secs: 4 * 3600 },
  { label: "1 day", secs: 24 * 3600 },
];
const CRYPTO = ASSETS.filter((a) => !US_EQUITIES.has(a.symbol));
const chip = (on: boolean) =>
  clsx(
    "pressable h-8 rounded-full px-3.5 text-[0.8125rem] font-medium",
    on ? "bg-ink text-canvas" : "bg-raised text-ink-2 ring-1 ring-inset ring-line [@media(hover:hover)]:hover:bg-sunken",
  );

/**
 * A sensible starting width for a new market: what the live markets on this asset
 * imply, scaled to the new horizon (price noise grows with the square root of time).
 * Falls back to 0.3% per 15 minutes when there's nothing live.
 */
function suggestedMove(markets: Market[], symbol: string, horizon: number): number {
  const live = markets.find((m) => m.symbol === symbol && m.status === "open" && DURATIONS.some((d) => d.label === m.round && d.secs > 0));
  if (live) {
    const h = DURATIONS.find((d) => d.label === live.round)!.secs;
    return (live.crowd.sigma / live.crowd.mu) * Math.sqrt(horizon / h);
  }
  return 0.003 * Math.sqrt(horizon / 900);
}

/** A fresh market id. Any id that isn't the keeper's (expiry * 100 + asset * 10 + round) reads as a custom market. */
function newMarketId(): BN {
  return new BN(Date.now()).muln(1000).addn(Math.floor(Math.random() * 1000));
}

/** A tiny preview of the opening curve. */
function CurvePreview({ g }: { g: Gaussian }) {
  const W = 300;
  const H = 70;
  const N = 60;
  const lo = g.mu - 3.2 * g.sigma;
  const pts = Array.from({ length: N + 1 }, (_, i) => {
    const x = lo + (6.4 * g.sigma * i) / N;
    const y = Math.exp(-0.5 * ((x - g.mu) / g.sigma) ** 2);
    return `${((i / N) * W).toFixed(1)},${(H - 4 - y * (H - 10)).toFixed(1)}`;
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full" aria-hidden>
      <polygon points={`0,${H - 4} ${pts.join(" ")} ${W},${H - 4}`} className="fill-crowd/10" />
      <polyline points={pts.join(" ")} fill="none" className="stroke-crowd" strokeWidth={1.5} />
    </svg>
  );
}

/** What the creator gets back from a settled market: backing + f_first(x*) − f_last(x*). */
const creatorPayout = (m: Market) => (m.outcome === null ? null : Math.max(0, m.b + curve(m.outcome, m.initial, m.k) - curve(m.outcome, m.crowd, m.k)));

function YourMarkets({ markets }: { markets: Market[] }) {
  const { connection } = useConnection();
  const send = useSendTx();
  const [busy, setBusy] = useState<string | null>(null);
  if (markets.length === 0) return <p className="text-sm text-ink-2">Markets you open appear here, with your payout once they settle.</p>;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {markets.map((m) => {
        const back = creatorPayout(m);
        return (
          <li key={m.id} className="tnum flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <Link href={`/m/${m.id}`} className="flex min-w-0 items-center gap-3 [@media(hover:hover)]:hover:text-ink">
              <AssetIcon symbol={m.symbol} size={28} className="rounded-lg" />
              <span className="min-w-0">
                <span className="block font-medium">
                  {m.symbol} by {formatClock(m.expiry)}
                </span>
                <span className="block text-xs text-muted">
                  Backed {formatUsd(m.b)} · {m.trades} {m.trades === 1 ? "trade" : "trades"}
                  {m.outcome !== null && ` · closed at $${formatPrice(m.outcome, m.tick)}`}
                </span>
              </span>
            </Link>
            {m.status === "open" ? (
              <span className="text-xs text-muted">Live</span>
            ) : m.creatorWithdrawn ? (
              <span className="text-xs text-muted">Withdrawn</span>
            ) : (
              <Button
                size="sm"
                disabled={busy !== null}
                onClick={async () => {
                  setBusy(m.id);
                  await send((owner) => buildWithdrawBacking(connection, owner, m), { sending: "Withdrawing…", done: `Withdrew ${formatUsd(back ?? 0)}.` });
                  setBusy(null);
                }}
              >
                Withdraw {formatUsd(back ?? 0)}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function BackView() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const openConnect = useConnectDialog((s) => s.setOpen);
  const send = useSendTx();
  const { data } = useMarkets("all");
  const asleep = useKeeperAsleep();
  const { balance } = useUsdcBalance();
  const now = useNow(5000);
  const [symbol, setSymbol] = useState("SOL");
  const [closeIn, setCloseIn] = useState(3600);
  const [movePct, setMovePct] = useState<number | null>(null); // null: use the suggestion
  const [backing, setBacking] = useState(1000);
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);

  const asset = CRYPTO.find((a) => a.symbol === symbol)!;
  const oracle = useOraclePrice(asset.feedId);
  const markets = useMemo(() => data ?? [], [data]);
  const mine = useMemo(() => markets.filter((m) => m.creator === publicKey?.toBase58()).sort((a, b) => b.expiry - a.expiry), [markets, publicKey]);

  const suggestion = suggestedMove(markets, symbol, closeIn);
  const move = movePct ?? Math.round(suggestion * 10000) / 100; // percent, 2 decimals
  const spot = oracle?.price ?? null;
  // Close on a 5-minute boundary at least the chosen time away.
  const expiry = now === null ? null : Math.ceil((now + closeIn) / 300) * 300;
  const start: Gaussian | null = spot === null ? null : { mu: spot, sigma: spot * (move / 100) };

  // What a one-tap trade would cost on the market you're about to open.
  const preview = useMemo(() => {
    if (!start) return null;
    const k = backing * Math.sqrt(0.22 * start.sigma * Math.sqrt(Math.PI));
    const m = { crowd: start, k, b: backing, status: "open" } as Market;
    return quote(m, moveTarget(m, "higher"));
  }, [start?.mu, start?.sigma, backing]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async () => {
    if (!publicKey) return openConnect(true);
    if (!start || expiry === null) return;
    setBusy(true);
    const marketId = newMarketId();
    const sig = await send((owner) => buildCreateMarket(connection, owner, { marketId, feedId: asset.feedId, start, backing, expiry }), {
      sending: `Opening your ${symbol} market…`,
      done: `Market opened with ${formatUsd(backing)} of backing.`,
    });
    if (sig) {
      const [pda] = PublicKey.findProgramAddressSync([new TextEncoder().encode("market"), publicKey.toBuffer(), marketId.toArrayLike(Uint8Array as never, "le", 8)], PROGRAM_ID);
      setOpened(pda.toBase58());
    }
    setBusy(false);
  };

  const short = balance !== null && balance < backing;

  return (
    <div className="mx-auto w-full max-w-[77.5rem] px-5 pt-6 pb-16 sm:px-8">
      <h1 className="text-[clamp(1.625rem,3vw,2.25rem)] leading-[1.1] font-semibold tracking-[-0.035em]">Back a market</h1>
      <p className="mt-1 text-sm text-muted">Open a market on any asset and fund its pool. You earn when traders misjudge where the price lands.</p>
      {asleep && (
        <p className="mt-4 rounded-xl bg-white/[0.025] px-3 py-2.5 text-sm text-ink-2 ring-1 ring-inset ring-white/[0.06]">
          The bot that settles markets is offline, so a market opened now won&apos;t settle on its own and its test USDC would stay locked.
        </p>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
        <section className="card flex flex-col gap-5 p-4 sm:p-5" aria-label="New market">
          <div>
            <p className="mb-2 text-xs text-muted">Asset</p>
            <div className="flex flex-wrap gap-1.5">
              {CRYPTO.map((a) => (
                <button key={a.symbol} type="button" onClick={() => (setSymbol(a.symbol), setMovePct(null))} aria-pressed={symbol === a.symbol} className={chip(symbol === a.symbol)}>
                  {a.symbol}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs text-muted">Closes in</p>
            <div className="flex flex-wrap gap-1.5">
              {CLOSES.map((c) => (
                <button key={c.secs} type="button" onClick={() => (setCloseIn(c.secs), setMovePct(null))} aria-pressed={closeIn === c.secs} className={chip(closeIn === c.secs)}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="flex items-center justify-between text-xs text-muted">
              Starting forecast: expected move by the close
              <span className="tnum text-ink-2">±{move.toFixed(2)}%</span>
            </span>
            <input
              type="range"
              min={0.05}
              max={5}
              step={0.05}
              value={move}
              onChange={(e) => setMovePct(Number(e.target.value))}
              className="glass-range mt-3"
              style={{ "--fill": `${((move - 0.05) / 4.95) * 100}%` } as CSSProperties}
            />
            <span className="mt-1.5 block text-[0.6875rem] text-ghost">
              Suggested ±{(suggestion * 100).toFixed(2)}% from what live {symbol} markets imply. Traders move it from there.
            </span>
          </label>
          <label className="block">
            <span className="flex items-center justify-between text-xs text-muted">
              Backing (USDC)
              <span className="tnum text-ink-2">{formatUsd(backing)}</span>
            </span>
            <input
              type="range"
              min={200}
              max={5000}
              step={50}
              value={backing}
              onChange={(e) => setBacking(Number(e.target.value))}
              className="glass-range mt-3"
              style={{ "--fill": `${((backing - 200) / 4800) * 100}%` } as CSSProperties}
            />
            <span className="mt-1.5 block text-[0.6875rem] text-ghost">More backing means a deeper pool: bigger trades and bigger hedges fit.</span>
          </label>
        </section>

        <aside className="card flex flex-col gap-4 p-4 sm:p-5" aria-label="Summary">
          <div className="flex items-center gap-2.5">
            <AssetIcon symbol={symbol} size={28} className="rounded-lg" />
            <p className="text-sm font-medium">
              Where will {symbol} be at {expiry === null ? "…" : formatClock(expiry)}?
            </p>
          </div>
          {start ? (
            <div>
              <CurvePreview g={start} />
              <p className="tnum mt-1 text-xs text-muted">
                Opens at ${formatPrice(start.mu, asset.tick)} ± ${formatPrice(start.sigma, asset.tick)} (a 2-in-3 band)
              </p>
            </div>
          ) : (
            <div className="h-20 animate-pulse rounded-xl bg-sunken motion-reduce:animate-none" />
          )}
          <dl className="grid gap-2 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted">Most you can lose</dt>
              <dd className="tnum font-medium">{formatUsd(backing)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted">A one-tap trade costs</dt>
              <dd className="tnum">{preview ? `${formatUsd(preview.cost)}, pays up to ${formatUsd(preview.cost + preview.best)}` : "…"}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted">Settles on</dt>
              <dd>Pyth&apos;s price at the close</dd>
            </div>
          </dl>
          <p className="text-xs leading-relaxed text-muted">
            You&apos;re the other side of every trade. At the close you get your backing plus or minus how far traders moved the curve toward or away from
            where the price lands, and never less than zero.
          </p>
          <Button block onClick={open} disabled={busy || (publicKey !== null && (!start || short))}>
            {!publicKey ? "Connect wallet to open" : busy ? "Opening…" : short ? "Not enough test USDC" : `Open and back · ${formatUsd(backing)}`}
          </Button>
          {opened && (
            <Link href={`/m/${opened}`} className="text-center text-sm font-medium text-brand-light underline underline-offset-2">
              View your market
            </Link>
          )}
        </aside>
      </div>

      {publicKey && (
        <section className="card mt-5 p-4 sm:p-5" aria-label="Your markets">
          <h2 className="mb-2 text-base font-semibold tracking-[-0.02em]">Your markets</h2>
          <YourMarkets markets={mine} />
        </section>
      )}
    </div>
  );
}
