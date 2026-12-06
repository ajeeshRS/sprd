import { BN } from "@anchor-lang/core";
import { PublicKey } from "@solana/web3.js";
import { Buffer } from "buffer";
import { PUSH_ORACLE } from "./config";

const TWO_40 = 2 ** 40;

/** number -> raw Q40 (value * 2^40), exact for large prices. */
export function toFp(v: number): BN {
  if (v < 0) return toFp(-v).neg();
  const whole = Math.floor(v);
  const frac = Math.round((v - whole) * TWO_40);
  return new BN(((BigInt(whole) << 40n) + BigInt(frac)).toString());
}

/** raw Q40 -> number. */
export function fromFp(raw: { toString(): string }): number {
  const b = BigInt(raw.toString());
  const neg = b < 0n;
  const a = neg ? -b : b;
  const v = Number(a >> 40n) + Number(a & ((1n << 40n) - 1n)) / TWO_40;
  return neg ? -v : v;
}

export const feedHex = (bytes: number[] | Uint8Array) => "0x" + Buffer.from(bytes).toString("hex");

/** Pyth's push-feed account for a feed (shard 0); same derivation as the program. */
export function pushFeedAddress(feedHexId: string): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.alloc(2), Buffer.from(feedHexId.replace(/^0x/, ""), "hex")],
    PUSH_ORACLE,
  )[0];
}

export type OraclePrice = { price: number; conf: number; publishTime: number };

/** Decode a Pyth PriceUpdateV2 account (layout in the program's pyth.rs). */
export function decodePriceUpdate(data: Uint8Array): OraclePrice {
  const buf = Buffer.from(data);
  const at = (buf[40] === 1 ? 41 : 42) + 32;
  const scale = 10 ** buf.readInt32LE(at + 16);
  return {
    price: Number(buf.readBigInt64LE(at)) * scale,
    conf: Number(buf.readBigUInt64LE(at + 8)) * scale,
    publishTime: Number(buf.readBigInt64LE(at + 20)),
  };
}

export const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
