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
import { feedBytes, fromFp, marketPda, scaleFor, toFp } from "./chain";
import { connect, readDeployment } from "./env";
import { HAS_KEY, hermes, updateAt, withPriceUpdate } from "./pyth";
import { pushFeedAddress, readPushPrice } from "./pushfeed";

const PUSH_WINDOW_SECS = 90; // program: settle::PUSH_WINDOW_SECS
const RESCUE_AFTER_SECS = 3600; // program: settle::RESCUE_AFTER_SECS
const TICK_MS = 5_000;
// A settle that failed is retried after this long, not every tick (RPCs rate-limit).
const RETRY_AFTER_MS = 60_000;
const failedAt = new Map<string, number>();

const { payer, connection, wallet, program } = connect();
const dep = readDeployment();
const mint = new PublicKey(dep.collateralMint);
const ata = getAssociatedTokenAddressSync(mint, payer.publicKey);
const once = process.argv.includes("--once");

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const err = (e: unknown) => (e as Error).message.split("\n")[0].slice(0, 160);
const chainNow = async () => (await connection.getBlockTime(await connection.getSlot("confirmed")))!;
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
  return (await readPushPrice(connection, feedOf(a))).price;
}

async function createOne(asset: Asset, ai: number, di: number, expiry: number, sigmaOf: (spot: number) => number) {
  const id = roundId(expiry, ai, di);
  const market = marketPda(program.programId, payer.publicKey, id);
  if (await connection.getAccountInfo(market)) return;
  const spot = await spotPrice(asset);
  if (spot === null) return;
  const sigma = sigmaOf(spot);
  const { k, b } = scaleFor(sigma);
  try {
    const sig = await program.methods
      .createMarket({ marketId: id, k: toFp(k), b: toFp(b), mu: toFp(spot), sigma: toFp(sigma), expiryTs: new BN(expiry), pythFeedId: feedBytes(feedOf(asset)) })
      .accounts({ creator: payer.publicKey, collateralMint: mint, creatorToken: ata, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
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
  // 1. Exact: Pyth's update for the close second, posted from Hermes.
  if (HAS_KEY && now >= expiry + 2) {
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
 * Settle every expired market, not just the keeper's: settle is permissionless, so the
 * keeper doubles as a public settler for markets anyone opened. It only withdraws backing
 * from its own markets (withdraw_backing pays the creator).
 */
async function settleExpired(now: number) {
  const all = await program.account.market.all();
  const me = payer.publicKey.toBase58();
  const hex = (bytes: number[]) => "0x" + Buffer.from(bytes).toString("hex");
  for (const { publicKey: market, account: m } of all) {
    const expiry = m.expiryTs.toNumber();
    const open = "open" in (m.status as object);
    const key = market.toBase58();
    if (open && now >= expiry) {
      if (Date.now() - (failedAt.get(key) ?? 0) < RETRY_AFTER_MS) continue;
      try {
        const how = await settleOne(market, hex(m.pythFeedId as number[]), expiry, now);
        if (!how) continue; // waiting for a price
        log(`settled ${key.slice(0, 6)} ${how}`);
      } catch (e) {
        failedAt.set(key, Date.now());
        log(`settle ${key.slice(0, 6)} failed:`, err(e));
        continue;
      }
    }
    if (m.creator.toBase58() !== me) continue;
    if (!open || now >= expiry) {
      const fresh = await program.account.market.fetch(market);
      if ("settled" in (fresh.status as object) && !fresh.creatorWithdrawn) {
        try {
          await program.methods.withdrawBacking().accounts({ market, creatorToken: ata, tokenProgram: TOKEN_PROGRAM_ID } as never).rpc();
          log(`recycled backing from ${key.slice(0, 6)} (outcome $${fromFp(fresh.outcome).toPrecision(7)}, ${fresh.tradeCount} trades)`);
        } catch (e) {
          log(`withdraw ${key.slice(0, 6)} failed:`, err(e));
        }
      }
    }
  }
}

log(`keeper ${payer.publicKey.toBase58()} on ${program.programId.toBase58()} · Hermes key: ${keyUsable() ? "yes" : "no"}`);
do {
  try {
    const now = await chainNow();
    await settleExpired(now);
    await openMarkets(now);
  } catch (e) {
    log("tick failed:", err(e));
  }
  if (!once) await new Promise((r) => setTimeout(r, TICK_MS));
} while (!once);
