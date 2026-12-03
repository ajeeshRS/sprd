//! Every non-collateral function vs dm_reference.py, plus the reference self-checks.
//! Regenerate data with: python3 reference/gen_vectors.py

mod common;

use common::{fp, g, load};
use dm_math::*;

/// |got - expected| <= ABS + REL * |expected|
const ABS: f64 = 1e-10;
const REL: f64 = 1e-10;

fn eval(name: &str, a: &[f64]) -> Option<f64> {
    let v = match name {
        "exp_neg" => fp(a[0]).exp_neg(),
        "sqrt" => fp(a[0]).sqrt(),
        "erf" => erf(fp(a[0])),
        "pdf" => normal_pdf(fp(a[0]), fp(a[1]), fp(a[2])),
        "cdf" => normal_cdf(fp(a[0]), fp(a[1]), fp(a[2])),
        "lam" => lam(fp(a[0]), fp(a[1])),
        "peak" => peak(fp(a[0]), fp(a[1])),
        "min_sigma" => min_sigma(fp(a[0]), fp(a[1])),
        "curve" => curve(fp(a[0]), g(a[1], a[2]), fp(a[3])),
        "payout" => payout(fp(a[0]), g(a[1], a[2]), g(a[3], a[4]), fp(a[5])),
        "range_mu" => range_to_curve(fp(a[0]), fp(a[1]), fp(a[2]), fp(a[3])).mu,
        "range_sigma" => range_to_curve(fp(a[0]), fp(a[1]), fp(a[2]), fp(a[3])).sigma,
        "range_probability" => range_probability(fp(a[0]), fp(a[1]), g(a[2], a[3])),
        _ => return None, // collateral / max_profit live in tests/collateral.rs
    };
    Some(v.to_f64())
}

#[test]
fn matches_reference() {
    let cases = load(|n| n != "collateral" && n != "max_profit");
    assert!(cases.len() > 300, "vectors missing? run reference/gen_vectors.py");

    let mut worst: std::collections::BTreeMap<String, (f64, String)> = Default::default();
    let mut failures = vec![];
    for c in &cases {
        let got = eval(&c.name, &c.args).expect(&c.name);
        let err = (got - c.expected).abs();
        let tol = ABS + REL * c.expected.abs();
        let w = worst.entry(c.name.clone()).or_insert((0.0, String::new()));
        if err > w.0 {
            *w = (err, format!("{:?}", c.args));
        }
        if err > tol {
            failures.push(format!("{}{:?}: got {got}, want {}, err {err:.3e}", c.name, c.args, c.expected));
        }
    }

    println!("worst absolute error per function ({} cases):", cases.len());
    for (name, (err, args)) in &worst {
        println!("  {name:<18} {err:.2e}  at {args}");
    }
    assert!(failures.is_empty(), "{} mismatches:\n{}", failures.len(), failures.join("\n"));
}

// ---- ports of dm_reference._checks() ----

const K: f64 = 100.0;
const B: f64 = 50.0;

#[test]
fn check1_l2_norm_equals_k() {
    let m = g(140.0, 10.0);
    let n = 20_000;
    let (lo, hi) = (140.0 - 120.0, 140.0 + 120.0);
    let dx = fp((hi - lo) / n as f64);
    let mut acc = Fp::ZERO;
    for i in 0..n {
        let y = curve(fp(lo) + dx * Fp::from_int(i), m, fp(K));
        acc += y * y;
    }
    let l2 = (acc * dx).sqrt().to_f64();
    assert!((l2 - K).abs() < 1e-3, "l2 = {l2}");
}

#[test]
fn check2_peak_at_min_width_is_backing() {
    for (k, b) in [(K, B), (1e4, 1e3), (2500.0, 100.0), (1e6, 1e6)] {
        let s = min_sigma(fp(k), fp(b));
        let p = peak(s, fp(k));
        assert!(p <= fp(b), "peak {p:?} above backing {b} for k={k}");
        assert!((p.to_f64() - b).abs() < 1e-9 * b.max(1.0), "peak {} vs {b}", p.to_f64());
    }
}

#[test]
fn check3_noop_trade_pays_exactly_zero() {
    let m = g(140.0, 10.0);
    for x in [0.0, 120.0, 140.0, 150.0, 400.0] {
        assert_eq!(payout(fp(x), m, m, fp(K)), Fp::ZERO);
    }
}

#[test]
fn check5_range_picker_respects_floor() {
    let s_min = min_sigma(fp(K), fp(B));
    let c = range_to_curve(fp(141.0), fp(141.01), fp(K), fp(B));
    assert!(c.sigma >= s_min);
    assert!(peak(c.sigma, fp(K)) <= fp(B));
}

#[test]
fn example_from_reference() {
    // market N(140, 10), user picks $142-$148
    let market = g(140.0, 10.0);
    let user = range_to_curve(fp(142.0), fp(148.0), fp(K), fp(B));
    assert_eq!(user, g(145.0, 3.0));
    let p = range_probability(fp(142.0), fp(148.0), market).to_f64();
    assert!((p - 0.2088).abs() < 1e-3, "{p}");
    for (x, want) in [(130.0, -14.41), (140.0, -12.94), (145.0, 22.40), (150.0, -3.59), (160.0, -3.21)] {
        let got = payout(fp(x), market, user, fp(K)).to_f64();
        assert!((got - want).abs() < 0.006, "payout at {x}: {got} vs {want}");
    }
}
