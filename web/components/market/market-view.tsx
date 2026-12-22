"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { clsx } from "clsx";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import NumberFlow from "@number-flow/react";
import { useEffect, useMemo, useState } from "react";
import { BigUsd } from "@/components/ui/big-usd";
import { Button } from "@/components/ui/button";
import { Countdown } from "@/components/ui/countdown";
import { Tag } from "@/components/ui/tag";
import { useConnectDialog } from "@/components/wallet/wallet-ui";
import { shortAddr } from "@/lib/chain/codec";
import { useMarket, useOraclePrice, usePositions } from "@/lib/chain/hooks";
import { isStuck } from "@/lib/chain/keeper";
import { useClaimed } from "@/lib/claimed";
import { buildClaims, buildTrade } from "@/lib/chain/tx";
import { useSendTx } from "@/lib/chain/use-send";
import { minSigma, normalPdf, payout, type Gaussian } from "@/lib/dm";
import { linear, linePath } from "@/lib/geometry";
import {
  formatClock,
  formatPrice,
  formatUsd,
  priceDecimals,
} from "@/lib/format";
import { orderMoves, type Market, type Position } from "@/lib/markets";
import { MOVE_ICONS } from "@/lib/move-icons";
import {
  agreeTarget,
  describeMove,
  disagreeTarget,
  MOVES,
  moveTarget,
  quote,
  type MoveKind,
} from "@/lib/moves";
import { RangeProvider } from "@/lib/range-store";
import { usePending } from "@/lib/pending";
import { implied } from "@/lib/forecast";
import { readout } from "@/lib/readout";
import { useAnimatedGaussian } from "@/lib/use-animated-gaussian";
import { useNow } from "@/lib/use-now";
import { AssetIcon } from "@/components/ui/asset-icon";
import { MarketSkeleton } from "./market-skeleton";
import { RangeChart } from "./range-chart";
import { TradeTicket } from "./trade-ticket";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { ShareMarket } from "./share-market";

function MoveIcon({ kind, className }: { kind: MoveKind; className?: string }) {
  const Icon = MOVE_ICONS[kind];
  return <Icon className={className} aria-hidden />;
}

/** Starting range for the picker: around the live price, one crowd-sigma wide. */
function initialRange(m: Market, spot: number | null): [number, number] {
  const w = Math.max(2 * minSigma(m.k, m.b), m.crowd.sigma);
  const c = spot ?? m.crowd.mu;
  const snap = (v: number) => Math.round(v / m.tick) * m.tick;
  return [snap(c - w / 2), snap(c + w / 2)];
}

function useTrade(market: Market) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const openConnect = useConnectDialog((s) => s.setOpen);
  const send = useSendTx();
  const [busy, setBusy] = useState<string | null>(null);
  const addPending = usePending((s) => s.add);
  const removePending = usePending((s) => s.remove);
  const trade = async (key: string, target: Gaussian, label: string) => {
    if (!publicKey) return openConnect(true);
    const q = quote(market, target);
    setBusy(key);
    const pk = `${market.id}:${key}:${Date.now()}`;
    addPending({ key: pk, market: market.id, label, target, cost: q.cost });
    await send(
      (owner) => buildTrade(connection, owner, market, target, q.cost),
      {
        sending: `${label}…`,
        done: `Trade placed. Max loss ${formatUsd(q.cost)}, pays up to ${formatUsd(q.cost + q.best)}.`,
      },
    );
    removePending(pk);
    setBusy(null);
  };
  return { trade, busy };
}

/**
 * A trade's shape against the crowd's, in the chart's own language: the crowd dashed,
 * your curve in the brand gradient, green where you'd profit (your curve above theirs).
 */
