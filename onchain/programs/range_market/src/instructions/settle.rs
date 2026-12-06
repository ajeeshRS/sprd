use anchor_lang::prelude::*;
use dm_math::Fp;

use crate::error::RangeMarketError;
use crate::pyth::{push_feed_address, verified_price, PriceUpdateV2};
use crate::state::{Market, MarketStatus, Settled};

/// If no update satisfies the exact rule (Pyth does not guarantee one exists for
/// every instant), settlement falls back after this long...
pub const SETTLE_FALLBACK_AFTER_SECS: i64 = 600;
/// ...to any update published within this many seconds after expiry.
pub const FALLBACK_WINDOW_SECS: i64 = 60;

/// Keyless path: Pyth's sponsored push feed (refreshed every ~30-65s on devnet)
/// settles on its first price at or after expiry, as long as that price is no
/// more than this many seconds after expiry.
pub const PUSH_WINDOW_SECS: i64 = 90;
/// If nobody settled inside the push window, the push feed's current price
/// (still at or after expiry) is accepted after this long, so funds never lock.
pub const RESCUE_AFTER_SECS: i64 = 3600;

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut)]
    pub market: Account<'info, Market>,

    /// Owner (Pyth Receiver) and discriminator are checked by `Account`;
    /// verification level and feed id by `pyth::verified_price`.
    pub price_update: Account<'info, PriceUpdateV2>,
}

/// Permissionless: anyone can settle an expired market with a Pyth price.
///
/// Accepted prices, in order of strength:
/// 1. Exact: the unique update with prev_publish_time < expiry <= publish_time
///    (posted from Hermes). The settler cannot shop for a price.
/// 2. Push: Pyth's own sponsored feed account for this market's feed, published
///    in [expiry, expiry + PUSH_WINDOW_SECS]. The account is canonical (derived
///    from the feed id), so nobody can substitute an update of their choosing;
///    the only freedom is settling on a later push inside the window.
/// 3. Fallbacks for liveness: after SETTLE_FALLBACK_AFTER_SECS, any update in
///    [expiry, expiry + FALLBACK_WINDOW_SECS]; after RESCUE_AFTER_SECS, the push
///    feed's price if it is at or after expiry.
pub fn settle_handler(ctx: Context<Settle>) -> Result<()> {
    let market = &mut ctx.accounts.market;
    require!(market.status == MarketStatus::Open, RangeMarketError::AlreadySettled);
    let now = Clock::get()?.unix_timestamp;
    let t = market.expiry_ts;
    require!(now >= t, RangeMarketError::NotExpired);

    let p = verified_price(&ctx.accounts.price_update, &market.pyth_feed_id)?;

    let exact = p.prev_publish_time < t && t <= p.publish_time;
    let fallback = now >= t + SETTLE_FALLBACK_AFTER_SECS
        && p.publish_time >= t
        && p.publish_time <= t + FALLBACK_WINDOW_SECS;
    let accepted = exact || fallback || {
        // Only derive the canonical address when the cheaper rules failed.
        let canonical = ctx.accounts.price_update.key() == push_feed_address(&market.pyth_feed_id);
        let push = canonical && p.publish_time >= t && p.publish_time <= t + PUSH_WINDOW_SECS;
        let rescue = canonical && now >= t + RESCUE_AFTER_SECS && p.publish_time >= t;
        push || rescue
    };
    require!(accepted, RangeMarketError::PriceNotAtExpiry);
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
