"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { clsx } from "clsx";
import { ArrowRight, Clock } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Countdown } from "@/components/ui/countdown";
import { useConnectDialog } from "@/components/wallet/wallet-ui";
import { useOraclePrice } from "@/lib/chain/hooks";
import { buildTrade } from "@/lib/chain/tx";
import { useSendTx } from "@/lib/chain/use-send";
import { curve, type Gaussian } from "@/lib/dm";
import { formatClock, formatPrice, formatUsd } from "@/lib/format";
import { areaPath, linear, linePath } from "@/lib/geometry";
import { chartWindow, type Market } from "@/lib/markets";
import { MOVE_ICONS } from "@/lib/move-icons";
import { MOVES, moveTarget, quote, type MoveKind } from "@/lib/moves";
import { readout } from "@/lib/readout";
import { useAnimatedGaussian } from "@/lib/use-animated-gaussian";
import { useNow } from "@/lib/use-now";

const W = 300;
const H = 110;

/**
 * The crowd's curve in the landing's halftone language: dots fill the area under the curve,
 * brightest at its peak, over a faint dot grid. Your previewed curve draws over it in cyan;
 * the live Pyth price (or the settlement) is a vertical marker.
 */
function DotCurve({ market, crowd, spot, ghost }: { market: Market; crowd: Gaussian; spot: number | null; ghost: Gaussian | null }) {
  const id = `dc-${market.id.slice(0, 10)}`;
  const dom = chartWindow(market);
  const x = linear(dom, [0, W]);
  const top = curve(market.initial.mu, market.initial, market.k) * 2.3; // room for the narrowest allowed curve
  const y = linear([0, top], [H - 2, 6]);
  const f = (v: number) => curve(v, crowd, market.k);
  const mark = market.outcome ?? spot;
  const sx = mark === null ? null : Math.min(W - 2, Math.max(2, x(mark)));
  const peakX = x(crowd.mu);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" aria-hidden>
      <defs>
        <pattern id={`${id}-dots`} width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.7" fill="white" />
        </pattern>
        <pattern id={`${id}-grid`} width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="0.7" fill="white" />
        </pattern>
        <mask id={`${id}-mask`}>
          <rect width={W} height={H} fill={`url(#${id}-dots)`} />
        </mask>
        <clipPath id={`${id}-clip`}>
          <path d={areaPath(f, x, y, dom, H, 120)} />
        </clipPath>
        <radialGradient id={`${id}-glow`} cx={peakX} cy={H} r={H * 1.25} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7ad8ff" />
          <stop offset="0.45" stopColor="#3a5ffc" />
          <stop offset="1" stopColor="#1d2f6b" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}-grid)`} opacity="0.08" />
      <rect width={W} height={H} fill={`url(#${id}-glow)`} mask={`url(#${id}-mask)`} clipPath={`url(#${id}-clip)`} />
      <path d={linePath(f, x, y, dom, 120)} className="fill-none stroke-white/25" strokeWidth={1} />
      {ghost && <path d={linePath((v) => curve(v, ghost, market.k), x, y, dom, 120)} className="fill-none stroke-brand-light" strokeWidth={2} strokeLinecap="round" />}
      {sx !== null && (
        <line
          x1={sx}
          x2={sx}
          y1={4}
          y2={H}
          className={market.outcome !== null ? "stroke-brand-light" : "stroke-white/55"}
          strokeWidth={market.outcome !== null ? 1.5 : 1}
          strokeDasharray={market.outcome !== null ? undefined : "2 3"}
        />
      )}
    </svg>
  );
}