export function MiniCurve({
  crowd,
  you,
  id,
}: {
  crowd: Gaussian;
  you: Gaussian;
  id: string;
}) {
  const W = 200;
  const H = 52;
  const dom: [number, number] = [
    crowd.mu - 2.8 * crowd.sigma,
    crowd.mu + 2.8 * crowd.sigma,
  ];
  const top =
    Math.max(normalPdf(crowd.mu, crowd), normalPdf(you.mu, you)) * 1.08;
  const x = linear(dom, [0, W]);
  const y = linear([0, top], [H - 2, 2]);
  const c = (v: number) => normalPdf(v, crowd);
  const u = (v: number) => normalPdf(v, you);
  const N = 72;
  const xs = Array.from(
    { length: N + 1 },
    (_, i) => dom[0] + ((dom[1] - dom[0]) * i) / N,
  );
  const r = (n: number) => Math.round(n * 10) / 10;
  const band =
    xs
      .map((v, i) => `${i ? "L" : "M"}${r(x(v))},${r(y(Math.max(c(v), u(v))))}`)
      .join("") +
    [...xs]
      .reverse()
      .map((v) => `L${r(x(v))},${r(y(c(v)))}`)
      .join("") +
    "Z";
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="h-11 w-full overflow-visible"
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--color-brand-light)" />
          <stop offset="1" stopColor="var(--color-brand-deep)" />
        </linearGradient>
      </defs>
      <path d={band} className="fill-gain/30" />
      <path
        d={linePath(c, x, y, dom, N)}
        className="fill-none stroke-crowd/70"
        strokeWidth={1.25}
        strokeDasharray="3 3"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={linePath(u, x, y, dom, N)}
        fill="none"
        stroke={`url(#${id})`}
        strokeWidth={2}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function OneTap({
  market,
  tradable,
  onPreview,
}: {
  market: Market;
  tradable: boolean;
  onPreview: (g: Gaussian | null) => void;
}) {
  const { trade, busy } = useTrade(market);
  return (
    <div className="grid grid-cols-2 gap-2">
      {MOVES.map(({ kind, label, hint }) => {
        const q = quote(market, moveTarget(market, kind));
        return (
          <button
            key={kind}
            onClick={() =>
              trade(kind, q.target, `Placing ${label} on ${market.symbol}`)
            }
            onPointerEnter={(e) =>
              e.pointerType === "mouse" && onPreview(q.target)
            }
            onPointerLeave={() => onPreview(null)}
            onFocus={() => onPreview(q.target)}
            onBlur={() => onPreview(null)}
            disabled={!tradable || !q.valid || busy !== null}
            title={`${market.symbol} ${hint}`}
            aria-label={`${label}: ${market.symbol} ${hint}. Costs ${formatUsd(q.cost)}, pays up to ${formatUsd(q.cost + q.best)}`}
            className="pressable group flex min-w-0 flex-col rounded-2xl bg-white/[0.025] p-3 text-left ring-1 ring-inset ring-white/[0.06] transition-[background-color,box-shadow] duration-200 disabled:cursor-not-allowed disabled:opacity-45 [@media(hover:hover)]:enabled:hover:bg-white/[0.05] [@media(hover:hover)]:enabled:hover:ring-white/[0.14]"
          >
            <span className="opacity-80 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
              <MiniCurve
                crowd={market.crowd}
                you={q.target}
                id={`mini-${kind}`}
              />
            </span>
            <span className="mt-2.5 text-sm font-medium">{label}</span>
            <span className="tnum mt-0.5 flex items-center gap-1 text-xs whitespace-nowrap">
              <span className="text-ink-2">{formatUsd(q.cost)}</span>
              <ArrowRight className="h-3 w-3 shrink-0 text-ghost" aria-hidden />
              <span className="text-gain">{formatUsd(q.cost + q.best)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Tape({
  market,
  moves,
  tradable,
}: {
  market: Market;
  moves: Position[];
  tradable: boolean;
}) {
  const { publicKey } = useWallet();
  const me = publicKey?.toBase58();
  const { trade, busy } = useTrade(market);
  const pending = usePending((s) => s.items).filter(
    (i) => i.market === market.id,
  );
  if (moves.length === 0 && pending.length === 0) {
    return (
      <p className="card px-5 py-6 text-[0.9375rem] text-ink-2">
        No trades yet. The opening curve is the market&apos;s price until
        someone trades.
      </p>
    );
  }
  return (
    <ol className="flex flex-col divide-y divide-line overflow-hidden card">
      {pending.map((t) => (
        <li
          key={t.key}
          className="flex items-center gap-4 bg-you-soft/40 px-5 py-3.5 text-[0.875rem]"
        >
          <span className="w-6 text-you" aria-hidden>
            ●
          </span>
          <span className="flex-1">
            <span className="font-medium">
              {t.label.replace(/^Placing /, "")}
            </span>
            <Tag
              tone="you"
              tail="none"
              className="ml-2 h-5 px-2 text-[0.6875rem]"
            >
              You
            </Tag>
            <span className="tnum block text-[0.8125rem] text-muted">
              Confirming on Solana… posting {formatUsd(t.cost)}
            </span>
          </span>
        </li>
      ))}
      {[...moves].reverse().map((p, i) => {
        const kind = describeMove(p);
        const n = moves.length - i;
        const mine = p.owner === me;
        const agree = quote(market, agreeTarget(p));
        const disagree = quote(market, disagreeTarget(market, p));
        return (
          <li
            key={p.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 text-[0.875rem]"
          >
            <span className="tnum w-6 text-muted">#{n}</span>
            <span className="min-w-0 flex-1">
              <span className="font-medium">
                <MoveIcon
                  kind={kind}
                  className="mr-1.5 inline h-3.5 w-3.5 align-[-0.15em] text-muted"
                />
                {MOVES.find((m) => m.kind === kind)!.label}
              </span>
              <span className="text-muted"> by </span>
              <span className="font-mono text-[0.8125rem]">
                {shortAddr(p.owner)}
              </span>
              {mine && (
                <Tag
                  tone="you"
                  tail="none"
                  className="ml-2 h-5 px-2 text-[0.6875rem]"
                >
                  You
                </Tag>
              )}
              <span className="tnum block text-[0.8125rem] text-muted">
                to ${formatPrice(p.to.mu, market.tick)} ±{" "}
                {formatPrice(p.to.sigma, market.tick)} · posted{" "}
                {formatUsd(p.collateral)}
              </span>
            </span>
            {tradable && !mine && (
              <span className="flex gap-2">
                <Button
                  size="sm"
                  intent="secondary"
                  disabled={!agree.valid || busy !== null}
                  onClick={() =>
                    trade(
                      `a${p.id}`,
                      agree.target,
                      `Agreeing with ${shortAddr(p.owner)}`,
                    )
                  }
                >
                  Agree{" "}
                  <span className="tnum text-muted">
                    {formatUsd(agree.cost)}
                  </span>
                </Button>
                <Button
                  size="sm"
                  intent="secondary"
                  disabled={!disagree.valid || busy !== null}
                  onClick={() =>
                    trade(
                      `d${p.id}`,
                      disagree.target,
                      `Disagreeing with ${shortAddr(p.owner)}`,
                    )
                  }
                >
                  Disagree{" "}
                  <span className="tnum text-muted">
                    {formatUsd(disagree.cost)}
                  </span>
                </Button>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** After settlement: what each of your positions pays, and one button to claim them all. */
function Results({ market, mine }: { market: Market; mine: Position[] }) {
  const { connection } = useConnection();
  const send = useSendTx();
  const [busy, setBusy] = useState(false);
  const markClaimed = useClaimed((s) => s.add);
  const x = market.outcome!;
  const rows = mine.map((p) => ({
    p,
    paid: Math.max(0, p.collateral + payout(x, p.from, p.to, market.k)),
  }));
  const total = rows.reduce((s, r) => s + r.paid, 0);
  const posted = rows.reduce((s, r) => s + r.p.collateral, 0);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setShown(total), 400);
    return () => clearTimeout(t);
  }, [total]);
  return (
    <div className="card p-5 sm:p-6">
      <p className="text-sm font-medium text-muted">Result</p>
      <p className="mt-2 text-xl font-medium tracking-[-0.03em]">
        {market.symbol} closed at{" "}
        <span className="tnum">${formatPrice(x, market.tick)}</span>
      </p>
      {rows.length === 0 ? (
        <p className="mt-3 text-[0.9375rem] text-ink-2">
          You had no unclaimed positions in this market.
        </p>
      ) : (
        <>
          <div className="mt-4">
            <div className="text-[0.8125rem] text-muted">You get back</div>
            <NumberFlow
              value={shown}
              format={{ style: "currency", currency: "USD" }}
              className={clsx(
                "tnum text-6xl font-medium tracking-[-0.04em]",
                total >= posted && "text-gain",
              )}
            />
            <div className="tnum mt-1 text-[0.8125rem] text-muted">
              from {formatUsd(posted)} posted ·{" "}
              {formatUsd(total - posted, true)}
            </div>
          </div>
          <Button
            size="lg"
            block
            className="mt-5"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const sig = await send(
                (owner) => buildClaims(connection, owner, mine),
                { sending: "Claiming…", done: `Claimed ${formatUsd(total)}.` },
              );
              if (sig) markClaimed(mine.map((p) => p.id));
              setBusy(false);
            }}
          >
            Claim {formatUsd(total)}
          </Button>
        </>
      )}
    </div>
  );
}

function Loaded({ market }: { market: Market }) {
  const now = useNow();
  const oracle = useOraclePrice(market.feedId);
  const crowd = useAnimatedGaussian(market.crowd);
  const { data: positions } = usePositions(market.id);
  const { publicKey } = useWallet();
  const [panel, setPanel] = useState<"tap" | "range">("tap");
  const [preview, setPreview] = useState<Gaussian | null>(null);
  const r = readout(crowd, market.tick);
  const [range] = useState(() => initialRange(market, null));

  const settled = market.status === "settled";
  const expired = now !== null && now >= market.expiry;
  const tradable = !settled && !expired;
  const moves = useMemo(
    () => (positions ? orderMoves(market, positions) : []),
    [market, positions],
  );
  const mine = useMemo(
    () => moves.filter((p) => p.owner === publicKey?.toBase58()),
    [moves, publicKey],
  );

  return (
    <RangeProvider lo={range[0]} hi={range[1]}>
      {/* Desktop: one screen tall; the trades list and the trade panel scroll on their own. */}
      <div className="mx-auto w-full max-w-[77.5rem] px-5 pt-4 pb-16 sm:px-8 lg:flex lg:h-[calc(100svh-3.5rem-1px)] lg:flex-col lg:pb-5">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[0.8125rem] text-muted">
              <Link
                href="/markets"
                className="inline-flex items-center gap-1 transition-colors duration-150 [@media(hover:hover)]:hover:text-ink"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                Markets
              </Link>
              <span className="text-ghost" aria-hidden>
                /
              </span>
              <AssetIcon
                symbol={market.symbol}
                size={20}
                className="rounded-md"
              />
              {market.pair} · {market.round}
            </p>
            <h1 className="mt-1.5 text-[clamp(1.625rem,3vw,2.25rem)] leading-[1.1] font-semibold tracking-[-0.035em]">
              Where will {market.symbol} be at {formatClock(market.expiry)}?
            </h1>
          </div>
          <div className="flex items-end gap-4">
            <div>
              <div className="text-xs text-muted">
                Pyth price
                {oracle && now !== null && (
                  <span className="tnum">
                    {" "}
                    · {Math.max(0, now - oracle.publishTime)}s ago
                  </span>
                )}
              </div>
              {oracle ? (
                <BigUsd
                  value={oracle.price}
                  size="md"
                  decimals={priceDecimals(market.tick)}
                />
              ) : (
                <div className="h-[1.875rem] w-32 rounded-lg bg-sunken" />
              )}
            </div>
            <div className="flex items-center gap-2 pb-0.5">
              <ShareMarket market={market} />
              <Tag tone={settled ? "ink" : "brand"} tail="none">
                {settled ? (
                  <span className="tnum">
                    Closed at ${formatPrice(market.outcome!, market.tick)}
                  </span>
                ) : expired ? (
                  isStuck(market, now) ? "Closed, never settled" : "Settling with Pyth…"
                ) : (
                  <>
                    <span className="mr-1 opacity-60">Closes in</span>
                    <Countdown to={market.expiry} />
                  </>
                )}
              </Tag>
            </div>
          </div>
        </header>

        <div className="mt-5 grid gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_23rem] lg:grid-rows-[minmax(0,1fr)]">
          {/* Desktop: the chart and the trades scroll together in the left column, so the trades
              are always reachable. Phones: `contents` lets the trade panel sit between them. */}
          <div className="scroll-pane contents lg:col-start-1 lg:row-start-1 lg:block lg:h-full lg:min-h-0">
            <div className="order-1 min-w-0">
              <RangeChart
                market={market}
                crowd={crowd}
                spot={oracle?.price ?? null}
                mode={settled || panel === "tap" ? "quick" : "range"}
                preview={tradable ? preview : null}
              />
              <p className="tnum mt-2.5 text-[0.8125rem] text-ink-2">
                The crowd says{" "}
                <span className="font-medium text-ink">
                  most likely {r.mostLikely}
                </span>
                , with a 2 in 3 chance it closes between {r.band}
                {(() => {
                  const f = implied({ ...market, crowd });
                  return (
                    <>
                      {" "}
                      (±{(f.move * 100).toFixed(2)}%
                      {f.annual !== null && (
                        <>, {Math.round(f.annual * 100)}% vol annualised</>
                      )}
                      )
                    </>
                  );
                })()}
                .
                <span className="text-muted">
                  {" "}
                  {market.trades} {market.trades === 1 ? "trade" : "trades"} ·
                  pool {formatUsd(market.b)}
                  {!settled && panel === "tap" && (
                    <span className="hidden [@media(hover:hover)]:inline">
                      {" "}
                      · hover a quick trade to preview it
                    </span>
                  )}
                  {!settled &&
                    panel === "range" &&
                    " · drag the handles or the band"}
                </span>
              </p>
              {!settled && (
                <Link
                  href="/hedge"
                  className="mt-2 inline-flex items-center gap-1 text-[0.8125rem] font-medium text-ink-2 transition-colors duration-150 [@media(hover:hover)]:hover:text-ink"
                >
                  Have a perp on {market.symbol}? Hedge it with this market
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              )}
            </div>

            <div className="order-3 min-w-0 lg:mt-6">
              <h2 className="mb-2 text-base font-medium tracking-[-0.02em]">
                Trades
              </h2>
              <Tape
                market={{ ...market, crowd: market.crowd }}
                moves={moves}
                tradable={tradable}
              />
            </div>
          </div>

          <aside className="scroll-pane order-2 flex flex-col gap-3 lg:order-none lg:col-start-2 lg:row-start-1 lg:max-h-full lg:self-start">
            {settled ? (
              <Results market={market} mine={mine} />
            ) : (
              <div className="card p-4">
                <SegmentedTabs
                  label="Order type"
                  value={panel}
                  onChange={setPanel}
                  itemClassName="px-3"
                  options={[
                    { value: "tap", label: "Quick trade" },
                    { value: "range", label: "Custom range" },
                  ]}
                />
                <div className="mt-4">
                  {panel === "tap" ? (
                    <OneTap
                      market={market}
                      tradable={tradable}
                      onPreview={setPreview}
                    />
                  ) : (
                    <TradeTicket
                      market={market}
                      crowd={market.crowd}
                      spot={oracle?.price ?? null}
                      tradable={tradable}
                    />
                  )}
                </div>
                {!tradable && (
                  <p className={clsx("mt-4 text-[0.8125rem] text-muted")}>
                    This market has closed. It settles on the first Pyth price
                    after close.
                  </p>
                )}
              </div>
            )}
            {!settled && mine.length > 0 && (
              <div className="card p-5 text-[0.875rem]">
                <p className="text-sm font-medium text-muted">Your positions</p>
                <ul className="mt-3 flex flex-col gap-2">
                  {mine.map((p) => (
                    <li key={p.id} className="tnum flex justify-between">
                      <span>
                        ${formatPrice(p.to.mu, market.tick)} ±{" "}
                        {formatPrice(p.to.sigma, market.tick)}
                      </span>
                      <span className="text-muted">
                        posted {formatUsd(p.collateral)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      </div>
    </RangeProvider>
  );
}

export function MarketView({ address }: { address: string }) {
  const { data: market, error } = useMarket(address);
  if (error && !market) {
    return (
      <div className="mx-auto w-full max-w-[77.5rem] px-5 pt-16 text-center sm:px-8">
        <p className="text-lg font-medium">
          This market couldn&apos;t be loaded.
        </p>
        <p className="mt-2 text-sm text-muted">{error}</p>
        <Link
          href="/markets"
          className="mt-6 inline-block text-sm font-medium underline"
        >
          Back to markets
        </Link>
      </div>
    );
  }
  if (!market) return <MarketSkeleton />;
  return <Loaded market={market} />;
}
