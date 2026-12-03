//! Fixed-point math for a Gaussian distribution market on Solana.
//!
//! Ground truth: `reference/dm_reference.py`. Every function here is checked
//! against vectors generated from it (`reference/gen_vectors.py`).
//!
//! Numbers are `Fp`: binary fixed point, value = raw / 2^40 (see `fp.rs` for why).
//! No floats in this crate outside the `f64` feature (tests and tooling only).

pub mod fp;
pub mod gauss;
pub mod market;

pub use fp::Fp;
pub use gauss::{erf, normal_cdf, normal_pdf};
pub use market::{
    collateral, curve, lam, max_profit, min_sigma, payout, peak, range_probability,
    range_to_curve, Gaussian,
};
