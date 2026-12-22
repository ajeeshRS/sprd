/**
 * Rolling markets on devnet. Keeps one open market per (asset, duration),
 * expiring on clock boundaries (every :00/:15/:30/:45, and on the hour), and
 * settles each at close. The keeper wallet is the creator (the house): after
 * settlement it withdraws its backing, which is safe at any point (payouts telescope).
 *
 * Settlement, in order:
 *   1. Exact (needs PYTH_API_KEY): post Pyth's signed update for the close second
 *      from Hermes and settle in the same transactions.
 *   2. Keyless: settle from Pyth's devnet push-feed account (assets with `push`),
 *      on its first price within 90s of close, or after the 1h rescue delay.
 *
 *   npm run rounds            loop forever
 *   npm run rounds -- --once  one pass (for cron or testing)
 */
import { BN } from "@anchor-lang/core";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { ASSETS, DURATIONS, KEY_EXPIRES, KEY_MARGIN_MS, usSessionToday, type Asset } from "./assets";
import { feedBytes, marketPda, scaleFor, toFp } from "./chain";
import { connect, readDeployment } from "./env";
import { HAS_KEY, hermes, updateAt, withPriceUpdate } from "./pyth";
import { pushFeedAddress, readPushPrice } from "./pushfeed";

const PUSH_WINDOW_SECS = 90; // program: settle::PUSH_WINDOW_SECS
const RESCUE_AFTER_SECS = 3600; // program: settle::RESCUE_AFTER_SECS
const TICK_MS = 15_000;
// A settle that failed is retried after this long, not every tick (RPCs rate-limit).
const RETRY_AFTER_MS = 60_000;
const failedAt = new Map<string, number>();
// Byte offsets in a Market account (8-byte discriminator, then fields in state.rs order).
const CREATOR_OFFSET = 8;
const STATUS_OFFSET = 273; // MarketStatus: 0 = Open, 1 = Settled
const WITHDRAWN_OFFSET = 290; // creator_withdrawn: 0 = false
const BYTE_0 = "1"; // base58 of the single byte 0
// Rounds known to exist on-chain, so each one is looked up once, not every tick.
const opened = new Set<string>();

const { payer, connection, wallet, program } = connect();
const dep = readDeployment();
const mint = new PublicKey(dep.collateralMint);
const ata = getAssociatedTokenAddressSync(mint, payer.publicKey);
const once = process.argv.includes("--once");

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const err = (e: unknown) => (e as Error).message.split("\n")[0].slice(0, 160);
// Server clock (NTP-synced), a few seconds behind so a market counts as closed only once the
// chain's clock has passed it too. Saves two RPC calls a tick over asking the chain.
const CLOCK_LAG_SECS = 3;
const STALE_FEED_SECS = 300;
const STALE_RECHECK_MS = 5 * 60_000;
const staleUntil = new Map<string, number>(); // asset -> when to look at its push feed again
const staleFeedUntil = new Map<string, number>(); // feed -> when to read it again while settling
const nowSecs = () => Math.floor(Date.now() / 1000) - CLOCK_LAG_SECS;
const feedOf = (a: Asset) => dep.feeds[a.symbol];
const keyUsable = () => HAS_KEY && Date.now() < KEY_EXPIRES - KEY_MARGIN_MS;

/** Deterministic id: expiry * 100 + asset * 10 + duration, so reruns never duplicate a market. */
const roundId = (expiry: number, a: number, d: number) => new BN(expiry).muln(100).addn(a * 10 + d);

/** Current price: Hermes when we have a key (real-time), else the devnet push feed. */
async function spotPrice(a: Asset): Promise<number | null> {
  if (keyUsable()) {
    try {
      const u = await hermes.getLatestPriceUpdates([feedOf(a)], { parsed: true });
      const p = u.parsed![0].price;
      return Number(p.price) * 10 ** p.expo;
    } catch (e) {
      log(`hermes price ${a.symbol} failed:`, err(e));
    }
  }
  if (!a.push) return null;
  const p = await readPushPrice(connection, feedOf(a));
  // A stalled push feed (Pyth stopped updating ETH's on devnet) can't settle a market:
  // don't open one, and don't ask again for a while.
  if (nowSecs() - p.publishTime > STALE_FEED_SECS) {
    if (!staleUntil.has(a.symbol)) log(`${a.symbol} push feed is ${Math.round((nowSecs() - p.publishTime) / 60)} min old: not opening markets`);
    staleUntil.set(a.symbol, Date.now() + STALE_RECHECK_MS);
    return null;
  }
  staleUntil.delete(a.symbol);
  return p.price;
}

