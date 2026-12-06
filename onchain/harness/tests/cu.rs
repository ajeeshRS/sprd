//! End-to-end tests and compute-unit report for range_market, run in LiteSVM
//! against the real SBF builds in target/deploy. Run with `make cu`.
//!
//! - `flows`: create_market + trade work, money moves, guards reject bad trades.
//! - `settle_and_claim`: Pyth settlement rules, claims, creator withdrawal.
//! - `solvent_at_every_outcome`: the vault pays everyone at many settlement prices.
//! - `cu_report`: measures every instruction and dm-math function, writes
//!   harness/cu-report.md.

// Test-only code: LiteSVM's error type is large, and trade() mirrors the instruction's inputs.
#![allow(clippy::result_large_err, clippy::too_many_arguments)]

use std::path::PathBuf;

use anchor_lang::prelude::Pubkey;
use anchor_lang::{AccountDeserialize, InstructionData, ToAccountMetas};
use dm_math::Fp;
use litesvm::types::{FailedTransactionMetadata, TransactionMetadata};
use litesvm::LiteSVM;
use litesvm_token::spl_token::state::Account as TokenAccount;
use litesvm_token::{get_spl_account, spl_token, CreateAssociatedTokenAccount, CreateMint, MintTo};
use range_market::pyth::PYTH_RECEIVER_ID;
use range_market::state::{Market, MarketStatus, Position, MARKET_SEED, POSITION_SEED, VAULT_SEED};
use range_market::{CreateMarketParams, TradeParams};
use solana_address::Address;
use solana_compute_budget_interface::ComputeBudgetInstruction;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer;
use solana_transaction::Transaction;

const DECIMALS: u8 = 6;
/// Pyth feed id the test markets settle against.
const FEED: [u8; 32] = [7; 32];
/// Per-account write limit per block, the ceiling on trades per market per block.
const ACCOUNT_CU_LIMIT: u64 = 12_000_000;
const TX_CU_LIMIT: u32 = 1_400_000;
/// Random trades in the CU report's fuzz section.
const FUZZ_TRADES: u64 = 40;

// ---------- anchor (solana-address 1.x) <-> litesvm (solana-address 2.x) glue ----------

fn addr(p: Pubkey) -> Address {
    Address::new_from_array(p.to_bytes())
}

fn pk(a: &Address) -> Pubkey {
    Pubkey::new_from_array(a.to_bytes())
}

fn ix(program: Pubkey, accounts: impl ToAccountMetas, data: impl InstructionData) -> Instruction {
    Instruction {
        program_id: addr(program),
        accounts: accounts
            .to_account_metas(None)
            .into_iter()
            .map(|m| AccountMeta {
                pubkey: addr(m.pubkey),
                is_signer: m.is_signer,
                is_writable: m.is_writable,
            })
            .collect(),
        data: data.data(),
    }
}

// ---------- environment ----------

struct Env {
    svm: LiteSVM,
    creator: Keypair,
    mint: Address,
    creator_ata: Address,
}

fn so_path(name: &str) -> PathBuf {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(format!("../target/deploy/{name}.so"));
    assert!(p.exists(), "{} missing: run `make cu` (it builds the programs first)", p.display());
    p
}

fn setup() -> Env {
    let mut svm = LiteSVM::new();
    svm.add_program_from_file(addr(range_market::ID), so_path("range_market")).unwrap();
    svm.add_program_from_file(addr(math_bench::ID), so_path("math_bench")).unwrap();

    let creator = Keypair::new();
    svm.airdrop(&creator.pubkey(), 100_000_000_000).unwrap();
    let mint = CreateMint::new(&mut svm, &creator).decimals(DECIMALS).send().unwrap();
    let creator_ata = CreateAssociatedTokenAccount::new(&mut svm, &creator, &mint).send().unwrap();
    MintTo::new(&mut svm, &creator, &mint, &creator_ata, 10_000_000_000).send().unwrap();
    Env { svm, creator, mint, creator_ata }
}

impl Env {
    fn send(&mut self, signers: &[&Keypair], ixs: &[Instruction]) -> Result<TransactionMetadata, FailedTransactionMetadata> {
        let mut all = vec![ComputeBudgetInstruction::set_compute_unit_limit(TX_CU_LIMIT)];
        all.extend_from_slice(ixs);
        let msg = Message::new(&all, Some(&signers[0].pubkey()));
        let tx = Transaction::new(signers, msg, self.svm.latest_blockhash());
        let res = self.svm.send_transaction(tx);
        self.svm.expire_blockhash(); // identical benchmark txs must not dedupe
        res
    }

