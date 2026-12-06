/**
 * Which Pyth feeds can we settle on, keyless, on devnet? For every feed in
 * Pyth's public list, read its sponsored push-feed account and report whether
 * it exists and how recently Pyth refreshed it.
 *
 *   npm run probe-feeds
 */
import { Connection } from "@solana/web3.js";
import { RPC_URL } from "./env";
import { decodePriceUpdate, pushFeedAddress } from "./pushfeed";

type Feed = { id: string; attributes: { symbol?: string; asset_type?: string; display_symbol?: string } };

const feeds: Feed[] = await (await fetch("https://hermes.pyth.network/v2/price_feeds")).json();
const connection = new Connection(RPC_URL, "confirmed");
const now = Math.floor(Date.now() / 1000);

type Row = { symbol: string; type: string; age: number | null; price: number | null };
const rows: Row[] = [];
for (let i = 0; i < feeds.length; i += 100) {
  const batch = feeds.slice(i, i + 100);
  const accs = await connection.getMultipleAccountsInfo(batch.map((f) => pushFeedAddress(f.id)));
  batch.forEach((f, j) => {
    const a = accs[j];
    const p = a ? decodePriceUpdate(a.data) : null;
    rows.push({
      symbol: f.attributes.symbol ?? f.id,
      type: f.attributes.asset_type ?? "?",
      age: p ? now - p.publishTime : null,
      price: p ? p.price : null,
    });
  });
}

const fmtAge = (s: number) => (s < 120 ? `${s}s` : s < 7200 ? `${Math.round(s / 60)}m` : s < 172800 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`);
const byType = new Map<string, Row[]>();
for (const r of rows) byType.set(r.type, [...(byType.get(r.type) ?? []), r]);

console.log(`checked ${rows.length} feeds at ${new Date(now * 1000).toISOString()}\n`);
console.log("asset type        feeds  on devnet  fresh<10m  fresh<24h");
for (const [type, rs] of [...byType].sort((a, b) => b[1].length - a[1].length)) {
  const on = rs.filter((r) => r.age !== null);
  const f10 = on.filter((r) => r.age! < 600).length;
  const f24 = on.filter((r) => r.age! < 86400).length;
  console.log(`${type.padEnd(16)} ${String(rs.length).padStart(6)} ${String(on.length).padStart(10)} ${String(f10).padStart(10)} ${String(f24).padStart(10)}`);
}

const on = rows.filter((r) => r.age !== null).sort((a, b) => a.age! - b.age!);
console.log(`\nevery feed with a devnet account (${on.length}), freshest first:`);
for (const r of on) console.log(`  ${r.symbol.padEnd(34)} ${fmtAge(r.age!).padStart(5)} ago   ${r.price?.toPrecision(7)}`);
