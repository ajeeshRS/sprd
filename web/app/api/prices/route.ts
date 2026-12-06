/**
 * Live Pyth prices for the browser, every second, without exposing the API key:
 * this route calls Hermes server-side with PYTH_API_KEY and returns prices only.
 *
 *   GET /api/prices?ids=0xabc,0xdef  ->  [{ id, price, conf, publishTime }]
 *
 * 503 when no key is configured; the client then falls back to Pyth's devnet
 * push-feed accounts.
 */
const HERMES = process.env.HERMES_URL ?? "https://hermes.pyth.network";
const HEX = /^0x[0-9a-f]{64}$/i;

export async function GET(request: Request) {
  const key = process.env.PYTH_API_KEY;
  if (!key) return Response.json({ error: "No Pyth API key configured" }, { status: 503 });
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter((s) => HEX.test(s)).slice(0, 20);
  if (ids.length === 0) return Response.json({ error: "Pass ids=0x…" }, { status: 400 });

  const url = `${HERMES}/v2/updates/price/latest?parsed=true&ignore_invalid_price_ids=true&${ids.map((id) => `ids[]=${id}`).join("&")}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" });
  if (!res.ok) return Response.json({ error: `Hermes ${res.status}` }, { status: 502 });
  const body = (await res.json()) as { parsed?: { id: string; price: { price: string; conf: string; expo: number; publish_time: number } }[] };
  const prices = (body.parsed ?? []).map((p) => ({
    id: `0x${p.id}`,
    price: Number(p.price.price) * 10 ** p.price.expo,
    conf: Number(p.price.conf) * 10 ** p.price.expo,
    publishTime: p.price.publish_time,
  }));
  return Response.json(prices, { headers: { "Cache-Control": "no-store" } });
}