    /// A funded trader with a token account holding 1,000 tokens.
    fn trader(&mut self) -> (Keypair, Address) {
        let t = Keypair::new();
        self.svm.airdrop(&t.pubkey(), 10_000_000_000).unwrap();
        let ata = CreateAssociatedTokenAccount::new(&mut self.svm, &self.creator, &self.mint)
            .owner(&t.pubkey())
            .send()
            .unwrap();
        MintTo::new(&mut self.svm, &self.creator, &self.mint, &ata, 1_000_000_000).send().unwrap();
        (t, ata)
    }

    fn now(&self) -> i64 {
        self.svm.get_sysvar::<solana_clock::Clock>().unix_timestamp
    }

    fn balance(&self, token_account: &Address) -> u64 {
        get_spl_account::<TokenAccount>(&self.svm, token_account).unwrap().amount
    }

    fn market_pdas(&self, market_id: u64) -> (Pubkey, Pubkey) {
        let creator = pk(&self.creator.pubkey());
        let (market, _) = Pubkey::find_program_address(
            &[MARKET_SEED, creator.as_ref(), &market_id.to_le_bytes()],
            &range_market::ID,
        );
        let (vault, _) = Pubkey::find_program_address(&[VAULT_SEED, market.as_ref()], &range_market::ID);
        (market, vault)
    }

    /// k = 100, b = 50 tokens, starting curve N(140, 10): the dm_reference.py example.
    fn create_market(&mut self, market_id: u64) -> Result<(TransactionMetadata, Pubkey, Pubkey), FailedTransactionMetadata> {
        let (market, vault) = self.market_pdas(market_id);
        let params = CreateMarketParams {
            market_id,
            k: Fp::from_int(100).0,
            b: Fp::from_int(50).0,
            mu: Fp::from_int(140).0,
            sigma: Fp::from_int(10).0,
            expiry_ts: self.now() + 3600,
            pyth_feed_id: FEED,
        };
        let accounts = range_market::accounts::CreateMarket {
            creator: pk(&self.creator.pubkey()),
            market,
            collateral_mint: pk(&self.mint),
            vault,
            creator_token: pk(&self.creator_ata),
            token_program: pk(&spl_token::ID),
            system_program: anchor_lang::system_program::ID,
        };
        let i = ix(range_market::ID, accounts, range_market::instruction::CreateMarket { params });
        let creator = self.creator.insecure_clone();
        let meta = self.send(&[&creator], &[i])?;
        Ok((meta, market, vault))
    }

    fn trade(
        &mut self,
        trader: &Keypair,
        trader_ata: &Address,
        market: Pubkey,
        vault: Pubkey,
        nonce: u64,
        new_mu: f64,
        new_sigma: f64,
        max_collateral: u64,
    ) -> Result<(TransactionMetadata, Pubkey), FailedTransactionMetadata> {
        let owner = pk(&trader.pubkey());
        let (position, _) = Pubkey::find_program_address(
            &[POSITION_SEED, market.as_ref(), owner.as_ref(), &nonce.to_le_bytes()],
            &range_market::ID,
        );
        let accounts = range_market::accounts::Trade {
            trader: owner,
            market,
            position,
            collateral_mint: pk(&self.mint),
            vault,
            trader_token: pk(trader_ata),
            token_program: pk(&spl_token::ID),
            system_program: anchor_lang::system_program::ID,
        };
        let params = TradeParams {
            nonce,
            new_mu: Fp::from_f64(new_mu).0,
            new_sigma: Fp::from_f64(new_sigma).0,
            max_collateral,
        };
        let i = ix(range_market::ID, accounts, range_market::instruction::Trade { params });
        let meta = self.send(&[trader], &[i])?;
        Ok((meta, position))
    }

    fn account<T: AccountDeserialize>(&self, key: Pubkey) -> T {
        let acc = self.svm.get_account(&addr(key)).expect("account missing");
        T::try_deserialize(&mut acc.data.as_slice()).unwrap()
    }

    fn set_clock(&mut self, unix_timestamp: i64) {
        let mut c = self.svm.get_sysvar::<solana_clock::Clock>();
        c.unix_timestamp = unix_timestamp;
        self.svm.set_sysvar(&c);
    }

