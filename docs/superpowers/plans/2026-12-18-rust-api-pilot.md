# Rust API Read-Only Pilot Implementation Plan

> **For agentic workers:** implement task-by-task natively in this session. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove a small Axum read API against real nego data and current NestJS responses without touching production traffic.

**Architecture:** A standalone `services/api-rs` crate uses Axum/Tokio and SQLx plain SQL against the existing PostgreSQL database. NestJS remains authoritative; the Rust listener is local-only on port 3001.

**Tech Stack:** Rust stable, Axum, Tokio, SQLx, Serde, Chrono, Tower HTTP, Node comparison scripts, PostgreSQL `cube` + `earthdistance`.

**Spec:** `docs/superpowers/specs/2026-12-18-rust-api-pilot-design.md`

## Global Constraints

- No production deployment, tunnel/client changes, writes, migrations, or Socket.IO work in this pilot.
- Exact public DTO/error compatibility except volatile health latency/uptime/timestamp values.
- Integer paise, existing schema/data, plain SQL, and server-owned behavior remain unchanged.

## Review Focus

- Missing/non-finite/out-of-range coordinates return the same 400 code/message (Task 2 tests).
- Radius clamps to 100–10,000 m and product limit/offset rules match NestJS (Tasks 3–4 tests).
- Discovery uses approved active shops, open-first distance ordering and integer distance/listing counts (Task 3 compatibility script).
- Product filters preserve `shop_count` as text and max-price null behavior (Task 4 compatibility script).

---

### Task 1: Crate and health endpoint

**Files:**
- Create: `services/api-rs/Cargo.toml`, `src/main.rs`, `src/config.rs`, `src/error.rs`, `src/health.rs`, `.env.example`, `.gitignore`
- Test: `services/api-rs/src/health.rs`

- [ ] **Step 1:** Install the stable Rust toolchain with the minimal profile and verify `rustc`/`cargo`.
- [ ] **Step 2:** Add failing unit tests for coordinate/radius/limit validation and health JSON shape.
- [ ] **Step 3:** Implement environment config, `SELECT 1` health, no-store responses, error shape, and an Axum listener on port 3001.
- [ ] **Step 4:** Run `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, and a live health check; commit `feat(api-rs): add Rust health service`.

### Task 2: Discovery and serviceability compatibility

**Files:**
- Create: `services/api-rs/src/discovery.rs`, `services/api-rs/src/shop.rs`

- [ ] **Step 1:** Add failing validation and shop-presentation tests for radius, distance rounding, photo URL, and open/order fields.
- [ ] **Step 2:** Implement `/discovery/shops` and `/discovery/serviceability` with the existing earthdistance SQL and response shapes.
- [ ] **Step 3:** Run unit tests and live far/near/invalid-input comparisons against NestJS; commit `feat(api-rs): add discovery reads`.

### Task 3: Catalog reads

**Files:**
- Create: `services/api-rs/src/catalog.rs`

- [ ] **Step 1:** Add failing category-tree and product limit/offset/filter tests.
- [ ] **Step 2:** Implement `/catalog/categories` and `/catalog/products` with recursive categories, best-price/shop-count subqueries, and text count fields.
- [ ] **Step 3:** Run unit tests and live filtered/unfiltered comparisons; commit `feat(api-rs): add catalog reads`.

### Task 4: Compatibility evidence and go/no-go report

**Files:**
- Create: `services/api-rs/scripts/compare.mjs`, `services/api-rs/README.md`, `docs/RUST_API_PILOT.md`
- Modify: `.opencode/harness-memory/SIM.md`, this plan

- [ ] **Step 1:** Implement the comparison script for health normalization, discovery, serviceability, categories, products, and invalid-input parity.
- [ ] **Step 2:** Run all Rust/Node checks and a repeated-request latency comparison; record binary size and observed limits of the microbenchmark.
- [ ] **Step 3:** Document exact evidence and the next-stage go/no-go criteria; commit `test(api-rs): prove NestJS compatibility` and push the branch.
