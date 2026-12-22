import { PublicKey } from "@solana/web3.js";
import { serverConnection } from "@/lib/chain/actions";
import { PROGRAM_ID } from "@/lib/chain/config";

/**
 * Counts for the landing page, read once and cached at the edge for five minutes, so
 * visitors don't each scan the program (it holds thousands of market accounts).
 *
 *   GET /api/stats  ->  { settled: number }
 */
const STATUS_OFFSET = 273; // Market::status
const MARKET_SIZE = 293;
const SETTLED = "2"; // base58 of byte 1
const TTL_S = 300;

let memo: { at: number; settled: number } | null = null;

export async function GET() {
  if (!memo || Date.now() - memo.at > TTL_S * 1000) {
    try {
      const rows = await serverConnection().getProgramAccounts(new PublicKey(PROGRAM_ID), {
        dataSlice: { offset: 0, length: 0 },
        filters: [{ dataSize: MARKET_SIZE }, { memcmp: { offset: STATUS_OFFSET, bytes: SETTLED } }],
      });
      memo = { at: Date.now(), settled: rows.length };
    } catch (e) {
      if (!memo) return Response.json({ error: (e as Error).message }, { status: 502 });
    }
  }
  return Response.json({ settled: memo!.settled }, { headers: { "cache-control": `public, s-maxage=${TTL_S}, stale-while-revalidate=${TTL_S}` } });
}