async function createOne(asset: Asset, ai: number, di: number, expiry: number, sigmaOf: (spot: number) => number) {
  const id = roundId(expiry, ai, di);
  const market = marketPda(program.programId, payer.publicKey, id);
  const key = market.toBase58();
  if (opened.has(key)) return;
  if (await connection.getAccountInfo(market)) {
    opened.add(key);
    return;
  }
  const spot = await spotPrice(asset);
  if (spot === null) return;
  const sigma = sigmaOf(spot);
  const { k, b } = scaleFor(sigma);
  try {
    const sig = await program.methods
      .createMarket({ marketId: id, k: toFp(k), b: toFp(b), mu: toFp(spot), sigma: toFp(sigma), expiryTs: new BN(expiry), pythFeedId: feedBytes(feedOf(asset)) })
      .accounts({ creator: payer.publicKey, collateralMint: mint, creatorToken: ata, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    opened.add(key);
    tracked.set(key, { market, expiry, feed: feedOf(asset).toLowerCase(), mine: true, settled: false });
    log(`opened ${asset.symbol} ${DURATIONS[di].label} -> ${new Date(expiry * 1000).toISOString().slice(11, 16)}Z at $${spot.toPrecision(6)} ±${sigma.toPrecision(3)}`, sig.slice(0, 10));
  } catch (e) {
    log(`open ${asset.symbol} ${DURATIONS[di].label} failed:`, err(e));
  }
}

/** US stocks: only during the regular session, each market closing inside it. */
async function openEquityMarkets(asset: Asset, ai: number, now: number) {
  if (!keyUsable()) return; // stock settlement needs Hermes
  const day = usSessionToday(now);
  if (!day || now < day.open || now > day.close - 120) return;
  // Width grows with trading time left (price noise ~ sqrt(time)), never under 30% of an hour's.
  const width = (expiry: number) => (spot: number) => spot * asset.volFrac * Math.max(0.3, Math.sqrt((expiry - now) / 3600));
  if (asset.durations.includes("1h")) {
    // The next hourly close at least 5 minutes out, opened from the session open.
    const next = day.hourly.find((t) => t - now >= 300);
    if (next) await createOne(asset, ai, 1, next, width(next));
  }
  if (asset.durations.includes("close")) await createOne(asset, ai, 2, day.close, width(day.close));
}

async function openMarkets(now: number) {
  for (const [ai, asset] of ASSETS.entries()) {
    if (asset.kind === "us-equity") {
      await openEquityMarkets(asset, ai, now);
      continue;
    }
    // Without a usable key, only assets that can settle keyless get new markets.
    if (!asset.push && !keyUsable()) continue;
    if (!keyUsable() && (staleUntil.get(asset.symbol) ?? 0) > Date.now()) continue;
    for (const [di, dur] of DURATIONS.entries()) {
      if (!asset.durations.includes(dur.key)) continue;
      // The market live now ends at the next boundary. Once it is past half-time,
      // also open the following one, so there is always a market with real time left.
      const current = Math.ceil((now + 30) / dur.secs) * dur.secs;
      const expiries = current - now < dur.secs / 2 ? [current, current + dur.secs] : [current];
      for (const expiry of expiries) {
        // Width grows with time left (price noise ~ sqrt(time)); never under 30% of the full-length width.
        const left = Math.max(0.3, Math.sqrt((expiry - now) / dur.secs));
        await createOne(asset, ai, di, expiry, (spot) => spot * asset.volFrac * dur.volMult * Math.min(1, left));
      }
    }
  }
}

/** Settle one expired market. Returns how, or null if it should be retried later. */
async function settleOne(market: PublicKey, feed: string, expiry: number, now: number): Promise<string | null> {
  const asset = ASSETS.find((a) => feedOf(a).toLowerCase() === feed.toLowerCase());
  // 1. Exact: Pyth's update for the close second, posted from Hermes (only while the key is valid).
  if (keyUsable() && now >= expiry + 2) {
    try {
      const { data, parsed } = await updateAt(feed, expiry);
      if (parsed.prevPublishTime < expiry && expiry <= parsed.publishTime) {
        await withPriceUpdate(connection, wallet, feed, data, async (priceUpdate) => [
          await program.methods.settle().accounts({ market, priceUpdate }).instruction(),
        ]);
        return `exact at $${parsed.price.toPrecision(7)} (Pyth update for the close second)`;
      }
    } catch (e) {
      log(`exact settle ${market.toBase58().slice(0, 6)} failed, trying keyless:`, err(e));
    }
  }
  // 2. Keyless: Pyth's push-feed account, if this feed has a fresh one on devnet.
  if (asset?.push) {
    const p = await readPushPrice(connection, feed);
    const inWindow = p.publishTime >= expiry && p.publishTime <= expiry + PUSH_WINDOW_SECS;
    const rescue = now >= expiry + RESCUE_AFTER_SECS && p.publishTime >= expiry;
    if (inWindow || rescue) {
      await program.methods.settle().accounts({ market, priceUpdate: pushFeedAddress(feed) }).rpc();
      return `${rescue && !inWindow ? "rescue" : "push"} at $${p.price.toPrecision(7)} (${p.publishTime - expiry}s after close)`;
    }
  }
  return null;
}

/**
 * Markets with work left, kept in memory: open markets (any creator, since settle is
 * permissionless and the keeper doubles as a public settler) and the keeper's own settled
 * markets whose backing it hasn't withdrawn. The keeper adds the markets it opens; a full
 * scan of the program (thousands of accounts, an expensive RPC call) runs only every
 * RESCAN_MS, to pick up markets other people open. Idle ticks make no RPC calls.
 */
type Tracked = { market: PublicKey; expiry: number; feed: string; mine: boolean; settled: boolean };
const tracked = new Map<string, Tracked>();
const RESCAN_MS = 10 * 60_000;
let lastScan = 0;

async function rescan() {
  const [open, unwithdrawn] = await Promise.all([
    program.account.market.all([{ memcmp: { offset: STATUS_OFFSET, bytes: BYTE_0 } }]),
    program.account.market.all([
      { memcmp: { offset: CREATOR_OFFSET, bytes: payer.publicKey.toBase58() } },
      { memcmp: { offset: WITHDRAWN_OFFSET, bytes: BYTE_0 } },
    ]),
  ]);
  const hex = (bytes: number[]) => Buffer.from(bytes).toString("hex");
  tracked.clear();
  for (const { publicKey: market, account: m } of [...open, ...unwithdrawn]) {
    tracked.set(market.toBase58(), {
      market,
      expiry: m.expiryTs.toNumber(),
      feed: "0x" + hex(m.pythFeedId as number[]),
      mine: m.creator.equals(payer.publicKey),
      settled: "settled" in (m.status as object),
    });
  }
  lastScan = Date.now();
}

const canSettle = (feed: string) => keyUsable() || !!ASSETS.find((a) => feedOf(a).toLowerCase() === feed)?.push;

/**
 * Whether reading the price now could settle this market. A keyless settle needs a push
 * price published within PUSH_WINDOW_SECS of the close, or (as a rescue) any later price once
 * RESCUE_AFTER_SECS have passed; between the two there is nothing to try, so no RPC calls.
 */
function worthTrying(t: Tracked, now: number) {
  if (now < t.expiry) return false;
  if (keyUsable()) return true;
  const since = now - t.expiry;
  return since <= PUSH_WINDOW_SECS + 60 || since >= RESCUE_AFTER_SECS;
}

async function settleExpired(now: number) {
  // Newest first: a keyless settle must land within PUSH_WINDOW_SECS of the close.
  let due = [...tracked.entries()]
    .filter(([, t]) => !t.settled && canSettle(t.feed) && worthTrying(t, now))
    .sort(([, a], [, b]) => b.expiry - a.expiry);
  if (!keyUsable() && due.length) {
    // One push read per feed, not per market; skip markets whose feed has no price after
    // their close yet (a stalled feed would otherwise be read for every one of its markets).
    const feeds = [...new Set(due.map(([, t]) => t.feed))].filter((f) => (staleFeedUntil.get(f) ?? 0) <= Date.now());
    const latest = new Map<string, number>();
    await Promise.all(
      feeds.map(async (f) => {
        try {
          const at = (await readPushPrice(connection, f)).publishTime;
          latest.set(f, at);
          if (now - at > STALE_FEED_SECS) staleFeedUntil.set(f, Date.now() + STALE_RECHECK_MS);
        } catch {}
      }),
    );
    due = due.filter(([, t]) => (latest.get(t.feed) ?? 0) >= t.expiry);
  }
  for (const [key, t] of due) {
    if (Date.now() - (failedAt.get(key) ?? 0) < RETRY_AFTER_MS) continue;
    try {
      const how = await settleOne(t.market, t.feed, t.expiry, now);
      if (how) {
        log(`settled ${key.slice(0, 6)} ${how}`);
        t.settled = true;
        if (!t.mine) tracked.delete(key);
      } // else waiting for a price
    } catch (e) {
      failedAt.set(key, Date.now());
      log(`settle ${key.slice(0, 6)} failed:`, err(e));
    }
  }
  for (const [key, t] of tracked) {
    if (!t.settled || !t.mine) continue;
    if (Date.now() - (failedAt.get(key) ?? 0) < RETRY_AFTER_MS) continue;
    try {
      await program.methods.withdrawBacking().accounts({ market: t.market, creatorToken: ata, tokenProgram: TOKEN_PROGRAM_ID } as never).rpc();
      tracked.delete(key);
      log(`recycled backing from ${key.slice(0, 6)}`);
    } catch (e) {
      failedAt.set(key, Date.now());
      log(`withdraw ${key.slice(0, 6)} failed:`, err(e));
    }
  }
}

log(`keeper ${payer.publicKey.toBase58()} on ${program.programId.toBase58()} · Hermes key: ${keyUsable() ? "yes" : "no"}`);
do {
  try {
    const now = nowSecs();
    if (Date.now() - lastScan > RESCAN_MS) await rescan();
    await settleExpired(now);
    await openMarkets(now);
  } catch (e) {
    log("tick failed:", err(e));
  }
  if (!once) await new Promise((r) => setTimeout(r, TICK_MS));
} while (!once);
