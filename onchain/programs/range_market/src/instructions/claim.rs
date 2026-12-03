use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};
use dm_math::{payout, Fp, Gaussian};

use super::{to_u64, vault_transfer};
use crate::error::RangeMarketError;
use crate::state::{Claimed, Market, MarketStatus, Position};

#[derive(Accounts)]
pub struct Claim<'info> {
    /// Receives the payout and the position's rent.
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(has_one = vault, has_one = collateral_mint)]
    pub market: Account<'info, Market>,

    /// Closed on claim, so a position can only be claimed once.
    #[account(mut, has_one = market, has_one = owner, close = owner)]
    pub position: Account<'info, Position>,

    #[account(mint::token_program = token_program)]
    pub collateral_mint: InterfaceAccount<'info, Mint>,

    #[account(mut)]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = owner,
        token::token_program = token_program,
    )]
    pub owner_token: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

/// Pay a settled position: collateral + g(x*) - f(x*), rounded down to token units.
/// Never negative: collateral is a guaranteed bound on max(f - g), rounded up.
pub fn claim_handler(ctx: Context<Claim>) -> Result<()> {
    let market = &ctx.accounts.market;
    require!(market.status == MarketStatus::Settled, RangeMarketError::NotSettled);
    let pos = &ctx.accounts.position;

    let old = Gaussian::new(Fp(pos.old_mu), Fp(pos.old_sigma));
    let new = Gaussian::new(Fp(pos.new_mu), Fp(pos.new_sigma));
    let pnl = payout(Fp(market.outcome), old, new, Fp(market.k));
    // collateral is already whole units, so floor(collateral + pnl) = collateral + floor(pnl).
    let amount = to_u64((pos.collateral as i128 + pnl.to_units_floor(market.decimals as u32)).max(0))?;

    if amount > 0 {
        vault_transfer(
            market,
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.collateral_mint,
            &ctx.accounts.owner_token,
            amount,
        )?;
    }

    emit!(Claimed {
        market: market.key(),
        position: pos.key(),
        owner: pos.owner,
        amount,
    });
    Ok(())
}
