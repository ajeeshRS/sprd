pub mod claim;
pub mod create_market;
pub mod settle;
pub mod trade;
pub mod withdraw_backing;

pub use claim::*;
pub use create_market::*;
pub use settle::*;
pub use trade::*;
pub use withdraw_backing::*;

use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    transfer_checked, Mint, TokenAccount, TokenInterface, TransferChecked,
};

use crate::error::RangeMarketError;
use crate::state::{Market, MARKET_SEED};

/// i128 token units -> u64, or a clean error instead of a wrap.
pub(crate) fn to_u64(units: i128) -> Result<u64> {
    u64::try_from(units).map_err(|_| error!(RangeMarketError::AmountOverflow))
}

/// Move `amount` out of the market's vault, signed by the market PDA.
pub(crate) fn vault_transfer<'info>(
    market: &Account<'info, Market>,
    token_program: &Interface<'info, TokenInterface>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    to: &InterfaceAccount<'info, TokenAccount>,
    amount: u64,
) -> Result<()> {
    let id = market.market_id.to_le_bytes();
    let bump = [market.bump];
    let seeds: &[&[u8]] = &[MARKET_SEED, market.creator.as_ref(), &id, &bump];
    transfer_checked(
        CpiContext::new_with_signer(
            token_program.to_account_info(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: market.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        market.decimals,
    )
}
