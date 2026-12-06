"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { clsx } from "clsx";
import { ArrowRight, Check, Droplets, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, ButtonLink } from "@/components/ui/button";
import { requestFaucet, useConnectDialog } from "@/components/wallet/wallet-ui";
import { useMarkets, useUsdcBalance } from "@/lib/chain/hooks";
import { buildTrade } from "@/lib/chain/tx";
import { useSendTx } from "@/lib/chain/use-send";
import { curve } from "@/lib/dm";
import { formatClock, formatCountdown, formatUsd } from "@/lib/format";
import { areaPath, linear, linePath } from "@/lib/geometry";
import { chartWindow, type Market } from "@/lib/markets";
import { MOVES, moveTarget, quote, type MoveKind } from "@/lib/moves";
import { useNow } from "@/lib/use-now";
import { FlowUsd } from "@/components/ui/flow";

const STEPS = 4;

/** The moodboard's progress marker: a white pill for the current step, dim dots for the rest. */
function Progress({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-1" aria-label={`Step ${Math.min(step + 1, STEPS)} of ${STEPS}`}>
      {Array.from({ length: STEPS }, (_, i) => (
        <span
          key={i}
          className={clsx(
            "h-1 rounded-full transition-[width,background-color] duration-300 ease-[var(--ease-out)]",
            i === step ? "w-5 bg-ink" : i < step ? "w-1 bg-ink-2" : "w-1 bg-ghost",
          )}
        />
      ))}
    </div>
  );
}

function StepCard({ step, title, lead, children }: { step: number; title: string; lead: string; children: React.ReactNode }) {
  return (
    <section key={step} className="card step-in w-full p-6">
      <Progress step={step} />
      <h1 className="mt-5 text-[1.5rem] leading-tight font-semibold tracking-[-0.03em]">{title}</h1>
      <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted">{lead}</p>
      <div className="mt-6">{children}</div>
    </section>
  );
}

// Secondary step action: a ghost pill, same shape as the primary so the pair reads as one set,
// quiet until hovered (it is the "not now" path, not a disabled button).
const skip =
  "pressable mt-2 flex h-12 w-full items-center justify-center rounded-full text-[0.9375rem] font-medium text-ink-2 transition-colors duration-150 [@media(hover:hover)]:hover:bg-white/[0.05] [@media(hover:hover)]:hover:text-ink";

/** One market as a row, like the moodboard's "Select a top trader". */
function MarketRow({ market, selected, onSelect, now }: { market: Market; selected: boolean; onSelect: () => void; now: number | null }) {
  const q = quote(market, moveTarget(market, "higher"));
  const multiple = q.valid && q.cost > 0 ? (q.cost + q.best) / q.cost : null;
  return (
    <button
      onClick={onSelect}
      aria-pressed={selected}
      className={clsx(
        "pressable flex w-full items-center justify-between rounded-xl bg-raised px-4 py-3 text-left ring-1 ring-inset transition-shadow",
        selected ? "ring-selected" : "ring-line [@media(hover:hover)]:hover:ring-ghost",
      )}
    >
      <span>
        <span className="block text-[0.9375rem] font-medium">
          {market.symbol} at {formatClock(market.expiry)}
        </span>
        <span className="tnum block text-xs text-muted">
          {market.round} · closes in {now === null ? "…" : formatCountdown(Math.max(0, market.expiry - now))} · {market.trades} trades
        </span>
      </span>
      {multiple !== null && (
        <span className="text-right">
          <span className="tnum flex items-center justify-end gap-1 text-[0.9375rem] font-medium text-gain">
            <TrendingUp className="h-4 w-4" aria-hidden />
            {multiple.toFixed(1)}×
          </span>
          <span className="block text-xs text-muted">pays up to</span>
        </span>
      )}
    </button>
  );
}

