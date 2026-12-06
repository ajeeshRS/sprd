/** Sample devnet push-feed accounts for a few minutes: how often does publish_time move? */
import { Connection, PublicKey } from "@solana/web3.js";
import { RPC_URL } from "./env";

const PUSH_ORACLE = new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");
const feeds = {
  SOL: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  BTC: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
};
const seconds = Number(process.argv[2] ?? 180);
const connection = new Connection(RPC_URL, "confirmed");
const addr = (hex: string) => PublicKey.findProgramAddressSync([Buffer.alloc(2), Buffer.from(hex, "hex")], PUSH_ORACLE)[0];
const last: Record<string, number> = {};
const gaps: Record<string, number[]> = { SOL: [], BTC: [] };
const end = Date.now() + seconds * 1000;
while (Date.now() < end) {
  for (const [sym, hex] of Object.entries(feeds)) {
    const acc = await connection.getAccountInfo(addr(hex));
    if (!acc) continue;
    const at = (acc.data[40] === 1 ? 41 : 42) + 32;
    const publish = Number(acc.data.readBigInt64LE(at + 20));
    const price = Number(acc.data.readBigInt64LE(at)) * 10 ** acc.data.readInt32LE(at + 16);
    if (last[sym] !== undefined && publish !== last[sym]) {
      gaps[sym].push(publish - last[sym]);
      console.log(`${sym} new price $${price.toFixed(sym === "SOL" ? 4 : 2)} publish ${publish} (+${publish - last[sym]}s)`);
    }
    last[sym] = publish;
  }
  await new Promise((r) => setTimeout(r, 3000));
}
for (const [sym, g] of Object.entries(gaps)) {
  console.log(`${sym}: ${g.length} updates in ${seconds}s, gaps ${g.join(", ") || "none"}`);
}
