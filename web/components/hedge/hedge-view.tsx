"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { clsx } from "clsx";
import { ArrowRight } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import type { PhoenixPosition } from "@/app/api/phoenix/[wallet]/route";
import { AssetIcon } from "@/components/ui/asset-icon";
import { Button } from "@/components/ui/button";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { useConnectDialog } from "@/components/wallet/wallet-ui";
import { useMarkets, useOraclePrice } from "@/lib/chain/hooks";
import { buildTrade } from "@/lib/chain/tx";
import { useSendTx } from "@/lib/chain/use-send";
import { formatClock, formatPrice, formatUsd } from "@/lib/format";
import { bestHedge, comfortableSize, perpPnlAt, samplePosition, scaleHedge, TOO_BIG_COVER, type PerpPosition } from "@/lib/hedge";
import type { Market } from "@/lib/markets";
import { quote } from "@/lib/moves";
import { useNow } from "@/lib/use-now";
import { HedgeChart } from "./hedge-chart";

const LEVERAGES = [2, 5, 10, 20];
const field = "h-10 w-full rounded-xl bg-sunken px-3.5 text-sm text-ink outline-none ring-1 ring-inset ring-line placeholder:text-ghost focus:ring-you/50";
const chip = (on: boolean) =>
  clsx(
    "pressable h-8 rounded-full px-3.5 text-[0.8125rem] font-medium",
    on ? "bg-ink text-canvas" : "bg-raised text-ink-2 ring-1 ring-inset ring-line [@media(hover:hover)]:hover:bg-sunken",
  );

/** Markets you can still hedge on: open, with at least a minute left. */
function useOpenMarkets(now: number | null) {
  const { data } = useMarkets();
  return useMemo(() => (data ?? []).filter((m) => m.status === "open" && now !== null && m.expiry - now > 60), [data, now]);
}

/** A wallet's Phoenix positions, loaded on demand through /api/phoenix. */
type Fit = "good" | "big" | "small" | "none";
const FIT_ORDER: Record<Fit, number> = { good: 0, big: 1, small: 2, none: 3 };
const FIT_TAG: Record<Fit, string> = { good: "", big: "Too big", small: "Too small", none: "No market" };

/** How well Spread's market for this asset can hedge a position (full hedge, at the crowd's price). */
function fitOf(p: PhoenixPosition, markets: Market[]): Fit {
  const m = markets.filter((x) => x.symbol === p.symbol).sort((a, b) => a.expiry - b.expiry).at(-1);
  if (!m) return "none";
  const h = bestHedge(m, { symbol: p.symbol, size: p.size, entry: p.entry, mark: p.mark ?? p.entry, pnl: p.pnl, liquidation: p.liquidation }, m.crowd.mu);
  if (!h) return "small";
  return h.stress.cover < TOO_BIG_COVER ? "big" : "good";
}