/** Your curve over the crowd's, small: the moodboard's "projected earnings" chart. */
function MiniCurves({ market, target }: { market: Market; target: ReturnType<typeof moveTarget> }) {
  const W = 320;
  const H = 96;
  const dom = chartWindow(market);
  const x = linear(dom, [0, W]);
  const top = Math.max(curve(market.crowd.mu, market.crowd, market.k), curve(target.mu, target, market.k)) * 1.12;
  const y = linear([0, top], [H, 4]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-24 w-full" aria-hidden>
      <defs>
        <linearGradient id="onb-you" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--color-brand-light)" />
          <stop offset="1" stopColor="var(--color-brand-deep)" />
        </linearGradient>
      </defs>
      <path d={areaPath((v) => curve(v, market.crowd, market.k), x, y, dom, H, 90)} className="fill-crowd/10" />
      <path d={linePath((v) => curve(v, market.crowd, market.k), x, y, dom, 90)} className="fill-none stroke-crowd" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      <path d={linePath((v) => curve(v, target, market.k), x, y, dom, 90)} fill="none" stroke="url(#onb-you)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}

export function Onboarding() {
  const { publicKey } = useWallet();
  const { connection } = useConnection();
  const openConnect = useConnectDialog((s) => s.setOpen);
  const { balance, reload } = useUsdcBalance();
  const { data: markets } = useMarkets();
  const now = useNow();
  const send = useSendTx();
  const [chosenStep, setChosenStep] = useState(0);
  // Each step starts at the top of the page.
  const setStep = (n: number) => {
    setChosenStep(n);
    window.scrollTo({ top: 0 });
  };
  const [funding, setFunding] = useState(false);
  const [marketId, setMarketId] = useState<string | null>(null);
  const [kind, setKind] = useState<MoveKind>("higher");
  const [placing, setPlacing] = useState(false);
  const [placedOn, setPlacedOn] = useState<Market | null>(null);

  // Connecting a wallet completes step one on its own.
  const step = chosenStep === 0 && publicKey ? 1 : chosenStep;

  // Live markets with at least a minute left, soonest first.
  const live = useMemo(
    () => (markets ?? []).filter((m) => m.status === "open" && now !== null && m.expiry - now > 60).slice(0, 5),
    [markets, now],
  );
  const market = live.find((m) => m.id === marketId) ?? null;
  const funded = balance !== null && balance >= 5;
  const choices = useMemo(() => (market ? MOVES.map((mv) => ({ ...mv, q: quote(market, moveTarget(market, mv.kind)) })) : []), [market]);
  const chosen = choices.find((c) => c.kind === kind) ?? null;

  const fund = async () => {
    if (!publicKey) return;
    setFunding(true);
    const id = toast.loading("Sending test USDC…");
    try {
      toast.success(await requestFaucet(publicKey.toBase58()), { id });
      reload();
    } catch (e) {
      toast.error((e as Error).message, { id });
    } finally {
      setFunding(false);
    }
  };

  const place = async () => {
    if (!market || !chosen) return;
    if (!publicKey) return openConnect(true); // browsing without a wallet: connect at the moment it's needed
    setPlacing(true);
    const sig = await send((owner) => buildTrade(connection, owner, market, chosen.q.target, chosen.q.cost), {
      sending: `Placing your ${chosen.label} trade on ${market.symbol}…`,
      done: `Trade placed. Max loss ${formatUsd(chosen.q.cost)}, pays up to ${formatUsd(chosen.q.cost + chosen.q.best)}.`,
    });
    setPlacing(false);
    if (sig) {
      setPlacedOn(market);
      setStep(4);
    }
  };

  return (
    <div className="relative flex flex-1 items-start justify-center px-5 pt-14 pb-24 sm:pt-20">
      {/* A faint blue light behind the card, like the moodboard's soft glow. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[26.25rem] bg-[radial-gradient(50%_60%_at_50%_0%,rgb(64_129_249/0.14),transparent)]" aria-hidden />
      <div className="relative w-full max-w-[26.25rem]">
        {step === 0 && (
          <StepCard step={0} title="Start trading on Solana" lead="Connect a wallet to trade. Devnet only: everything here uses test money.">
            <Button block size="lg" onClick={() => openConnect(true)}>
              <Wallet className="h-4 w-4" aria-hidden />
              Connect wallet
            </Button>
            <button className={skip} onClick={() => setStep(2)}>
              Look around first
            </button>
          </StepCard>
        )}

        {step === 1 && (
          <StepCard step={1} title="Get test USDC" lead="Every market is collateralised in USDC. Grab 5,000 test USDC and a little SOL for fees, free.">
            <div className="flex items-center justify-between rounded-xl bg-field px-4 py-3 ring-1 ring-inset ring-line">
              <span className="text-[0.875rem] text-muted">Your balance</span>
              <span className="tnum text-[0.9375rem] font-medium">{balance === null ? "…" : `${balance.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC`}</span>
            </div>
            <div className="mt-3">
              {funded ? (
                <Button block size="lg" onClick={() => setStep(2)}>
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              ) : (
                <Button block size="lg" onClick={fund} disabled={funding || !publicKey}>
                  <Droplets className="h-4 w-4" aria-hidden />
                  {funding ? "Sending…" : "Get 5,000 test USDC"}
                </Button>
              )}
            </div>
            <button className={skip} onClick={() => setStep(2)}>
              Skip
            </button>
          </StepCard>
        )}

        {step === 2 && (
          <StepCard step={2} title="Pick a market" lead="Each market asks where a price will be at a set time. Pyth settles it about a minute after the close.">
            <div className="flex flex-col gap-2">
              {live.length === 0 && <p className="rounded-xl bg-raised px-4 py-6 text-center text-sm text-muted ring-1 ring-inset ring-line">Opening new markets… new ones start every 15 minutes.</p>}
              {live.map((m) => (
                <MarketRow key={m.id} market={m} now={now} selected={m.id === marketId} onSelect={() => setMarketId(m.id)} />
              ))}
            </div>
            <div className="mt-4">
              <Button block size="lg" onClick={() => setStep(3)} disabled={!market}>
                Continue
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
            </div>
            <Link href="/markets" className={skip}>
              Browse all markets
            </Link>
          </StepCard>
        )}

        {step === 3 && market && chosen && (
          <StepCard step={3} title="Your first trade" lead={`Where will ${market.symbol} be at ${formatClock(market.expiry)}? Pick your view.`}>
            <div className="grid grid-cols-2 gap-2">
              {choices.map((c) => (
                <button
                  key={c.kind}
                  onClick={() => setKind(c.kind)}
                  aria-pressed={c.kind === kind}
                  disabled={!c.q.valid}
                  className={clsx(
                    "pressable rounded-xl bg-raised px-3.5 py-2.5 text-left ring-1 ring-inset transition-shadow disabled:opacity-45",
                    c.kind === kind ? "ring-selected" : "ring-line [@media(hover:hover)]:hover:ring-ghost",
                  )}
                >
                  <span className="block text-[0.9375rem] font-medium">{c.label}</span>
                  <span className="block text-xs text-muted">
                    {market.symbol} {c.hint}
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-4 rounded-xl bg-raised p-4 ring-1 ring-inset ring-line">
              <p className="text-xs text-muted">Pays up to</p>
              <FlowUsd value={chosen.q.cost + chosen.q.best} className="tnum mt-0.5 block text-[1.75rem] leading-none font-semibold tracking-[-0.03em]" />
              <span className="tnum mt-2 inline-block rounded-md bg-gain-soft px-1.5 py-0.5 text-xs font-medium text-gain">
                +{Math.round((chosen.q.best / Math.max(chosen.q.cost, 1e-9)) * 100)}%
              </span>
              <MiniCurves market={market} target={chosen.q.target} />
              <div className="flex items-center justify-between border-t border-line pt-3 text-[0.8125rem]">
                <span className="text-muted">Max loss</span>
                <span className="tnum font-medium">{formatUsd(chosen.q.cost)}</span>
              </div>
            </div>

            <div className="mt-4">
              <Button block size="lg" onClick={place} disabled={placing || !chosen.q.valid}>
                {placing ? "Placing…" : publicKey ? `Place trade · ${formatUsd(chosen.q.cost)}` : "Connect wallet to trade"}
              </Button>
            </div>
            <button className={skip} onClick={() => setStep(2)}>
              Back to markets
            </button>
          </StepCard>
        )}

        {step === 4 && placedOn && (
          <section className="card step-in w-full p-6 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-gain-soft text-gain">
              <Check className="h-6 w-6" aria-hidden />
            </span>
            <h1 className="mt-4 text-[1.5rem] font-semibold tracking-[-0.03em]">You&apos;re in.</h1>
            <p className="mt-1.5 text-[0.9375rem] text-muted">
              Your trade is live on {placedOn.symbol}. Pyth settles it at {formatClock(placedOn.expiry)}; claim from your portfolio after.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <ButtonLink href={`/m/${placedOn.id}`} block size="lg">
                Watch the market
              </ButtonLink>
              <ButtonLink href="/portfolio" intent="secondary" block size="lg">
                Go to portfolio
              </ButtonLink>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