    /// Plant a Pyth PriceUpdateV2 account, as the Pyth Receiver would after verifying
    /// a Wormhole message. `partial = Some(n)` marks it partially verified with n signatures.
    fn post_price(&mut self, feed: [u8; 32], price: i64, expo: i32, publish: i64, prev: i64, partial: Option<u8>, owner: Pubkey) -> Pubkey {
        self.post_price_at(Pubkey::new_unique(), feed, price, expo, publish, prev, partial, owner)
    }

    /// Same, at a chosen address (e.g. Pyth's canonical push-feed account).
    #[allow(clippy::too_many_arguments)]
    fn post_price_at(&mut self, key: Pubkey, feed: [u8; 32], price: i64, expo: i32, publish: i64, prev: i64, partial: Option<u8>, owner: Pubkey) -> Pubkey {
        let mut d = vec![34, 241, 35, 99, 157, 126, 244, 205]; // sha256("account:PriceUpdateV2")[..8]
        d.extend_from_slice(&[9; 32]); // write_authority
        match partial {
            None => d.push(1),
            Some(n) => d.extend_from_slice(&[0, n]),
        }
        d.extend_from_slice(&feed);
        d.extend_from_slice(&price.to_le_bytes());
        d.extend_from_slice(&1_000u64.to_le_bytes()); // conf
        d.extend_from_slice(&expo.to_le_bytes());
        d.extend_from_slice(&publish.to_le_bytes());
        d.extend_from_slice(&prev.to_le_bytes());
        d.extend_from_slice(&price.to_le_bytes()); // ema_price
        d.extend_from_slice(&1_000u64.to_le_bytes()); // ema_conf
        d.extend_from_slice(&1u64.to_le_bytes()); // posted_slot
        let acc = solana_account::Account { lamports: 10_000_000, data: d, owner: addr(owner), executable: false, rent_epoch: 0 };
        self.svm.set_account(addr(key), acc).unwrap();
        key
    }

    /// Settle at `price` (dollars, sent as a Pyth price with expo -8) using an update
    /// that brackets the expiry exactly.
    fn settle_at(&mut self, market: Pubkey, price: f64) -> Result<TransactionMetadata, FailedTransactionMetadata> {
        let t = self.account::<Market>(market).expiry_ts;
        let pu = self.post_price(FEED, (price * 1e8).round() as i64, -8, t + 1, t - 1, None, PYTH_RECEIVER_ID);
        self.settle(market, pu)
    }

    fn settle(&mut self, market: Pubkey, price_update: Pubkey) -> Result<TransactionMetadata, FailedTransactionMetadata> {
        let i = ix(range_market::ID, range_market::accounts::Settle { market, price_update }, range_market::instruction::Settle {});
        let creator = self.creator.insecure_clone();
        self.send(&[&creator], &[i])
    }

    fn claim(&mut self, owner: &Keypair, owner_ata: &Address, market: Pubkey, vault: Pubkey, position: Pubkey) -> Result<TransactionMetadata, FailedTransactionMetadata> {
        let accounts = range_market::accounts::Claim {
            owner: pk(&owner.pubkey()),
            market,
            position,
            collateral_mint: pk(&self.mint),
            vault,
            owner_token: pk(owner_ata),
            token_program: pk(&spl_token::ID),
        };
        let i = ix(range_market::ID, accounts, range_market::instruction::Claim {});
        self.send(&[owner], &[i])
    }

    fn withdraw_backing(&mut self, market: Pubkey, vault: Pubkey) -> Result<TransactionMetadata, FailedTransactionMetadata> {
        let accounts = range_market::accounts::WithdrawBacking {
            creator: pk(&self.creator.pubkey()),
            market,
            collateral_mint: pk(&self.mint),
            vault,
            creator_token: pk(&self.creator_ata),
            token_program: pk(&spl_token::ID),
        };
        let i = ix(range_market::ID, accounts, range_market::instruction::WithdrawBacking {});
        let creator = self.creator.insecure_clone();
        self.send(&[&creator], &[i])
    }

    fn bench(&mut self, op: math_bench::Op, n: u16) -> Result<u64, String> {
        let i = ix(math_bench::ID, math_bench::accounts::Bench {}, math_bench::instruction::Bench { op, n });
        let creator = self.creator.insecure_clone();
        match self.send(&[&creator], &[i]) {
            Ok(meta) => Ok(program_cu(&meta, math_bench::ID)),
            Err(e) => Err(failure_reason(&e)),
        }
    }
}

