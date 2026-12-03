//! Tests for `collateral` (and `max_profit`, which calls it). The key property:
//! collateral is never below the true worst-case loss, at any outcome.
//!
//!     cargo test -p dm-math --test collateral -- --nocapture

mod common;

use common::{fp, g, load};
use dm_math::*;

/// The reference's 4,000-point grid + refine is very close to the true max.
/// Ours may be coarser but must never come in *under* it by more than rounding,
/// and should not overcharge by more than this.
const MAX_OVERCHARGE: f64 = 1e-3;
const UNDER_TOL: f64 = 1e-9;

#[test]
fn matches_reference() {
    let cases = load(|n| n == "collateral" || n == "max_profit");
    assert!(!cases.is_empty());
    for c in &cases {
        let a = &c.args;
        let (old, new, k) = (g(a[0], a[1]), g(a[2], a[3]), fp(a[4]));
        let got = match c.name.as_str() {
            "collateral" => collateral(old, new, k),
            _ => max_profit(old, new, k),
        }
        .to_f64();
        println!("{}{:?}: got {got:.9}, reference {:.9}", c.name, a, c.expected);
        assert!(got >= c.expected - UNDER_TOL, "under-collateralised: {got} < {}", c.expected);
        assert!(got <= c.expected + MAX_OVERCHARGE * c.expected.max(1.0), "overcharge: {got} vs {}", c.expected);
    }
}

#[test]
fn noop_trade_is_zero() {
    let m = g(140.0, 10.0);
    assert_eq!(collateral(m, m, fp(100.0)), Fp::ZERO);
}

/// Reference check 4: collateral covers the realised loss at every outcome.
/// Run entirely in fixed point, so it checks the on-chain arithmetic itself.
#[test]
fn covers_every_realised_loss() {
    let k = fp(100.0);
    let market = g(140.0, 10.0);
    let s_min = min_sigma(k, fp(50.0)).to_f64();
    let trades = [g(145.0, 5.0), g(130.0, 3.0), g(140.0, 20.0), g(160.0, s_min.max(2.0)), g(140.0, s_min)];
    for new in trades {
        let c = collateral(market, new, k);
        for i in 0..=4000 {
            let x = fp(80.0) + fp(0.03) * Fp::from_int(i);
            let loss = -payout(x, market, new, k);
            assert!(loss <= c, "trade {new:?}: loss {loss:?} at x={} exceeds collateral {c:?}", x.to_f64());
        }
    }
}

/// 300 random trades (fixed seed): collateral covers the loss at every outcome
/// on a dense sweep, and never exceeds the old curve's peak.
#[test]
fn random_trades_are_always_covered() {
    let mut seed: u64 = 0x5eed_1234_abcd_9876;
    let mut rand = move || {
        // xorshift64*
        seed ^= seed >> 12;
        seed ^= seed << 25;
        seed ^= seed >> 27;
        (seed.wrapping_mul(0x2545_f491_4f6c_dd1d) >> 11) as f64 / (1u64 << 53) as f64
    };
    let (k, b) = (fp(100.0), fp(50.0));
    let s_min = min_sigma(k, b).to_f64();
    for _ in 0..300 {
        let old = g(100.0 + 80.0 * rand(), s_min + 40.0 * rand() * rand());
        let new = g(100.0 + 80.0 * rand(), s_min + 40.0 * rand() * rand());
        let c = collateral(old, new, k);
        assert!(c <= peak(old.sigma, k) + Fp(16), "collateral above peak_f");
        let span = 10.0 * old.sigma.to_f64().max(new.sigma.to_f64());
        let lo = old.mu.to_f64().min(new.mu.to_f64()) - span;
        let hi = old.mu.to_f64().max(new.mu.to_f64()) + span;
        for i in 0..=3000 {
            let x = fp(lo + (hi - lo) * i as f64 / 3000.0);
            let loss = -payout(x, old, new, k);
            assert!(loss <= c, "{old:?} -> {new:?}: loss {} > collateral {}", loss.to_f64(), c.to_f64());
        }
    }
}
