//! Pick-any-range distribution market.
//!
//! The market is one Gaussian curve f = lam * N(mu, sigma) with fixed L2 norm k,
//! backed by a pool of `b` tokens. A trade moves the curve from f to g; the
//! trader posts collateral = max_x (f - g) and at settlement receives
//! collateral + g(x*) - f(x*), which is never negative.
//!
//! All curve math lives in `dm-math` (binary fixed point, value = raw / 2^40).
//! Curve values and k, b are stored as raw `Fp` (i128) and denominated in whole
//! tokens: b = 50.0 (raw 50 * 2^40) means 50 USDC of backing.
//!
//! A trade costs ~90k-160k CU (see harness/cu-report.md): under the 200k
//! default, so no compute-budget instruction is required. Clients should still
//! set a tighter limit (e.g. 180k) so priority fees are priced on less CU.
//!
//! Lifecycle: create_market -> trade* -> (expiry) settle -> claim* + withdraw_backing.

use anchor_lang::prelude::*;

pub mod error;
pub mod instructions;
pub mod pyth;
pub mod state;

pub use instructions::*;

declare_id!("gEgEM3qtxqLHeMXhDwF1ZRGn64gEDG4na2c3mwX4wHr");

#[program]
pub mod range_market {
    use super::*;

    /// Open a market: fund the pool with `b` tokens and set the starting curve.
    /// Permissionless: anyone can create a market with their own backing.
    pub fn create_market(ctx: Context<CreateMarket>, params: CreateMarketParams) -> Result<()> {
        instructions::create_market::create_market_handler(ctx, params)
    }

    /// Move the market curve to (new_mu, new_sigma) and open a position.
    pub fn trade(ctx: Context<Trade>, params: TradeParams) -> Result<()> {
        instructions::trade::trade_handler(ctx, params)
    }

    /// Permissionless: settle an expired market with the Pyth price at expiry.
    /// Pair with Pyth's post-update instruction in the same transaction.
    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        instructions::settle::settle_handler(ctx)
    }

    /// Pay out a settled position and close it (rent back to the owner).
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        instructions::claim::claim_handler(ctx)
    }

    /// Creator takes back what is left of the pool after settlement.
    pub fn withdraw_backing(ctx: Context<WithdrawBacking>) -> Result<()> {
        instructions::withdraw_backing::withdraw_backing_handler(ctx)
    }
}
