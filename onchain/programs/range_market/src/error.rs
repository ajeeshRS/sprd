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
    #[msg("Market has not expired yet")]
    NotExpired,
    #[msg("Market is already settled")]
    AlreadySettled,
    #[msg("Market is not settled yet")]
    NotSettled,
    #[msg("Not a Pyth PriceUpdateV2 account")]
    BadPriceAccount,
    #[msg("Price update has too few guardian signatures")]
    InsufficientVerification,
    #[msg("Price update is for a different feed")]
    WrongFeed,
    #[msg("Price update does not cover the expiry time")]
    PriceNotAtExpiry,
    #[msg("Price must be positive")]
    InvalidPrice,
    #[msg("Backing already withdrawn")]
    AlreadyWithdrawn,
}
