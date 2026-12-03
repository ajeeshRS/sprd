use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    transfer_checked, Mint, TokenAccount, TokenInterface, TransferChecked,
};
use dm_math::{Fp, Gaussian};

use super::to_u64;
use crate::error::RangeMarketError;
use crate::state::{Market, MarketStatus, Position, Traded, POSITION_SEED};

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct TradeParams {
    /// Seeds the position PDA. Any value unused by this trader in this market.
    pub nonce: u64,
    /// Target curve, raw Fp values (value * 2^40).
    pub new_mu: i128,
    pub new_sigma: i128,
    /// Slippage guard, in token base units: fail if the curve moved and the
    /// required collateral is now higher than what the user agreed to.
    pub max_collateral: u64,
}

#[derive(Accounts)]
#[instruction(params: TradeParams)]
pub struct Trade<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,

    #[account(mut, has_one = vault, has_one = collateral_mint)]
    pub market: Account<'info, Market>,

    #[account(
        init,
        payer = trader,
        space = 8 + Position::INIT_SPACE,
        seeds = [
            POSITION_SEED,
            market.key().as_ref(),
            trader.key().as_ref(),
            &params.nonce.to_le_bytes(),
        ],
        bump,
    )]
    pub position: Account<'info, Position>,

    #[account(mint::token_program = token_program)]
    pub collateral_mint: InterfaceAccount<'info, Mint>,

    #[account(mut)]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = trader,
        token::token_program = token_program,
    )]
    pub trader_token: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

pub fn trade_handler(ctx: Context<Trade>, p: TradeParams) -> Result<()> {
    let market = &ctx.accounts.market;
    require!(market.status == MarketStatus::Open, RangeMarketError::MarketClosed);
    require!(
        Clock::get()?.unix_timestamp < market.expiry_ts,
        RangeMarketError::MarketExpired
    );
    require!(p.new_sigma >= market.min_sigma, RangeMarketError::SigmaBelowFloor);

    let k = Fp(market.k);
    let old = market.curve();
    let new = Gaussian::new(Fp(p.new_mu), Fp(p.new_sigma));
    require!(old != new, RangeMarketError::NoOpTrade);

    // Collateral rounds up into token units: the vault must never be short.
    let collateral = to_u64(dm_math::collateral(old, new, k).to_units_ceil(market.decimals as u32))?;
    require!(collateral <= p.max_collateral, RangeMarketError::SlippageExceeded);

    transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            TransferChecked {
                from: ctx.accounts.trader_token.to_account_info(),
                mint: ctx.accounts.collateral_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.trader.to_account_info(),
            },
        ),
        collateral,
        market.decimals,
    )?;

    ctx.accounts.position.set_inner(Position {
        market: market.key(),
        owner: ctx.accounts.trader.key(),
        nonce: p.nonce,
        old_mu: old.mu.0,
        old_sigma: old.sigma.0,
        new_mu: p.new_mu,
        new_sigma: p.new_sigma,
        collateral,
        claimed: false,
        bump: ctx.bumps.position,
    });

    let market = &mut ctx.accounts.market;
    market.mu = p.new_mu;
    market.sigma = p.new_sigma;
    market.trade_count += 1;

    emit!(Traded {
        market: market.key(),
        position: ctx.accounts.position.key(),
        owner: ctx.accounts.trader.key(),
        old_mu: old.mu.0,
        old_sigma: old.sigma.0,
        new_mu: p.new_mu,
        new_sigma: p.new_sigma,
        collateral,
        trade_count: market.trade_count,
    });
    Ok(())
}
