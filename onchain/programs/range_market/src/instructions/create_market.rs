use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    transfer_checked, Mint, TokenAccount, TokenInterface, TransferChecked,
};
use dm_math::{min_sigma, Fp};

use super::to_u64;
use crate::error::RangeMarketError;
use crate::state::{Market, MarketStatus, MARKET_SEED, VAULT_SEED};

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct CreateMarketParams {
    /// Creator-chosen id; lets one creator run many markets.
    pub market_id: u64,
    /// Raw Fp values (value * 2^40).
    pub k: i128,
    pub b: i128,
    pub mu: i128,
    pub sigma: i128,
    pub expiry_ts: i64,
    pub pyth_feed_id: [u8; 32],
}

#[derive(Accounts)]
#[instruction(params: CreateMarketParams)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(
        init,
        payer = creator,
        space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, creator.key().as_ref(), &params.market_id.to_le_bytes()],
        bump,
    )]
    pub market: Account<'info, Market>,

    #[account(mint::token_program = token_program)]
    pub collateral_mint: InterfaceAccount<'info, Mint>,

    #[account(
        init,
        payer = creator,
        seeds = [VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = collateral_mint,
        token::authority = market,
        token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = collateral_mint,
        token::authority = creator,
        token::token_program = token_program,
    )]
    pub creator_token: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

pub fn create_market_handler(ctx: Context<CreateMarket>, p: CreateMarketParams) -> Result<()> {
    let (k, b, sigma) = (Fp(p.k), Fp(p.b), Fp(p.sigma));
    require!(k > Fp::ZERO && b > Fp::ZERO, RangeMarketError::InvalidScale);
    let floor = min_sigma(k, b);
    require!(sigma >= floor, RangeMarketError::SigmaBelowFloor);
    require!(
        p.expiry_ts > Clock::get()?.unix_timestamp,
        RangeMarketError::InvalidExpiry
    );
    let decimals = ctx.accounts.collateral_mint.decimals;
    require!(decimals <= 12, RangeMarketError::UnsupportedDecimals);

    // Fund the pool with b tokens (rounded up: the pool must never be short).
    let backing = to_u64(b.to_units_ceil(decimals as u32))?;
    transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            TransferChecked {
                from: ctx.accounts.creator_token.to_account_info(),
                mint: ctx.accounts.collateral_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.creator.to_account_info(),
            },
        ),
        backing,
        decimals,
    )?;

    ctx.accounts.market.set_inner(Market {
        creator: ctx.accounts.creator.key(),
        market_id: p.market_id,
        collateral_mint: ctx.accounts.collateral_mint.key(),
        vault: ctx.accounts.vault.key(),
        decimals,
        pyth_feed_id: p.pyth_feed_id,
        expiry_ts: p.expiry_ts,
        k: p.k,
        b: p.b,
        min_sigma: floor.0,
        initial_mu: p.mu,
        initial_sigma: p.sigma,
        mu: p.mu,
        sigma: p.sigma,
        trade_count: 0,
        status: MarketStatus::Open,
        outcome: 0,
        creator_withdrawn: false,
        bump: ctx.bumps.market,
        vault_bump: ctx.bumps.vault,
    });
    Ok(())
}