function PhoenixSource({
  markets,
  selected,
  onSelect,
  onTry,
}: {
  markets: Market[];
  selected: string | null;
  /** `mine`: the loaded wallet is the connected one. */
  onSelect: (p: PhoenixPosition, mine: boolean) => void;
  onTry: () => void;
}) {
  const { publicKey } = useWallet();
  const [wallet, setWallet] = useState("");
  const [state, setState] = useState<{ loading: boolean; error: string | null; positions: PhoenixPosition[] | null; for: string | null }>({
    loading: false,
    error: null,
    positions: null,
    for: null,
  });
  const me = publicKey?.toBase58() ?? null;
  const address = wallet.trim() || me || "";
  // Whose positions are on screen: yours (the connected wallet) or someone else's.
  const mine = state.for !== null && state.for === me;

  const load = async () => {
    if (!address) return;
    setState({ loading: true, error: null, positions: null, for: null });
    try {
      const res = await fetch(`/api/phoenix/${address}`);
      const body = (await res.json()) as { positions?: PhoenixPosition[]; error?: string };
      if (!res.ok || !body.positions) throw new Error(body.error ?? "Couldn't load positions.");
      setState({ loading: false, error: null, positions: body.positions, for: address });
    } catch (e) {
      setState({ loading: false, error: (e as Error).message, positions: null, for: null });
    }
  };

  // Positions this market hedges well first, then too big, too small, and no market.
  const rows = useMemo(
    () =>
      (state.positions ?? [])
        .map((p) => ({ p, fit: fitOf(p, markets) }))
        .sort((a, b) => FIT_ORDER[a.fit] - FIT_ORDER[b.fit] || b.p.value - a.p.value),
    [state.positions, markets],
  );

  return (
    <div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <input
          value={wallet}
          onChange={(e) => setWallet(e.target.value)}
          placeholder={publicKey ? `Your wallet (${publicKey.toBase58().slice(0, 4)}…)` : "Paste a Solana wallet"}
          aria-label="Wallet address"
          spellCheck={false}
          className={clsx(field, "tnum min-w-0 flex-1")}
        />
        <Button type="submit" size="sm" intent="secondary" className="h-10 shrink-0" disabled={!address || state.loading}>
          {state.loading ? "Loading…" : !wallet.trim() && me ? "Load mine" : "Load"}
        </Button>
      </form>
      <p className="mt-2 text-xs text-muted">Read only, from Phoenix&apos;s public API. Nothing is signed or moved.</p>

      {state.error && <p className="mt-4 text-sm text-loss">{state.error}</p>}
      {state.positions && state.for && (
        <p className="mt-4 text-xs font-medium text-ink-2">{mine ? "Your positions" : `Positions of ${state.for.slice(0, 4)}…${state.for.slice(-4)}`}</p>
      )}
      {state.positions && state.for && !mine && (
        <p className="mt-2 rounded-xl bg-white/[0.025] px-3 py-2.5 text-xs leading-relaxed text-ink-2 ring-1 ring-inset ring-white/[0.06]">
          Viewing another wallet. A hedge is a separate Spread trade from your wallet; it isn&apos;t linked to this position.
        </p>
      )}
      {state.positions && state.positions.length === 0 && (
        <p className="mt-4 text-sm text-ink-2">
          No open Phoenix positions for this wallet.{" "}
          <button type="button" onClick={onTry} className="font-medium text-ink underline underline-offset-2">
            Try one instead
          </button>
        </p>
      )}
      {rows.length > 0 && (
        <ul className="-mx-1.5 mt-3 max-h-[22rem] overflow-y-auto">
          {rows.map(({ p, fit }) => {
            const ok = fit !== "none";
            const key = `${p.subaccount}:${p.symbol}`;
            return (
              <li key={key}>
                <button
                  type="button"
                  disabled={!ok}
                  onClick={() => onSelect(p, mine)}
                  aria-pressed={selected === key}
                  className={clsx(
                    "flex w-full items-center gap-3 rounded-xl px-1.5 py-2 text-left transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40",
                    selected === key ? "bg-white/[0.06]" : "[@media(hover:hover)]:enabled:hover:bg-white/[0.035]",
                  )}
                >
                  <AssetIcon symbol={p.symbol} size={28} className="rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      {p.symbol}
                      <span className={clsx("rounded px-1.5 py-px text-[0.6875rem]", p.size > 0 ? "bg-gain-soft text-gain" : "bg-loss/15 text-loss")}>{p.size > 0 ? "Long" : "Short"}</span>
                    </span>
                    <span className="tnum block truncate text-xs text-muted">
                      {formatUsd(p.value)} · entry ${p.entry.toLocaleString("en-US", { maximumSignificantDigits: 6 })}
                      {p.liquidation !== null && ` · liq. $${p.liquidation.toLocaleString("en-US", { maximumSignificantDigits: 6 })}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted">{FIT_TAG[fit]}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** A made-up position to hedge, for anyone without one on Phoenix. */
function TrySource({
  symbols,
  value,
  onChange,
}: {
  symbols: string[];
  value: { symbol: string; long: boolean; notional: number; leverage: number };
  onChange: (v: { symbol: string; long: boolean; notional: number; leverage: number }) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="mb-2 text-xs text-muted">Asset</p>
        <div className="flex flex-wrap gap-1.5">
          {symbols.map((s) => (
            <button key={s} type="button" onClick={() => onChange({ ...value, symbol: s })} aria-pressed={value.symbol === s} className={chip(value.symbol === s)}>
              {s}
            </button>
          ))}
        </div>
      </div>
      <SegmentedTabs
        label="Side"
        value={value.long ? "long" : "short"}
        onChange={(v) => onChange({ ...value, long: v === "long" })}
        options={[
          { value: "long", label: "Long" },
          { value: "short", label: "Short" },
        ]}
      />
      <label>
        <span className="mb-2 block text-xs text-muted">Position size (USD)</span>
        <input
          inputMode="decimal"
          value={value.notional || ""}
          onChange={(e) => onChange({ ...value, notional: Math.max(0, Number(e.target.value.replace(/[$,\s]/g, "")) || 0) })}
          className={clsx(field, "tnum")}
        />
      </label>
      <div>
        <p className="mb-2 text-xs text-muted">Leverage</p>
        <div className="flex gap-1.5">
          {LEVERAGES.map((l) => (
            <button key={l} type="button" onClick={() => onChange({ ...value, leverage: l })} aria-pressed={value.leverage === l} className={chip(value.leverage === l)}>
              {l}×
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The hedge for one position on one market: the chart, the numbers, and the trade. */
function HedgePanel({ position, markets, foreign }: { position: PerpPosition; markets: Market[]; /** The position belongs to another wallet. */ foreign: boolean }) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const openConnect = useConnectDialog((s) => s.setOpen);
  const send = useSendTx();
  const [marketId, setMarketId] = useState<string | null>(null);
  const [strength, setStrength] = useState(100);
  const [busy, setBusy] = useState(false);

  const choices = markets.filter((m) => m.symbol === position.symbol).sort((a, b) => a.expiry - b.expiry);
  const market = choices.find((m) => m.id === marketId) ?? choices.at(-1) ?? null;
  const oracle = useOraclePrice(market?.feedId ?? "");
  const spot = oracle?.price ?? market?.crowd.mu ?? 0;

  // ~10ms of grid search; the React Compiler memoises it on its inputs.
  const full = market ? bestHedge(market, position, spot) : null;
  const hedge = market && full ? scaleHedge(market, position, spot, full, strength / 100) : null;
  if (!market) return <p className="text-sm text-ink-2">No open {position.symbol} market right now. New ones open every 15 minutes.</p>;

  const q = hedge ? quote(market, hedge.target) : null;
  const perp = perpPnlAt(position, spot);
  const liqX = position.liquidation !== null ? position.liquidation * (spot / position.mark) : null;
  const cut = hedge ? 1 - hedge.swingAfter / hedge.swingBefore : 0;

  const place = async () => {
    if (!q || !hedge) return;
    if (!publicKey) return openConnect(true);
    setBusy(true);
    await send((owner) => buildTrade(connection, owner, market, hedge.target, q.cost), {
      sending: `Placing your ${market.symbol} hedge…`,
      done: `Hedge placed. Max loss ${formatUsd(q.cost)}.`,
    });
    setBusy(false);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Market to hedge on">
          {choices.map((m) => (
            <button key={m.id} type="button" onClick={() => setMarketId(m.id)} aria-pressed={m.id === market.id} className={chip(m.id === market.id)}>
              {m.round} · closes {formatClock(m.expiry)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4 text-xs text-ink-2">
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-[1.5px] border-dashed border-crowd" /> Perp alone
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-brand-gradient" /> Hedge
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-[3px] w-4 rounded-full bg-ink" /> Together
          </span>
        </div>
      </div>

      <div className="mt-3 rounded-2xl bg-canvas p-2 ring-1 ring-inset ring-line">
        <HedgeChart crowd={market.crowd} target={hedge?.target ?? null} k={market.k} perp={perp} spot={spot} liquidation={liqX} tick={market.tick} />
      </div>

      {hedge && q ? (
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-white/[0.025] p-3 ring-1 ring-inset ring-white/[0.06]">
            <dt className="text-xs text-muted">Hedge costs</dt>
            <dd className="tnum mt-1 text-lg leading-tight font-medium">{formatUsd(q.cost)}</dd>
            <dd className="mt-1 text-xs text-muted">The most you can lose on it</dd>
          </div>
          <div className="rounded-xl bg-white/[0.025] p-3 ring-1 ring-inset ring-white/[0.06]">
            <dt className="text-xs text-muted">How much your result can move</dt>
            <dd className="tnum mt-1 flex flex-wrap items-center gap-x-1.5 text-lg leading-tight font-medium whitespace-nowrap">
              <span className="text-ink-2">±{formatUsd(hedge.swingBefore)}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ghost" aria-label="becomes" />
              <span>±{formatUsd(hedge.swingAfter)}</span>
            </dd>
            <dd className="mt-1 text-xs text-gain">{Math.round(cut * 100)}% steadier at the close</dd>
          </div>
          <div className="rounded-xl bg-white/[0.025] p-3 ring-1 ring-inset ring-white/[0.06]">
            <dt className="text-xs text-muted">
              If {market.symbol} {position.size > 0 ? "falls" : "rises"} to <span className="tnum">${formatPrice(hedge.stress.at, market.tick)}</span>
            </dt>
            <dd className="tnum mt-1.5 flex items-baseline justify-between gap-2 text-sm">
              <span className="text-muted">Perp, from here</span>
              <span className="font-medium text-loss">{formatUsd(hedge.stress.perp, true)}</span>
            </dd>
            <dd className="tnum mt-0.5 flex items-baseline justify-between gap-2 text-sm">
              <span className="text-muted">With hedge</span>
              <span className={clsx("font-medium", hedge.stress.hedged >= 0 ? "text-gain" : "text-ink")}>{formatUsd(hedge.stress.hedged, true)}</span>
            </dd>
          </div>
        </dl>
      ) : null}
      {hedge && full && full.stress.cover < TOO_BIG_COVER && (
        <p className="mt-3 rounded-xl bg-white/[0.025] px-3 py-2.5 text-xs leading-relaxed text-ink-2 ring-1 ring-inset ring-white/[0.06]">
          This position is bigger than this market can hedge. If {market.symbol} {position.size > 0 ? "falls" : "rises"} to $
          {formatPrice(full.stress.at, market.tick)}, it loses {formatUsd(-full.stress.perp)} from here, and the most this market&apos;s hedge pays there is about{" "}
          {formatUsd(full.stress.hedged - full.stress.perp)} ({Math.round(full.stress.cover * 100)}%). {(() => {
            const fits = Math.round(comfortableSize(market, position, spot) / 1000) * 1000;
            return fits > 0 ? `Hedges here suit positions up to about $${fits.toLocaleString("en-US")}; bigger ones need a deeper market.` : "It needs a deeper market.";
          })()}
        </p>
      )}
      {!hedge && (
        <p className="mt-4 text-sm text-ink-2">
          This position ({formatUsd(Math.abs(position.size * position.mark))}) is too small for this market: even its smallest trade moves more money than the
          position does.
        </p>
      )}

      {full && (
        <label className="mt-5 block">
          <span className="flex items-center justify-between text-xs text-muted">
            Hedge strength
            <span className="tnum text-ink-2">{strength === 100 ? "Full" : `${strength}%`}</span>
          </span>
          <input
            type="range"
            min={10}
            max={100}
            step={1}
            value={strength}
            onChange={(e) => setStrength(Number(e.target.value))}
            aria-valuetext={`${strength}% of the full hedge`}
            className="glass-range mt-3"
            style={{ "--fill": `${((strength - 10) / 90) * 100}%` } as CSSProperties}
          />
          <span className="mt-1.5 flex justify-between text-[0.6875rem] text-ghost">
            <span>Lighter, cheaper</span>
            <span>Most cover</span>
          </span>
        </label>
      )}

      <Button block className="mt-4" onClick={place} disabled={!q?.valid || busy}>
        {!publicKey ? "Connect wallet to hedge" : busy ? "Placing…" : q ? `Place hedge · ${formatUsd(q.cost)}` : "Place hedge"}
      </Button>
      <p className="mt-3 text-xs leading-relaxed text-muted">
        {foreign
          ? "This position is in another wallet. The hedge is a separate Spread trade from your wallet, not linked to it. "
          : "Your perp isn't touched: the hedge is a separate Spread trade. "}
        Covers where {market.symbol} closes at {formatClock(market.expiry)}, not a wick before then. Moves are matched in percent, so small gaps between
        Phoenix&apos;s price and Pyth&apos;s don&apos;t matter.
      </p>
    </div>
  );
}

export function HedgeView() {
  const now = useNow(5000);
  const markets = useOpenMarkets(now);
  const symbols = useMemo(() => [...new Set(markets.map((m) => m.symbol))], [markets]);
  const [source, setSource] = useState<"phoenix" | "try">("phoenix");
  const [picked, setPicked] = useState<{ p: PhoenixPosition; mine: boolean } | null>(null);
  const [sample, setSample] = useState({ symbol: "SOL", long: true, notional: 2000, leverage: 5 });

  // Keep the sample on an asset that has a market.
  const sampleSymbol = symbols.includes(sample.symbol) ? sample.symbol : (symbols[0] ?? sample.symbol);
  const sampleMarket = markets.find((m) => m.symbol === sampleSymbol);
  const sampleOracle = useOraclePrice(sampleMarket?.feedId ?? "");
  const sampleSpot = sampleOracle?.price ?? sampleMarket?.crowd.mu ?? null;

  // A sample position is opened "now", so it re-anchors to the live price.
  const position: PerpPosition | null =
    source === "phoenix"
      ? picked && { symbol: picked.p.symbol, size: picked.p.size, entry: picked.p.entry, mark: picked.p.mark ?? picked.p.entry, pnl: picked.p.pnl, liquidation: picked.p.liquidation }
      : sampleSpot !== null && sample.notional > 0
        ? samplePosition(sampleSymbol, sampleSpot, sample.notional, sample.leverage, sample.long)
        : null;

  return (
    // Desktop: the page is exactly one screen and each panel scrolls on its own.
    <div className="mx-auto w-full max-w-[77.5rem] px-5 pt-6 pb-16 sm:px-8 lg:flex lg:h-[calc(100svh-3.5rem-1px)] lg:flex-col lg:pb-6">
      <h1 className="text-[clamp(1.625rem,3vw,2.25rem)] leading-[1.1] font-semibold tracking-[-0.035em]">Hedge a perp</h1>
      <p className="mt-1 text-sm text-muted">Load a Phoenix position, or try one, and get the curve that pays where it loses.</p>

      <div className="mt-6 grid gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[22rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:items-start">
        <section className="card scroll-pane p-4 lg:max-h-full" aria-label="Position to hedge">
          <SegmentedTabs
            label="Position source"
            value={source}
            onChange={setSource}
            options={[
              { value: "phoenix", label: "From Phoenix" },
              { value: "try", label: "Try one" },
            ]}
          />
          <div className="mt-4">
            {source === "phoenix" ? (
              <PhoenixSource markets={markets} selected={picked ? `${picked.p.subaccount}:${picked.p.symbol}` : null} onSelect={(p, mine) => setPicked({ p, mine })} onTry={() => setSource("try")} />
            ) : (
              <TrySource symbols={symbols} value={{ ...sample, symbol: sampleSymbol }} onChange={setSample} />
            )}
          </div>
        </section>

        <section className="card scroll-pane p-4 sm:p-5 lg:max-h-full" aria-label="Hedge">
          {position ? (
            <HedgePanel key={`${source}:${position.symbol}`} position={position} markets={markets} foreign={source === "phoenix" && picked !== null && !picked.mine} />
          ) : (
            <div className="grid min-h-[20rem] place-items-center text-center">
              <p className="max-w-[32ch] text-sm text-ink-2">
                {source === "phoenix" ? "Load a wallet and pick a position to see its hedge." : "Pick an asset and a size to see its hedge."}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
