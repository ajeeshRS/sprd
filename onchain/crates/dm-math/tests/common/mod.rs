#![allow(dead_code)]

use dm_math::{Fp, Gaussian};

pub struct Case {
    pub name: String,
    pub args: Vec<f64>,
    pub expected: f64,
}

pub fn load(filter: impl Fn(&str) -> bool) -> Vec<Case> {
    let text = include_str!("../data/vectors.csv");
    text.lines()
        .filter(|l| !l.trim().is_empty())
        .map(|l| {
            let mut cols: Vec<&str> = l.split(',').collect();
            let name = cols.remove(0).to_string();
            let nums: Vec<f64> = cols.iter().map(|c| c.parse().unwrap()).collect();
            let (args, expected) = nums.split_at(nums.len() - 1);
            Case { name, args: args.to_vec(), expected: expected[0] }
        })
        .filter(|c| filter(&c.name))
        .collect()
}

pub fn fp(v: f64) -> Fp {
    Fp::from_f64(v)
}

pub fn g(mu: f64, sigma: f64) -> Gaussian {
    Gaussian::new(fp(mu), fp(sigma))
}