/** One live market in the feed: the crowd's curve in dots, and four one-tap trades. */
export function RoundCard({ market }: { market: Market }) {
  const now = useNow();
  const oracle = useOraclePrice(market.feedId);
  const crowd = useAnimatedGaussian(market.crowd);
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const openConnect = useConnectDialog((s) => s.setOpen);
  const send = useSendTx();
  const [pending, setPending] = useState<MoveKind | null>(null);
  const [preview, setPreview] = useState<MoveKind | null>(null);
  const r = readout(crowd, market.tick);

  const closed = market.status === "settled";
  const expired = now !== null && now >= market.expiry;
  const tradable = !closed && !expired;
  const quotes = useMemo(() => MOVES.map((mv) => ({ ...mv, q: quote(market, moveTarget(market, mv.kind)) })), [market]);

  const placeTrade = async (kind: MoveKind) => {
    if (!publicKey) return openConnect(true);
    const mv = quotes.find((x) => x.kind === kind)!;
    setPending(kind);
    await send((owner) => buildTrade(connection, owner, market, mv.q.target, mv.q.cost), {
      sending: `Placing ${mv.label} on ${market.symbol}…`,
      done: `Traded ${market.symbol} ${mv.label.toLowerCase()}. Max loss ${formatUsd(mv.q.cost)}, pays up to ${formatUsd(mv.q.cost + mv.q.best)}.`,
    });
    setPending(null);
  };

  return (
    <article className="card flex flex-col overflow-hidden transition-[border-color] duration-200 [@media(hover:hover)]:hover:border-ghost">
      <Link href={`/m/${market.id}`} className="group block px-5 pt-5 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-brand">
        <div className="flex items-center justify-between text-xs font-medium">
          <span className="flex items-center gap-2">
            <span className="text-[1rem] font-semibold tracking-[-0.02em] text-ink">{market.symbol}</span>
            <span className="rounded-md bg-sunken px-1.5 py-0.5 text-muted">{market.round}</span>
          </span>
          <span
            className={clsx(
              "tnum inline-flex items-center gap-1 rounded-md px-1.5 py-0.5",
              tradable ? "bg-brand-sky text-brand-light" : "bg-sunken text-muted",
            )}
          >
            {tradable && <Clock className="h-3 w-3" aria-hidden />}
            {closed ? "Closed" : expired ? "Settling…" : <Countdown to={market.expiry} />}
          </span>
        </div>
        <h3 className="mt-3 text-[1.1875rem] leading-snug font-medium tracking-[-0.025em] text-ink">
          Where will {market.symbol} be at {formatClock(market.expiry)}?
        </h3>
        <div className="mt-4 -mx-1">
          <DotCurve market={market} crowd={crowd} spot={oracle?.price ?? null} ghost={preview && tradable ? quotes.find((x) => x.kind === preview)!.q.target : null} />
        </div>
        <dl className="tnum mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3 text-[0.8125rem]">
          <div>
            <dt className="text-xs text-muted">Most likely</dt>
            <dd className="mt-0.5 font-medium text-ink">{r.mostLikely}</dd>
          </div>
          <div className="text-right">
            <dt className="text-xs text-muted">{closed ? "Closed at" : "Pyth now"}</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {closed ? `$${formatPrice(market.outcome!, market.tick)}` : oracle ? `$${formatPrice(oracle.price, market.tick)}` : "…"}
            </dd>
          </div>
        </dl>
      </Link>

      <div className="grid grid-cols-2 gap-2 p-3 pt-4">
        {quotes.map(({ kind, label, hint, q }) => {
          const Icon = MOVE_ICONS[kind];
          const disabled = !tradable || !q.valid || pending !== null;
          return (
            <button
              key={kind}
              onClick={() => placeTrade(kind)}
              onPointerEnter={(e) => e.pointerType === "mouse" && setPreview(kind)}
              onPointerLeave={() => setPreview(null)}
              onFocus={() => setPreview(kind)}
              onBlur={() => setPreview(null)}
              disabled={disabled}
              title={`${label}: ${market.symbol} ${hint}`}
              className={clsx(
                "pressable flex min-w-0 flex-col gap-1 rounded-xl bg-raised px-3 py-2.5 text-left ring-1 ring-inset ring-line transition-shadow disabled:cursor-not-allowed disabled:opacity-45",
                "[@media(hover:hover)]:enabled:hover:ring-selected",
                pending === kind && "opacity-60",
              )}
            >
              <span className="flex min-w-0 items-center justify-between gap-2 text-[0.875rem] font-medium">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Icon className="h-4 w-4 shrink-0 text-brand-light" aria-hidden />
                  <span className="truncate">{label}</span>
                </span>
                <span className="tnum shrink-0 text-ink-2">{formatUsd(q.cost)}</span>
              </span>
              <span className="tnum truncate text-[0.75rem] whitespace-nowrap text-gain">pays up to {formatUsd(q.cost + q.best)}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-xs text-muted">
        <span className="tnum min-w-0 truncate">
          {market.trades} {market.trades === 1 ? "trade" : "trades"} · pool {formatUsd(market.b)}
        </span>
        <Link href={`/m/${market.id}`} className="inline-flex shrink-0 items-center gap-1 font-medium whitespace-nowrap text-ink [@media(hover:hover)]:hover:text-brand-light">
          {closed ? "See result" : "View market"}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </article>
  );
}

export function RoundCardSkeleton() {
  return (
    <div className="card flex flex-col overflow-hidden" aria-hidden>
      <div className="h-[16.375rem] animate-pulse bg-raised motion-reduce:animate-none" />
      <div className="grid grid-cols-2 gap-2 p-3 pt-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[3.5rem] rounded-xl bg-raised" />
        ))}
      </div>
      <div className="h-[2.5625rem] border-t border-line" />
    </div>
  );
}
