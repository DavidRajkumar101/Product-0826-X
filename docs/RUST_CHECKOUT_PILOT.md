# Rust fixed-COD checkout pilot — verification

Date: 2026-12-18 · Branch: `release/rust-api-pilot`

## Scope

`services/api-rs` now includes authenticated fixed-price COD checkout with idempotency, recipient/address snapshots, coupons, tips, slots, scheduling, wallet coverage, payment/order events, inventory reservations/movements, and delivery-job creation. Offer/UPI/CARD checkout, settlement, realtime/push side effects, and production deployment remain outside scope. The current database and deployed NestJS/tunnel are unchanged.

## Verification evidence

- `cargo fmt --check` — pass
- `cargo clippy -- -D warnings` — pass
- `cargo test` — **12/12 pass**
- Prior public read comparisons — **13/13 pass** on the optimized binary
- Direct NestJS↔Rust COD response comparison — **pass**, after normalizing generated order/event IDs, timestamps, and delivery codes
- Sandbox checkout matrix — **12/12 pass**:
  - invalid JWT rejected
  - COD order/items/events/stock/payment/delivery artifacts committed
  - same key/body replays without a second stock delta
  - conflicting body returns 409 without another order
  - insufficient stock rolls back completely
  - foreign address rejected before reservation
  - unserviceable address rejected before reservation
  - coupon discount and used_count are atomic
  - full wallet coverage debits exactly once and marks paid
  - slot requirement/capacity enforced
  - scheduled order creates no early delivery job
  - concurrent identical requests create one order and one stock decrement

`node scripts/sandbox.mjs` recreates `nego_rust_sandbox` and applies all 19 migrations plus seed. No production data is used.

## Optimized artifact

Release binary: **3,251,200 bytes**, SHA-256 `F28534A6560813CB69111BBCF1D6A5957937953985E8A6994967DC276B9EDF7C`.

## Decision

The module proves transactional correctness in a disposable environment and justifies a **staging-only concurrency/load evaluation**. It does not justify production cutover. Before further migration:

1. Run concurrent checkout/load tests with p95/p99 latency and memory measurements.
2. Test rollback under process termination and database failure, not only validation errors.
3. Add realtime/push compatibility and remaining order lifecycle tests in separate stages.
4. Keep the NestJS rollback path and do not dual-write.