/// CU charged to `program` itself (including its CPIs), parsed from the runtime log
/// "Program <id> consumed X of Y compute units". Excludes the compute-budget instruction.
fn program_cu(meta: &TransactionMetadata, program: Pubkey) -> u64 {
    let prefix = format!("Program {program} consumed ");
    meta.logs
        .iter()
        .rev()
        .find_map(|l| l.strip_prefix(&prefix)?.split(' ').next()?.parse().ok())
        .expect("no consumed-CU log line for program")
}

fn failure_reason(e: &FailedTransactionMetadata) -> String {
    e.meta
        .logs
        .iter()
        .find(|l| l.contains("panicked") || l.contains("Error Message") || l.contains("failed"))
        .cloned()
        .unwrap_or_else(|| format!("{:?}", e.err))
}

fn has_error(e: &FailedTransactionMetadata, code: &str) -> bool {
    e.meta.logs.iter().any(|l| l.contains(code))
}

// ---------- tests ----------

#[test]
fn flows() {
    let mut env = setup();
    let before = env.balance(&env.creator_ata.clone());
    let (_, market, vault) = env.create_market(1).expect("create_market");

    // Pool funded with b = 50 tokens.
    assert_eq!(env.balance(&addr(vault)), 50_000_000);
    assert_eq!(env.balance(&env.creator_ata.clone()), before - 50_000_000);
    let m: Market = env.account(market);
    assert_eq!((m.mu, m.sigma), (Fp::from_int(140).0, Fp::from_int(10).0));

    // Trader picks $142-$148 -> N(145, 3).
    let (alice, alice_ata) = env.trader();
    let (_, position) = env
        .trade(&alice, &alice_ata, market, vault, 0, 145.0, 3.0, u64::MAX)
        .unwrap_or_else(|e| panic!("trade failed: {}", failure_reason(&e)));
    let p: Position = env.account(position);
    let m: Market = env.account(market);
    assert_eq!((m.mu, m.sigma, m.trade_count), (Fp::from_int(145).0, Fp::from_int(3).0, 1));
    assert_eq!((p.old_mu, p.new_mu), (Fp::from_int(140).0, Fp::from_int(145).0));
    assert!(p.collateral > 0);
    assert_eq!(env.balance(&addr(vault)), 50_000_000 + p.collateral);
    assert_eq!(env.balance(&alice_ata), 1_000_000_000 - p.collateral);

    // Same nonce again: position PDA already exists.
    assert!(env.trade(&alice, &alice_ata, market, vault, 0, 150.0, 5.0, u64::MAX).is_err());

    // Guards.
    let e = env.trade(&alice, &alice_ata, market, vault, 1, 145.0, 3.0, u64::MAX).unwrap_err();
    assert!(has_error(&e, "NoOpTrade"), "{:?}", e.meta.logs);
    let e = env.trade(&alice, &alice_ata, market, vault, 2, 150.0, 1.0, u64::MAX).unwrap_err();
    assert!(has_error(&e, "SigmaBelowFloor"), "{:?}", e.meta.logs);
    let e = env.trade(&alice, &alice_ata, market, vault, 3, 150.0, 5.0, 1).unwrap_err();
    assert!(has_error(&e, "SlippageExceeded"), "{:?}", e.meta.logs);

    // A second trader moves the curve from Alice's.
    let (bob, bob_ata) = env.trader();
    let (_, bob_pos) = env.trade(&bob, &bob_ata, market, vault, 0, 138.0, 6.0, u64::MAX).unwrap();
    let bp: Position = env.account(bob_pos);
    assert_eq!((bp.old_mu, bp.old_sigma), (Fp::from_int(145).0, Fp::from_int(3).0));
}

/// What `claim` should pay, computed off-chain with the same dm-math code.
fn expected_claim(m: &Market, p: &Position) -> u64 {
    use dm_math::{payout, Gaussian};
    let old = Gaussian::new(Fp(p.old_mu), Fp(p.old_sigma));
    let new = Gaussian::new(Fp(p.new_mu), Fp(p.new_sigma));
    let pnl = payout(Fp(m.outcome), old, new, Fp(m.k)).to_units_floor(m.decimals as u32);
    (p.collateral as i128 + pnl) as u64
}

