# Rust Fixed-COD Checkout Pilot Implementation Plan

> **For agentic workers:** implement task-by-task natively in this session. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Prove one transactional Rust checkout module against a disposable database with no production changes.

**Architecture:** Add authenticated `POST /orders/checkout` to `services/api-rs`. A single SQLx transaction handles idempotency, validation, stock, order artifacts, wallet/coupons, and delivery jobs; Node scripts recreate a sandbox and assert response/database behavior.

**Tech Stack:** Rust, Axum, SQLx, PostgreSQL advisory locks, `jsonwebtoken`, `scrypt`, Node `pg`, existing migrations/seed.

**Spec:** `docs/superpowers/specs/2026-12-18-rust-checkout-pilot-design.md`

## Global Constraints

- Fixed-price COD only; no offers, UPI/CARD, realtime/push, deployment, or current-database writes.
- Integer paise, existing DTO/status values, server-decided transitions, plain SQL, and atomic rollback.
- Full current-cart options: recipient, coupon, tip, slot, schedule, wallet coverage.

## Review Focus

- Same key/body replays the first response; different body returns 409 without another order or replay row (Tasks 2 and 4).
- Invalid/foreign/far addresses and stock failures leave no order, stock delta, or idempotency residue (Task 3 tests).
- Concurrent identical requests produce one order and one stock decrement (Task 4 concurrency test).
- Coupons, wallet, slots and schedules preserve counts/capacity and do not create delivery jobs early (Task 3 tests).

---

### Task 1: Disposable sandbox and auth

**Files:**
- Create: `services/api-rs/scripts/sandbox.mjs`, `services/api-rs/src/auth.rs`
- Modify: `services/api-rs/Cargo.toml`, `src/config.rs`, `src/error.rs`

- [x] **Step 1:** Add a script to recreate `nego_rust_sandbox` using existing migrations/seed; never default to the current database.
- [x] **Step 2:** Add failing JWT validation tests for valid access, wrong role/type/signature/expiry.
- [x] **Step 3:** Implement HS256 access-token validation and `CUSTOMER` extraction, then test auth failures.
- [x] **Step 4:** Run unit tests and sandbox setup; commit `feat(api-rs): add sandbox and customer auth`.

### Task 2: Idempotency and checkout transaction

**Files:**
- Create: `services/api-rs/src/idempotency.rs`, `services/api-rs/src/orders.rs`, `services/api-rs/src/money.rs`
- Modify: `services/api-rs/src/main.rs`, `src/error.rs`

- [x] **Step 1:** Add failing stable-stringify, landed-cost, tip, coupon and scheduling tests.
- [x] **Step 2:** Implement stable request fingerprints, advisory locking, replay response storage/conflicts, and COD transaction/response shape.
- [x] **Step 3:** Run unit tests and happy-path/replay/conflict checks; commit `feat(api-rs): add fixed COD checkout`.

### Task 3: Cart options and failure invariants

**Files:**
- Modify: `services/api-rs/src/orders.rs`, `src/money.rs`

- [x] **Step 1:** Add failing coupon, wallet, slot and schedule tests.
- [x] **Step 2:** Implement recipient/coupon/tip/slot/schedule/wallet behavior and complete payment/delivery artifacts.
- [x] **Step 3:** Verify every failure leaves stock/order/idempotency untouched; commit `feat(api-rs): preserve checkout options`.

### Task 4: End-to-end verification and decision report

**Files:**
- Create: `services/api-rs/scripts/verify-checkout.mjs`, `docs/RUST_CHECKOUT_PILOT.md`
- Modify: `.opencode/harness-memory/SIM.md`, this plan

- [x] **Step 1:** Implement the full sandbox matrix, including concurrent identical requests and database invariants.
- [x] **Step 2:** Run Rust tests/lints, all prior read comparisons, and checkout verification against the optimized binary.
- [x] **Step 3:** Record exact evidence and whether transactional migration should continue; commit `test(api-rs): verify COD checkout` and push.
