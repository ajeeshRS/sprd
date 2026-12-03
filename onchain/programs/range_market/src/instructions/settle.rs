use anchor_lang::prelude::*;
use dm_math::Fp;

use crate::error::RangeMarketError;
use crate::pyth::read_price_update;
use crate::state::{Market, MarketStatus, Settled};

/// If no update satisfies the exact rule (Pyth does not guarantee one exists for
/// every instant), settlement falls back after this long...
pub const SETTLE_FALLBACK_AFTER_SECS: i64 = 600;
/// ...to any update published within this many seconds after expiry.
pub const FALLBACK_WINDOW_SECS: i64 = 60;

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut)]
    pub market: Account<'info, Market>,

    /// CHECK: validated in `pyth::read_price_update`: owner is the Pyth Receiver,
    /// discriminator, verification level; the feed id is checked against the market.
    pub price_update: UncheckedAccount<'info>,
}

/// Permissionless: anyone can settle an expired market with the Pyth price at expiry.
///
/// Fairness: Pyth updates carry `prev_publish_time`, and for any instant t exactly
/// one update has prev_publish_time < t <= publish_time. Requiring that for
/// t = expiry means the settler cannot shop for a favourable price.
pub fn settle_handler(ctx: Context<Settle>) -> Result<()> {
    let market = &mut ctx.accounts.market;
    require!(market.status == MarketStatus::Open, RangeMarketError::AlreadySettled);
    let now = Clock::get()?.unix_timestamp;
    require!(now >= market.expiry_ts, RangeMarketError::NotExpired);

    let p = read_price_update(&ctx.accounts.price_update)?;
    require!(p.feed_id == market.pyth_feed_id, RangeMarketError::WrongFeed);

    let t = market.expiry_ts;
    let exact = p.prev_publish_time < t && t <= p.publish_time;
    let fallback = now >= t + SETTLE_FALLBACK_AFTER_SECS
        && p.publish_time >= t
        && p.publish_time <= t + FALLBACK_WINDOW_SECS;
    require!(exact || fallback, RangeMarketError::PriceNotAtExpiry);
    require!(p.price > 0, RangeMarketError::InvalidPrice);

    let outcome = Fp::from_decimal(p.price, p.exponent);
    market.outcome = outcome.0;
    market.status = MarketStatus::Settled;

    emit!(Settled {
        market: market.key(),
        outcome: outcome.0,
        publish_time: p.publish_time,
    });
    Ok(())
}