/// Three traders on one market; returns (market, vault, [(trader, ata, position)]).
fn three_trades(env: &mut Env, market_id: u64) -> (Pubkey, Pubkey, Vec<(Keypair, Address, Pubkey)>) {
    let (_, market, vault) = env.create_market(market_id).expect("create_market");
    let mut out = vec![];
    for (mu, s) in [(145.0, 3.0), (138.0, 6.0), (150.0, 4.0)] {
        let (t, ata) = env.trader();
        let (_, pos) = env.trade(&t, &ata, market, vault, 0, mu, s, u64::MAX).expect("trade");
        out.push((t, ata, pos));
    }
    (market, vault, out)
}

#[test]
fn settle_and_claim() {
    let mut env = setup();
    let (market, vault, traders) = three_trades(&mut env, 1);
    let expiry = env.account::<Market>(market).expiry_ts;

    // Too early.
    let e = env.settle_at(market, 142.35).unwrap_err();
    assert!(has_error(&e, "NotExpired"), "{:?}", e.meta.logs);
    env.set_clock(expiry + 5);

    // Rejected price accounts.
    let (t, rx) = (expiry, PYTH_RECEIVER_ID);
    let cases = [
        (env.post_price([8; 32], 14_235_000_000, -8, t + 1, t - 1, None, rx), "WrongFeed"),
        (env.post_price(FEED, 14_235_000_000, -8, t + 1, t - 1, Some(3), rx), "InsufficientVerification"),
        (env.post_price(FEED, 14_235_000_000, -8, t + 3, t + 1, None, rx), "PriceNotAtExpiry"),
        (env.post_price(FEED, 14_235_000_000, -8, t - 1, t - 3, None, rx), "PriceNotAtExpiry"),
        (env.post_price(FEED, -5, -8, t + 1, t - 1, None, rx), "InvalidPrice"),
        (env.post_price(FEED, 14_235_000_000, -8, t + 1, t - 1, None, Pubkey::new_unique()), "AccountOwnedByWrongProgram"),
    ];
    for (pu, code) in cases {
        let e = env.settle(market, pu).unwrap_err();
        assert!(has_error(&e, code), "expected {code}: {:?}", e.meta.logs);
    }
    // Claims before settlement fail.
    let (a, a_ata, a_pos) = &traders[0];
    let e = env.claim(a, a_ata, market, vault, *a_pos).unwrap_err();
    assert!(has_error(&e, "NotSettled"), "{:?}", e.meta.logs);

    // Partially verified with enough signatures, exact bracket: settles at 142.35.
    let pu = env.post_price(FEED, 14_235_000_000, -8, t + 1, t - 1, Some(5), rx);
    env.settle(market, pu).expect("settle");
    let m: Market = env.account(market);
    assert_eq!(m.status, MarketStatus::Settled);
    assert_eq!(m.outcome, Fp::from_decimal(14_235_000_000, -8).0);
    assert!(env.settle_at(market, 150.0).is_err(), "settled twice");
    let (late, late_ata) = env.trader();
    assert!(env.trade(&late, &late_ata, market, vault, 0, 141.0, 5.0, u64::MAX).is_err(), "traded after settlement");

    // Each claim pays exactly collateral + floor(g(x*) - f(x*)) and closes the position.
    let vault_before = env.balance(&addr(vault));
    let mut paid = 0;
    for (t, ata, pos) in &traders {
        let want = expected_claim(&m, &env.account::<Position>(*pos));
        let before = env.balance(ata);
        env.claim(t, ata, market, vault, *pos).expect("claim");
        assert_eq!(env.balance(ata) - before, want);
        assert!(env.svm.get_account(&addr(*pos)).is_none_or(|a| a.data.is_empty()), "position not closed");
        assert!(env.claim(t, ata, market, vault, *pos).is_err(), "claimed twice");
        paid += want;
    }

    // Creator gets backing + f_first(x*) - f_last(x*); only rounding dust is left.
    let before = env.balance(&env.creator_ata.clone());
    env.withdraw_backing(market, vault).expect("withdraw_backing");
    let creator_got = env.balance(&env.creator_ata.clone()) - before;
    paid += creator_got;
    let e = env.withdraw_backing(market, vault).unwrap_err();
    assert!(has_error(&e, "AlreadyWithdrawn"), "{:?}", e.meta.logs);
    let dust = env.balance(&addr(vault));
    assert_eq!(vault_before - paid, dust);
    assert!(dust <= traders.len() as u64 + 1, "dust {dust} too large");
}

