use anchor_lang::prelude::*;

#[error_code]
pub enum RangeMarketError {
    #[msg("k and b must be positive")]
    InvalidScale,
    #[msg("Collateral mint must have at most 12 decimals")]
    UnsupportedDecimals,
    #[msg("sigma is below the solvency floor k^2 / (b^2 sqrt(pi))")]
    SigmaBelowFloor,
    #[msg("Expiry must be in the future")]
    InvalidExpiry,
    #[msg("Market is not open")]
    MarketClosed,
    #[msg("Market has expired")]
    MarketExpired,
    #[msg("New curve equals the current curve")]
    NoOpTrade,
    #[msg("Required collateral exceeds max_collateral")]
    SlippageExceeded,
    #[msg("Token amount does not fit in u64")]
    AmountOverflow,
}
