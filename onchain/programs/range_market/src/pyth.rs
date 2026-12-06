//! Pyth pull-oracle glue, on top of the official `pyth-solana-receiver-sdk`.
//!
//! `Account<'info, PriceUpdateV2>` already checks that the account is owned by
//! the Pyth Receiver program and carries the `PriceUpdateV2` discriminator.
//! Trust comes from that owner: the Receiver only writes Wormhole-verified updates.
//! What is left for us is the verification policy and the feed id.

use anchor_lang::prelude::*;
pub use pyth_solana_receiver_sdk::price_update::{PriceFeedMessage, PriceUpdateV2, VerificationLevel};
/// Pyth Solana Receiver program (same address on mainnet and devnet).
pub use pyth_solana_receiver_sdk::ID as PYTH_RECEIVER_ID;

use crate::error::RangeMarketError;

/// Partially verified updates are what fit in one transaction next to `settle`
/// (Pyth's `post_update_atomic`). Accept them only with at least this many
/// Wormhole guardian signatures. Fully verified updates are always accepted.
pub const MIN_VERIFICATION: VerificationLevel = VerificationLevel::Partial { num_signatures: 5 };

/// Pyth's sponsored push-feed account for `feed_id` (shard 0): the account Pyth
/// itself keeps refreshed on-chain, readable without a Hermes API key.
pub fn push_feed_address(feed_id: &[u8; 32]) -> Pubkey {
    Pubkey::find_program_address(
        &[&0u16.to_le_bytes(), feed_id],
        &pyth_solana_receiver_sdk::PYTH_PUSH_ORACLE_ID,
    )
    .0
}

/// The price message of `update`, if it is verified enough and for `feed_id`.
pub fn verified_price(update: &PriceUpdateV2, feed_id: &[u8; 32]) -> Result<PriceFeedMessage> {
    require!(
        update.verification_level.gte(MIN_VERIFICATION),
        RangeMarketError::InsufficientVerification
    );
    require!(update.price_message.feed_id == *feed_id, RangeMarketError::WrongFeed);
    Ok(update.price_message)
}
