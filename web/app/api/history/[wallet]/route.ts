import { EventParser } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";
import { RPC_URL as PUBLIC_RPC, USDC_DECIMALS } from "@/lib/chain/config";
import { fromFp } from "@/lib/chain/codec";
import { programFor } from "@/lib/chain/program";
import { decodeMarket } from "@/lib/markets";

/**
 * A wallet's closed positions, rebuilt from the program's own events. Claiming closes a
 * position's account, so its record lives on in transaction logs: `Traded` (the curve
 * and the stake) and `Claimed` (what came back). Reads the wallet's recent transactions
 * through the server's RPC (RPC_URL, a keyed provider), decodes the events and joins
 * each claimed position with its market.
 *
 *   GET /api/history/<wallet>  ->  { rows: HistoryRow[] }
 */
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const LIMIT = 200; // wallet transactions scanned on a first visit
const TTL_MS = 30_000;
const MAX_WALLETS = 500;

export type HistoryRow = {
  position: string;
  market: string;
  symbol: string;
  pair: string;
  round: string;
  tick: number;
  expiry: number;
  outcome: number | null;
  /** The trader's curve, when its trade is inside the scanned window. */
  curve: { mu: number; sigma: number } | null;
  staked: number | null;
  received: number;
  claimedAt: number | null;
  tx: string;
};

// Per wallet: what has been scanned so far, so a repeat visit only reads transactions newer
// than the last one seen (each transaction read costs RPC credits).
type Scan = { at: number; newest?: string; rows: HistoryRow[]; traded: Map<string, TradedData>; claimed: Map<string, { data: ClaimedData; tx: string; at: number | null }> };
const scans = new Map<string, Scan>();

type Num = { toString(): string };
type TradedData = { market: PublicKey; position: PublicKey; owner: PublicKey; newMu?: Num; new_mu?: Num; newSigma?: Num; new_sigma?: Num; collateral: Num };
type ClaimedData = { market: PublicKey; position: PublicKey; owner: PublicKey; amount: Num };

const units = (n: Num) => Number(n.toString()) / 10 ** USDC_DECIMALS;

export async function GET(_req: Request, ctx: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await ctx.params;
  if (!BASE58.test(wallet)) return Response.json({ error: "That doesn't look like a Solana address." }, { status: 400 });
  const hit = scans.get(wallet);
  if (hit && Date.now() - hit.at < TTL_MS) return Response.json({ rows: hit.rows });

  try {
    const connection = new Connection(process.env.RPC_URL ?? PUBLIC_RPC, "confirmed");
    const program = programFor(connection);
    const parser = new EventParser(program.programId, program.coder);
    const owner = new PublicKey(wallet);

    const all = await connection.getSignaturesForAddress(owner, { limit: LIMIT, until: hit?.newest });
    const sigs = all.filter((s) => !s.err);
    const traded = hit?.traded ?? new Map<string, TradedData>();
    const claimed = hit?.claimed ?? new Map<string, { data: ClaimedData; tx: string; at: number | null }>();
    const programId = program.programId.toBase58();

    // Batches of 50, fetched in parallel.
    const chunks = Array.from({ length: Math.ceil(sigs.length / 50) }, (_, i) => sigs.slice(i * 50, i * 50 + 50));
    const fetched = await Promise.all(
      chunks.map((chunk) => connection.getTransactions(chunk.map((s) => s.signature), { maxSupportedTransactionVersion: 0, commitment: "confirmed" })),
    );
    chunks.forEach((chunk, c) => {
      fetched[c].forEach((tx, j) => {
        const logs = tx?.meta?.logMessages;
        if (!logs || !logs.some((l) => l.includes(programId))) return;
        for (const ev of parser.parseLogs(logs)) {
          if (ev.name.toLowerCase() === "traded") {
            const d = ev.data as TradedData;
            if (d.owner.toBase58() === wallet) traded.set(d.position.toBase58(), d);
          } else if (ev.name.toLowerCase() === "claimed") {
            const d = ev.data as ClaimedData;
            if (d.owner.toBase58() === wallet) claimed.set(d.position.toBase58(), { data: d, tx: chunk[j].signature, at: tx?.blockTime ?? chunk[j].blockTime ?? null });
          }
        }
      });
    });

    const marketIds = [...new Set([...claimed.values()].map((c) => c.data.market.toBase58()))];
    const accounts = marketIds.length ? await program.account.market.fetchMultiple(marketIds.map((m) => new PublicKey(m))) : [];
    const markets = new Map(
      marketIds.flatMap((id, i) => {
        const raw = accounts[i];
        const m = raw ? decodeMarket(id, raw as unknown as Parameters<typeof decodeMarket>[1]) : null;
        return m ? [[id, m] as const] : [];
      }),
    );

    const rows: HistoryRow[] = [];
    for (const [position, c] of claimed) {
      const m = markets.get(c.data.market.toBase58());
      if (!m) continue;
      const t = traded.get(position);
      const mu = t?.newMu ?? t?.new_mu;
      const sigma = t?.newSigma ?? t?.new_sigma;
      rows.push({
        position,
        market: m.id,
        symbol: m.symbol,
        pair: m.pair,
        round: m.round,
        tick: m.tick,
        expiry: m.expiry,
        outcome: m.outcome,
        curve: mu && sigma ? { mu: fromFp(mu), sigma: fromFp(sigma) } : null,
        staked: t ? units(t.collateral) : null,
        received: units(c.data.amount),
        claimedAt: c.at,
        tx: c.tx,
      });
    }
    rows.sort((a, b) => (b.claimedAt ?? b.expiry) - (a.claimedAt ?? a.expiry));
    if (!hit && scans.size >= MAX_WALLETS) scans.delete(scans.keys().next().value!);
    scans.set(wallet, { at: Date.now(), newest: all[0]?.signature ?? hit?.newest, rows, traded, claimed });
    return Response.json({ rows });
  } catch (e) {
    return Response.json({ error: (e as Error).message || "Couldn't read history" }, { status: 502 });
  }
}
