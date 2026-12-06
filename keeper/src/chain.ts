import { BN } from "@anchor-lang/core";
import { PublicKey } from "@solana/web3.js";

const TWO_40 = 2 ** 40;

/** number -> raw Q40 fixed point (value * 2^40) without losing precision on big prices. */
export function toFp(v: number): BN {
  if (v < 0) return toFp(-v).neg();
  const whole = Math.floor(v);
  const frac = Math.round((v - whole) * TWO_40);
  return new BN(((BigInt(whole) << 40n) + BigInt(frac)).toString());
}

/** raw Q40 -> number (display precision). */
export function fromFp(raw: BN | bigint | string | number): number {
  const b = BigInt(raw.toString());
  const neg = b < 0n;
  const a = neg ? -b : b;
  const v = Number(a >> 40n) + Number(a & ((1n << 40n) - 1n)) / TWO_40;
  return neg ? -v : v;
}

export function feedBytes(hex: string): number[] {
  return Array.from(Buffer.from(hex.replace(/^0x/, ""), "hex"));
}

export const U64_MAX = new BN("18446744073709551615");

const SQRT_PI = Math.sqrt(Math.PI);

/**
 * Curve scale for a market whose starting width is `sigma` (price units):
 * the payout peak lands near `peakUsd` and the width floor at `floorFrac` of sigma,
 * so every market pays on the same dollar scale whatever the asset's price.
 * In a distribution market a trade picks a shape, not a size: what one trade can pay
 * scales with k. 400 makes each pool ~$850 deep, so a hedge can cover a real perp
 * position (a one-tap trade costs ~$120 and pays up to ~$240). Test USDC on devnet.
 */
export function scaleFor(sigma: number, peakUsd = 400, floorFrac = 0.22): { k: number; b: number } {
  const k = peakUsd * Math.sqrt(sigma * SQRT_PI);
  const b = k / Math.sqrt(floorFrac * sigma * SQRT_PI);
  return { k, b };
}

export function marketPda(programId: PublicKey, creator: PublicKey, marketId: BN): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("market"), creator.toBuffer(), marketId.toArrayLike(Buffer, "le", 8)],
    programId,
  )[0];
}
