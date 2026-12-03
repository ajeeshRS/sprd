//! Benchmark-only program. Runs one dm-math function `n` times so the harness
//! can read its compute-unit cost on the real SBF VM. Never deployed.
//!
//! Per-call cost = (CU at n = N) - (CU at n = 0), divided by N. Subtracting the
//! n = 0 run removes Anchor's dispatch overhead.

use anchor_lang::prelude::*;
use core::hint::black_box;
use dm_math::{collateral, curve, min_sigma, normal_cdf, payout, Fp, Gaussian};

declare_id!("5YMeZyPeQiqR9GvDFm4e62WdQGrkJHkgPFf3uRWxcJiR");

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum Op {
    /// Nothing: Anchor dispatch overhead only.
    Noop,
    /// Just builds the per-iteration input x(i): the loop overhead in every row.
    Setup,
    /// Primitive Fp operations, to see where the time goes.
    FpMul,
    FpMulUp,
    FpDiv,
    ExpNeg,
    Sqrt,
    Curve,
    Payout,
    MinSigma,
    NormalCdf,
    /// One evaluation of f - g: the inner step of a collateral grid scan.
    GridPoint,
    /// The full dm_math::collateral (n ignored, runs once).
    Collateral,
}

#[program]
pub mod math_bench {
    use super::*;

    pub fn bench(_ctx: Context<Bench>, op: Op, n: u16) -> Result<()> {
        let k = Fp::from_int(100);
        let old = Gaussian::new(Fp::from_int(140), Fp::from_int(10));
        let new = Gaussian::new(Fp::from_int(145), Fp::from_int(3));
        // Inputs vary per iteration and pass through black_box so the
        // compiler cannot hoist or fold the work away.
        let x = |i: u16| black_box(Fp::from_int(120) + Fp::from_ratio(i as i128, 4));

        match op {
            Op::Noop => {}
            Op::Setup => (0..n).for_each(|i| {
                black_box(x(i));
            }),
            Op::FpMul => (0..n).for_each(|i| {
                black_box(black_box(x(i)) * black_box(k));
            }),
            Op::FpMulUp => (0..n).for_each(|i| {
                black_box(black_box(x(i)).mul_up(black_box(k)));
            }),
            Op::FpDiv => (0..n).for_each(|i| {
                black_box(black_box(x(i)) / black_box(k));
            }),
            Op::ExpNeg => (0..n).for_each(|i| {
                black_box(Fp::from_ratio(i as i128 % 40, 3).exp_neg());
            }),
            Op::Sqrt => (0..n).for_each(|i| {
                black_box(x(i).sqrt());
            }),
            Op::Curve => (0..n).for_each(|i| {
                black_box(curve(x(i), black_box(old), k));
            }),
            Op::Payout => (0..n).for_each(|i| {
                black_box(payout(x(i), black_box(old), black_box(new), k));
            }),
            Op::MinSigma => (0..n).for_each(|i| {
                black_box(min_sigma(black_box(k + Fp(i as i128)), Fp::from_int(50)));
            }),
            Op::NormalCdf => (0..n).for_each(|i| {
                black_box(normal_cdf(x(i), black_box(old.mu), old.sigma));
            }),
            Op::GridPoint => (0..n).for_each(|i| {
                black_box(curve(x(i), black_box(old), k) - curve(x(i), black_box(new), k));
            }),
            Op::Collateral => {
                black_box(collateral(black_box(old), black_box(new), k));
            }
        }
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Bench {}
