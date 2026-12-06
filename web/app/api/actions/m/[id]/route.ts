import { PublicKey } from "@solana/web3.js";
import { ACTION_HEADERS, actionError, actionJson, readMarket, serverConnection } from "@/lib/chain/actions";
import { buildTrade } from "@/lib/chain/tx";
import { formatPrice, formatUsd } from "@/lib/format";
import { MOVES, moveTarget, quote, type MoveKind } from "@/lib/moves";

/**
 * A market as a Blink (Solana Action): GET is the card, with Higher / Lower / Calm / Wild
 * priced live; POST builds that trade for the signing wallet. Rendered by any Blink
 * client (dial.to, wallets) from https://<site>/m/<market> via /actions.json.
 */
export const OPTIONS = () => new Response(null, { headers: ACTION_HEADERS });

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await readMarket(id);
  if (!m) return actionError("Market not found.", 404);
  const origin = new URL(req.url).origin;
  const now = Math.floor(Date.now() / 1000);
  const open = m.status === "open" && m.expiry > now + 30;
  // Blink viewers are anywhere, so state the time in UTC.
  const when = new Date(m.expiry * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  return actionJson({
    type: "action",
    icon: `${origin}/api/actions/m/${id}/image`,
    title: `Where will ${m.symbol} be at ${when} UTC?`,
    description: open
      ? `The crowd says most likely $${formatPrice(m.crowd.mu, m.tick)}, with a 2 in 3 chance between $${formatPrice(m.crowd.mu - m.crowd.sigma, m.tick)} and $${formatPrice(m.crowd.mu + m.crowd.sigma, m.tick)}. Pick your view: what you pay is your max loss. Devnet, test USDC.`
      : m.outcome !== null
        ? `Closed at $${formatPrice(m.outcome, m.tick)}.`
        : "This market has closed and is settling with Pyth.",
    label: "Trade",
    disabled: !open,
    links: {
      actions: open
        ? MOVES.map(({ kind, label }) => {
            const q = quote(m, moveTarget(m, kind));
            return { type: "transaction", label: `${label} · ${formatUsd(q.cost)}`, href: `/api/actions/m/${id}?move=${kind}` };
          })
        : [],
    },
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const kind = new URL(req.url).searchParams.get("move") as MoveKind | null;
  if (!kind || !MOVES.some((x) => x.kind === kind)) return actionError("Pick Higher, Lower, Calm or Wild.");
  let account: PublicKey;
  try {
    account = new PublicKey(((await req.json()) as { account?: string }).account ?? "");
  } catch {
    return actionError("Missing or invalid account.");
  }
  const m = await readMarket(id);
  if (!m || m.status !== "open" || m.expiry <= Math.floor(Date.now() / 1000) + 30) return actionError("This market is closed.");

  const q = quote(m, moveTarget(m, kind));
  if (!q.valid) return actionError("That trade isn't available on this market right now.");
  const connection = serverConnection();
  const tx = await buildTrade(connection, account, m, q.target, q.cost);
  tx.feePayer = account;
  tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
  const label = MOVES.find((x) => x.kind === kind)!.label;
  return actionJson({
    type: "transaction",
    transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
    message: `${label} on ${m.symbol}: max loss ${formatUsd(q.cost)}, pays up to ${formatUsd(q.cost + q.best)}.`,
  });
}
