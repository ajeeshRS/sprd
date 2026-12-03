use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};
use dm_math::{curve, Fp, Gaussian};

use super::{to_u64, vault_transfer};
use crate::error::RangeMarketError;
use crate::state::{BackingWithdrawn, Market, MarketStatus};

#[derive(Accounts)]
pub struct WithdrawBacking<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(mut, has_one = creator, has_one = vault, has_one = collateral_mint)]
    pub market: Account<'info, Market>,

    #[account(mint::token_program = token_program)]
    pub collateral_mint: InterfaceAccount<'info, Mint>,

    #[account(mut)]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = creator,
        token::token_program = token_program,
    )]
    pub creator_token: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

/// Pay the creator their share after settlement: backing + f_first(x*) - f_last(x*).
///
/// Traders' payouts telescope to f_last(x*) - f_first(x*) in total (every trade's
/// g is the next trade's f, computed by the same code), so this is exactly what
/// is left. Each side rounds down, so the vault always covers every claim.
/// Can be called any time after settlement, before or after traders claim.
pub fn withdraw_backing_handler(ctx: Context<WithdrawBacking>) -> Result<()> {
    let market = &ctx.accounts.market;
    require!(market.status == MarketStatus::Settled, RangeMarketError::NotSettled);
    require!(!market.creator_withdrawn, RangeMarketError::AlreadyWithdrawn);

    let (x, k) = (Fp(market.outcome), Fp(market.k));
    let first = Gaussian::new(Fp(market.initial_mu), Fp(market.initial_sigma));
    let last = market.curve();
    let decimals = market.decimals as u32;
    // Same rounding as create_market used for the deposit.
    let backing = Fp(market.b).to_units_ceil(decimals);
    let share = (curve(x, first, k) - curve(x, last, k)).to_units_floor(decimals);
    let amount = to_u64((backing + share).max(0))?;

    if amount > 0 {
        vault_transfer(
            market,
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.collateral_mint,
            &ctx.accounts.creator_token,
            amount,
        )?;
    }
    ctx.accounts.market.creator_withdrawn = true;

    emit!(BackingWithdrawn {
        market: ctx.accounts.market.key(),
        amount,
    });
    Ok(())
}