#[test]
fn fallback_settlement_after_grace() {
    let mut env = setup();
    let (_, market, _) = env.create_market(2).expect("create_market");
    let t = env.account::<Market>(market).expiry_ts;
    // No update brackets the expiry (prev_publish_time >= expiry): only the fallback applies.
    let pu = env.post_price(FEED, 15_000_000_000, -8, t + 30, t + 20, None, PYTH_RECEIVER_ID);
    env.set_clock(t + 100);
    let e = env.settle(market, pu).unwrap_err();
    assert!(has_error(&e, "PriceNotAtExpiry"), "{:?}", e.meta.logs);
    env.set_clock(t + range_market::SETTLE_FALLBACK_AFTER_SECS);
    env.settle(market, pu).expect("fallback settle");
    // Outside the fallback window is still rejected (on a fresh market).
    let (_, m2, _) = env.create_market(3).expect("create_market");
    let t2 = env.account::<Market>(m2).expiry_ts;
    env.set_clock(t2 + range_market::SETTLE_FALLBACK_AFTER_SECS);
    let late = env.post_price(FEED, 15_000_000_000, -8, t2 + 61, t2 + 59, None, PYTH_RECEIVER_ID);
    assert!(env.settle(m2, late).is_err());
}

/// Keyless settlement from Pyth's own push-feed account (no Hermes API key).
#[test]
fn push_feed_settlement() {
    let mut env = setup();
    let canonical = range_market::pyth::push_feed_address(&FEED);
    let rx = PYTH_RECEIVER_ID;

    // A push published 30s after expiry settles at once. It does not bracket the
    // expiry (prev_publish_time is after it), so only the push rule can accept it.
    let (_, m, _) = env.create_market(20).expect("create_market");
    let t = env.account::<Market>(m).expiry_ts;
    env.post_price_at(canonical, FEED, 14_235_000_000, -8, t + 30, t + 29, None, rx);
    env.set_clock(t + 35);
    env.settle(m, canonical).expect("push settle");
    let s = env.account::<Market>(m);
    assert_eq!(s.status, MarketStatus::Settled);
    assert_eq!(s.outcome, Fp::from_decimal(14_235_000_000, -8).0);

    let (_, m2, _) = env.create_market(21).expect("create_market");
    let t2 = env.account::<Market>(m2).expiry_ts;
    env.set_clock(t2 + 1);
    // A push from before expiry is rejected.
    env.post_price_at(canonical, FEED, 14_235_000_000, -8, t2 - 5, t2 - 6, None, rx);
    let e = env.settle(m2, canonical).unwrap_err();
    assert!(has_error(&e, "PriceNotAtExpiry"), "{:?}", e.meta.logs);
    // The same in-window timing from any other account is rejected: only Pyth's
    // canonical feed account can use the push rule.
    env.set_clock(t2 + 35);
    let lookalike = env.post_price(FEED, 14_235_000_000, -8, t2 + 30, t2 + 29, None, rx);
    let e = env.settle(m2, lookalike).unwrap_err();
    assert!(has_error(&e, "PriceNotAtExpiry"), "{:?}", e.meta.logs);
    // A push past the window waits for the rescue delay, then settles.
    let late = t2 + range_market::PUSH_WINDOW_SECS + 1;
    env.post_price_at(canonical, FEED, 15_000_000_000, -8, late, late - 1, None, rx);
    env.set_clock(late + 1);
    let e = env.settle(m2, canonical).unwrap_err();
    assert!(has_error(&e, "PriceNotAtExpiry"), "{:?}", e.meta.logs);
    env.set_clock(t2 + range_market::RESCUE_AFTER_SECS);
    env.settle(m2, canonical).expect("rescue settle");
    assert_eq!(env.account::<Market>(m2).outcome, Fp::from_decimal(15_000_000_000, -8).0);
}

/// The vault pays every trader and the creator at many settlement prices,
/// from deep in the tails to dead centre.
#[test]
fn solvent_at_every_outcome() {
    for (i, price) in [60.0, 120.0, 135.0, 140.0, 142.35, 145.0, 147.9, 150.0, 160.0, 230.0].into_iter().enumerate() {
        let mut env = setup();
        let (market, vault, traders) = three_trades(&mut env, 10 + i as u64);
        let t = env.account::<Market>(market).expiry_ts;
        env.set_clock(t + 1);
        env.settle_at(market, price).expect("settle");
        let start = env.balance(&addr(vault));
        for (tr, ata, pos) in &traders {
            env.claim(tr, ata, market, vault, *pos).unwrap_or_else(|e| panic!("claim at {price}: {}", failure_reason(&e)));
        }
        env.withdraw_backing(market, vault).unwrap_or_else(|e| panic!("withdraw at {price}: {}", failure_reason(&e)));
        let dust = env.balance(&addr(vault));
        assert!(dust <= 4, "price {price}: dust {dust} of {start}");
    }
}

