pub mod create_market;
pub mod trade;

pub use create_market::*;
pub use trade::*;

use crate::error::RangeMarketError;
use anchor_lang::prelude::*;

/// i128 token units -> u64, or a clean error instead of a wrap.
pub(crate) fn to_u64(units: i128) -> Result<u64> {
    u64::try_from(units).map_err(|_| error!(RangeMarketError::AmountOverflow))
}
