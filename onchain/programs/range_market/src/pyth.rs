//! Minimal reader for Pyth's `PriceUpdateV2` accounts (pull oracle).
//!
//! The official `pyth-solana-receiver-sdk` depends on Anchor 1.x, which cannot
//! be mixed with this program's Anchor 0.32, so we read the account directly.
//! Layout (Borsh, from pyth-solana-receiver-sdk 2.0.0 `PriceUpdateV2`):
//!
//! ```text
//! [0..8)    Anchor discriminator = sha256("account:PriceUpdateV2")[..8]
//! [8..40)   write_authority: Pubkey
//! [40]      verification_level tag: 0 = Partial { num_signatures: u8 }, 1 = Full
//! then      feed_id [u8; 32], price i64, conf u64, exponent i32,
//!           publish_time i64, prev_publish_time i64, ema_price i64, ema_conf u64
//! then      posted_slot u64
//! ```
//!
//! Trust comes from the account owner: only the Pyth Receiver program can
//! create accounts it owns, and it only writes Wormhole-verified updates.

use anchor_lang::prelude::*;

use crate::error::RangeMarketError;

/// Pyth Solana Receiver program (same address on mainnet and devnet).
pub const PYTH_RECEIVER_ID: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");

const PRICE_UPDATE_V2_DISCRIMINATOR: [u8; 8] = [34, 241, 35, 99, 157, 126, 244, 205];

/// Partially verified updates are what fit in one transaction next to `settle`
/// (Pyth's `post_update_atomic`). Accept them only with at least this many
/// Wormhole guardian signatures. Fully verified updates are always accepted.
pub const MIN_PARTIAL_SIGNATURES: u8 = 5;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PythPrice {
    pub feed_id: [u8; 32],
    pub price: i64,
    pub conf: u64,
    pub exponent: i32,
    pub publish_time: i64,
    pub prev_publish_time: i64,
}

pub fn read_price_update(account: &AccountInfo) -> Result<PythPrice> {
    require_keys_eq!(*account.owner, PYTH_RECEIVER_ID, RangeMarketError::BadPriceAccount);
    let data = account.try_borrow_data()?;
    require!(
        data.len() > 40 && data[..8] == PRICE_UPDATE_V2_DISCRIMINATOR,
        RangeMarketError::BadPriceAccount
    );

    let mut at = match data[40] {
        1 => 41, // Full
        0 => {
            let sigs = *data.get(41).ok_or(error!(RangeMarketError::BadPriceAccount))?;
            require!(
                sigs >= MIN_PARTIAL_SIGNATURES,
                RangeMarketError::InsufficientVerification
            );
            42
        }
        _ => return err!(RangeMarketError::BadPriceAccount),
    };
    require!(
        data.len() >= at + 32 + 8 + 8 + 4 + 8 + 8,
        RangeMarketError::BadPriceAccount
    );

    let mut take = |n: usize| {
        let s = &data[at..at + n];
        at += n;
        s
    };
    let feed_id: [u8; 32] = take(32).try_into().unwrap();
    let price = i64::from_le_bytes(take(8).try_into().unwrap());
    let conf = u64::from_le_bytes(take(8).try_into().unwrap());
    let exponent = i32::from_le_bytes(take(4).try_into().unwrap());
    let publish_time = i64::from_le_bytes(take(8).try_into().unwrap());
    let prev_publish_time = i64::from_le_bytes(take(8).try_into().unwrap());
    Ok(PythPrice {
        feed_id,
        price,
        conf,
        exponent,
        publish_time,
        prev_publish_time,
    })
}
