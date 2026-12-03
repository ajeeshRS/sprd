# Run from onchain/.  `make help` lists targets.

.PHONY: help test math vectors programs cu build

help:
	@echo "make math      dm-math unit + reference-vector tests"
	@echo "make vectors   regenerate test vectors from reference/dm_reference.py"
	@echo "make cu        build programs for SBF, run LiteSVM flows + CU report (harness/cu-report.md)"
	@echo "make test      math + cu"
	@echo "make build     anchor build (deployable artifacts + IDL)"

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
