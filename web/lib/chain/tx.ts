import { BN } from "@anchor-lang/core";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { ComputeBudgetProgram, PublicKey, Transaction, type Connection } from "@solana/web3.js";
import type { Gaussian } from "../dm";
import type { Market, Position } from "../markets";
import { toFp } from "./codec";
import { USDC_DECIMALS, USDC_MINT } from "./config";
import { programFor } from "./program";

/**
 * The chain charges a guaranteed upper bound on the worst-case loss, a hair
 * above our f64 quote. Allow 1% + 2 cents before the slippage guard trips.
 */
export function maxCollateralUnits(quoteUsd: number): BN {
  return new BN(Math.ceil((quoteUsd * 1.01 + 0.02) * 10 ** USDC_DECIMALS));
}

/** Move the market to `target`, posting at most the quoted cost (+ slippage). */
export async function buildTrade(connection: Connection, owner: PublicKey, market: Market, target: Gaussian, quoteUsd: number): Promise<Transaction> {
  const program = programFor(connection);
  const ata = getAssociatedTokenAddressSync(USDC_MINT, owner);
  const nonce = new BN(Math.floor(Math.random() * Number.MAX_SAFE_INTEGER));
  const trade = await program.methods
    .trade({ nonce, newMu: toFp(target.mu), newSigma: toFp(target.sigma), maxCollateral: maxCollateralUnits(quoteUsd) })
    .accounts({ trader: owner, market: new PublicKey(market.id), traderToken: ata, tokenProgram: TOKEN_PROGRAM_ID })
    .instruction();
  return new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 }),
    createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, USDC_MINT),
    trade,
  );
}

/**
 * Open and back a market: `backing` USDC goes into the pool and is the most the creator
 * can lose. The curve scale k is set so the width floor sits at 22% of the starting
 * width (the keeper's rule), which gives traders room to make Calm trades.
 */
export async function buildCreateMarket(
  connection: Connection,
  owner: PublicKey,
  p: { marketId: BN; feedId: string; start: Gaussian; backing: number; expiry: number },
): Promise<Transaction> {
  const program = programFor(connection);
  const ata = getAssociatedTokenAddressSync(USDC_MINT, owner);
  const k = p.backing * Math.sqrt(0.22 * p.start.sigma * Math.sqrt(Math.PI));
  const ix = await program.methods
    .createMarket({
      marketId: p.marketId,
      k: toFp(k),
      b: toFp(p.backing),
      mu: toFp(p.start.mu),
      sigma: toFp(p.start.sigma),
      expiryTs: new BN(p.expiry),
      pythFeedId: (p.feedId.replace(/^0x/, "").match(/../g) ?? []).map((h) => parseInt(h, 16)),
    })
    .accounts({ creator: owner, collateralMint: USDC_MINT, creatorToken: ata, tokenProgram: TOKEN_PROGRAM_ID })
    .instruction();
  return new Transaction().add(ix);
}

/** After settlement, pay the creator their share of the pool. */
export async function buildWithdrawBacking(connection: Connection, owner: PublicKey, market: Market): Promise<Transaction> {
  const program = programFor(connection);
  const ata = getAssociatedTokenAddressSync(USDC_MINT, owner);
  const ix = await program.methods
    .withdrawBacking()
    .accounts({ creator: owner, market: new PublicKey(market.id), creatorToken: ata, tokenProgram: TOKEN_PROGRAM_ID } as never)
    .instruction();
  return new Transaction().add(ix);
}

/** Claim one or more settled positions in one transaction. */
export async function buildClaims(connection: Connection, owner: PublicKey, positions: Position[]): Promise<Transaction> {
  const program = programFor(connection);
  const ata = getAssociatedTokenAddressSync(USDC_MINT, owner);
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 60_000 * positions.length + 20_000 }),
    createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, USDC_MINT),
  );
  for (const p of positions) {
    tx.add(
      await program.methods
        .claim()
        .accounts({ owner, position: new PublicKey(p.id), ownerToken: ata, tokenProgram: TOKEN_PROGRAM_ID } as never)
        .instruction(),
    );
  }
  return tx;
}

/** Turn a wallet/program error into one plain sentence. */
export function explainError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/User rejected|rejected the request/i.test(msg)) return "You cancelled in your wallet.";
  if (/SlippageExceeded|0x1777/.test(msg)) return "The market moved before your trade landed. Check the new price and try again.";
  if (/MarketExpired|0x1775/.test(msg)) return "This market just closed.";
  if (/SigmaBelowFloor|0x1772/.test(msg)) return "That range is too narrow for this market.";
  if (/insufficient funds|0x1\b/i.test(msg)) return "Not enough test USDC. Use “Get test USDC” first.";
  if (/Attempt to debit an account but found no record of a prior credit/i.test(msg)) return "Your wallet needs a little devnet SOL for fees. Use “Get test USDC”, it sends some.";
  return msg.split("\n")[0].slice(0, 160);
}
