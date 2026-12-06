# Run from onchain/.  `make help` lists targets.

.PHONY: help test math vectors programs cu build deploy-devnet

help:
	@echo "make math      dm-math unit + reference-vector tests"
	@echo "make vectors   regenerate test vectors from reference/dm_reference.py"
	@echo "make cu        build programs for SBF, run LiteSVM flows + CU report (harness/cu-report.md)"
	@echo "make test      math + cu"
	@echo "make build     anchor build (deployable artifacts + IDL)"
	@echo "make deploy-devnet  build + deploy range_market to devnet (IDL stays local: web reads target/idl)"

math:
	cargo test -p dm-math

vectors:
	python3 ../reference/gen_vectors.py

programs:
	cargo build-sbf --manifest-path programs/range_market/Cargo.toml
	cargo build-sbf --manifest-path programs/math_bench/Cargo.toml

cu: programs
	cargo test -p cu-harness -- --nocapture --test-threads=1

test: math cu

build:
	anchor build

# Devnet runs Agave 4.5 and only accepts sBPF v3 (Anchor 1.2's default build).
# Deploy through Anchor: the local solana CLI 3.1.14 can't parse v3 ELFs.
# --no-idl: Anchor's IDL upload hangs on an npm prompt; web/keeper read target/idl copies.
deploy-devnet:
	anchor build -p range_market
	anchor deploy -p range_market --provider.cluster devnet --no-idl