#[test]
fn cu_report() {
    use math_bench::Op;
    let mut env = setup();
    let mut out = String::new();

    out += "# Compute-unit report\n\n";
    out += "Generated by `make cu` (LiteSVM, real SBF builds). Do not edit by hand.\n\n";

    // ---- instructions ----
    let (meta, market, vault) = env.create_market(1).expect("create_market");
    let create_cu = program_cu(&meta, range_market::ID);
    let mut rows = vec![("create_market".to_string(), Ok(create_cu))];

    // Each shape trades against a fresh market at N(140, 10), so rows are comparable.
    let (alice, alice_ata) = env.trader();
    let shapes = [
        (145.0, 3.0, "narrow range: N(145,3)"),
        (138.0, 20.0, "wide range: N(138,20)"),
        (160.0, 2.2568, "at sigma floor: N(160,2.26)"),
        (140.0, 2.2568, "same centre, floor width: N(140,2.26)"),
        (140.5, 10.0, "tiny shift: N(140.5,10)"),
        (140.0, 10.3, "tiny widen: N(140,10.3)"),
        (100.0, 2.2568, "far away: N(100,2.26)"),
    ];
    let mut trade_cus = vec![];
    for (i, (mu, s, label)) in shapes.iter().enumerate() {
        let (_, m, v) = env.create_market(100 + i as u64).expect("create_market");
        let r = env
            .trade(&alice, &alice_ata, m, v, 0, *mu, *s, u64::MAX)
            .map(|(meta, _)| program_cu(&meta, range_market::ID))
            .map_err(|e| failure_reason(&e));
        if let Ok(cu) = r {
            trade_cus.push(cu);
        }
        rows.push((format!("trade N(140,10) -> {label}"), r));
    }
    let _ = (market, vault);

    // settle / claim / withdraw_backing on a market with one trade.
    {
        let (_, m, v) = env.create_market(200).expect("create_market");
        let (_, pos) = env.trade(&alice, &alice_ata, m, v, 0, 145.0, 3.0, u64::MAX).expect("trade");
        let t = env.account::<Market>(m).expiry_ts;
        let now = env.now();
        env.set_clock(t + 1);
        let settle = env.settle_at(m, 146.0).map(|x| program_cu(&x, range_market::ID)).map_err(|e| failure_reason(&e));
        let claim = env.claim(&alice, &alice_ata, m, v, pos).map(|x| program_cu(&x, range_market::ID)).map_err(|e| failure_reason(&e));
        let withdraw = env.withdraw_backing(m, v).map(|x| program_cu(&x, range_market::ID)).map_err(|e| failure_reason(&e));
        rows.push(("settle (exact Hermes update)".to_string(), settle));
        rows.push(("claim".to_string(), claim));
        rows.push(("withdraw_backing".to_string(), withdraw));
        env.set_clock(now); // later markets expire relative to the original clock
    }
    {
        let (_, m, _) = env.create_market(201).expect("create_market");
        let t = env.account::<Market>(m).expiry_ts;
        let now = env.now();
        let canonical = range_market::pyth::push_feed_address(&FEED);
        env.post_price_at(canonical, FEED, 14_600_000_000, -8, t + 30, t + 29, None, PYTH_RECEIVER_ID);
        env.set_clock(t + 31);
        let settle = env.settle(m, canonical).map(|x| program_cu(&x, range_market::ID)).map_err(|e| failure_reason(&e));
        rows.push(("settle (keyless push feed)".to_string(), settle));
        env.set_clock(now);
    }

    out += "## Instructions\n\n| instruction | CU |\n|---|---:|\n";
    for (name, r) in &rows {
        match r {
            Ok(cu) => out += &format!("| {name} | {cu} |\n"),
            Err(e) => out += &format!("| {name} | failed: `{}` |\n", e.replace('|', "/")),
        }
    }

    // ---- dm-math functions ----
    const N: u16 = 10;
    let base = env.bench(Op::Noop, 0).expect("noop bench");
    let per_call = |env: &mut Env, op: Op| -> Result<u64, String> {
        let cu = env.bench(op, N)?;
        Ok(cu.saturating_sub(base) / N as u64)
    };
    out += &format!("\n## dm-math on SBF (per call, {N} calls minus empty run)\n\n| function | CU / call |\n|---|---:|\n");
    let mut grid_point = None;
    for (name, op) in [
        ("loop + input setup (included in every row below)", Op::Setup),
        ("Fp * Fp", Op::FpMul),
        ("Fp::mul_up", Op::FpMulUp),
        ("Fp / Fp", Op::FpDiv),
        ("Fp::exp_neg", Op::ExpNeg),
        ("Fp::sqrt", Op::Sqrt),
        ("curve", Op::Curve),
        ("payout", Op::Payout),
        ("min_sigma", Op::MinSigma),
        ("normal_cdf (display only)", Op::NormalCdf),
        ("f - g at one grid point", Op::GridPoint),
    ] {
        match per_call(&mut env, op) {
            Ok(cu) => {
                if op == Op::GridPoint {
                    grid_point = Some(cu);
                }
                out += &format!("| {name} | {cu} |\n");
            }
            Err(e) => out += &format!("| {name} | failed: `{e}` |\n"),
        }
    }
    match env.bench(Op::Collateral, 1) {
        Ok(cu) => out += &format!("| **collateral** (one full call) | **{}** |\n", cu.saturating_sub(base)),
        Err(e) => out += &format!("| **collateral** | failed: `{e}` |\n"),
    }

    if let Some(gp) = grid_point {
        out += "\n## For comparison: naive grid scan (one exp per curve per point)\n\n";
        out += "| grid points | CU for the scan alone | share of 1.4M tx limit |\n|---:|---:|---:|\n";
        for pts in [64u64, 128, 256, 512] {
            let cu = gp * pts;
            out += &format!("| {pts} | {cu} | {:.0}% |\n", 100.0 * cu as f64 / TX_CU_LIMIT as f64);
        }
    }

    // ---- fuzz: random trades, each on a fresh N(140, 10) market ----
    let mut seed: u64 = 0x00c0_ffee_1234_5678;
    let mut rand = move || {
        seed ^= seed >> 12;
        seed ^= seed << 25;
        seed ^= seed >> 27;
        (seed.wrapping_mul(0x2545_f491_4f6c_dd1d) >> 11) as f64 / (1u64 << 53) as f64
    };
    let s_min = dm_math::min_sigma(Fp::from_int(100), Fp::from_int(50)).to_f64() + 1e-6;
    let mut fuzz: Vec<(u64, f64, f64)> = vec![];
    for i in 0..FUZZ_TRADES {
        let (mu, s) = (140.0 + 80.0 * (rand() - 0.5), s_min + 40.0 * rand() * rand());
        let (_, m, v) = env.create_market(1_000 + i).expect("create_market");
        match env.trade(&alice, &alice_ata, m, v, 0, mu, s, u64::MAX) {
            Ok((meta, _)) => fuzz.push((program_cu(&meta, range_market::ID), mu, s)),
            Err(e) => panic!("fuzz trade N(140,10) -> N({mu:.3},{s:.3}) failed: {}", failure_reason(&e)),
        }
    }
    fuzz.sort_by_key(|f| f.0);
    let (worst, wmu, ws) = fuzz[fuzz.len() - 1];
    out += &format!(
        "\n## Fuzz: {} random trades from N(140,10)\n\n| min | median | max |\n|---:|---:|---:|\n| {} | {} | {} |\n\nWorst: N(140,10) -> N({wmu:.2},{ws:.2}).\n",
        fuzz.len(),
        fuzz[0].0,
        fuzz[fuzz.len() / 2].0,
        worst
    );
    trade_cus.push(worst);

    // ---- throughput ----
    if let Some(max_trade) = trade_cus.iter().max() {
        out += &format!(
            "\n## Budget\n\nWorst trade (named shapes and fuzz): **{} CU** ({:.0}% of the 200k default per-instruction limit).\nEvery trade writes the market account, so one market fits **{} trades per block**\nunder the {}M CU per-writable-account limit.\n",
            max_trade,
            100.0 * *max_trade as f64 / 200_000.0,
            ACCOUNT_CU_LIMIT / max_trade,
            ACCOUNT_CU_LIMIT / 1_000_000
        );
    }

    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("cu-report.md");
    std::fs::write(&path, &out).unwrap();
    println!("\n{out}\nwrote {}", path.display());
    assert!(rows.iter().all(|(_, r)| r.is_ok()), "an instruction failed");
    assert!(trade_cus.iter().all(|&cu| cu < 200_000), "a trade exceeds the 200k default CU limit");
}
