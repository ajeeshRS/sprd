/** Does the Pyth API key work? Latest prices and an at-timestamp update, via Hermes. */
import { HermesClient } from "@pythnetwork/hermes-client";

const key = process.env.PYTH_API_KEY;
if (!key) throw new Error("PYTH_API_KEY is not set (keeper/.env)");
const url = process.env.HERMES_URL ?? "https://hermes.pyth.network";
const hermes = new HermesClient(url, { accessToken: key });

const feeds: Record<string, string> = {
  "SOL/USD": "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  "NVDA": "0xb1073854ed24cbc755dc527418f52b7d271f6cc967bbf8d8129112b18860a593",
  "XAU/USD": "0x765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2",
  "EUR/USD": "0xa995d00bb36a63cef7fd2c287dc105fc8f3d93779f062f09551b0af3e81ec30b",
};
const now = Math.floor(Date.now() / 1000);
const latest = await hermes.getLatestPriceUpdates(Object.values(feeds), { parsed: true });
for (const p of latest.parsed ?? []) {
  const name = Object.entries(feeds).find(([, id]) => id.slice(2) === p.id)?.[0] ?? p.id;
  const price = Number(p.price.price) * 10 ** p.price.expo;
  console.log(`latest ${name.padEnd(8)} $${price.toPrecision(7)}  published ${now - p.price.publish_time}s ago`);
}
console.log(`latest binary update: ${latest.binary.data[0].length} base64 chars`);

const t = now - 120;
const at = await hermes.getPriceUpdatesAtTimestamp(t, [feeds["SOL/USD"]], { parsed: true, encoding: "base64" });
const p = at.parsed![0] as unknown as { price: { price: string; expo: number; publish_time: number }; metadata: { prev_publish_time: number } };
console.log(`at ${t}: SOL $${(Number(p.price.price) * 10 ** p.price.expo).toFixed(4)}  prev ${p.metadata.prev_publish_time} < ${t} <= ${p.price.publish_time}: ${p.metadata.prev_publish_time < t && t <= p.price.publish_time}`);
