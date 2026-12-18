# Rust fixed-COD checkout pilot design

Date: 2026-12-18 · Branch: `release/rust-api-pilot`

## Intent

Evaluate one transactional Rust module safely. Implement fixed-price COD checkout with the current cart's options in a disposable database, without changing NestJS or its database/traffic.

## Goals

- Authenticate customer JWTs and preserve idempotency-key replay/conflict behavior.
- Lock shop/address/listings, validate serviceability and stock, calculate integer-paise totals, and commit all order writes atomically.
- Support recipient snapshots, coupons, tips, slots, scheduling, wallet coverage, payment/order events, inventory movements/reservations, and immediate delivery-job creation where applicable.
- Prove rollback and concurrent-retry correctness in a recreated sandbox.

## Non-goals

- Offer checkout, UPI/CARD, cancellation/refunds, rider transitions, settlement, realtime/push side effects, or production deployment.
- No dual writes, client API-base change, production migration, or current-database test orders.

## Approach

Use one SQLx transaction with `pg_advisory_xact_lock`, `FOR UPDATE`, and consistent error envelopes. Store the complete checkout response in `idempotency_records` and replay it for the same key/body. Reuse current formulas, status values, order-code/OTP formats, and platform config fallbacks. Implement JWT HS256 validation with `sub`, `typ=access`, and `role=CUSTOMER`.

The response includes the normal customer order-detail shape plus plaintext `deliveryCode`. Tests normalize generated IDs/timestamps/codes and verify database invariants.

## Sandbox and verification

`services/api-rs/scripts/sandbox.mjs` recreates `nego_rust_sandbox` and applies existing migrations/seed. `verify-checkout.mjs` issues real JWTs and checks:

- successful COD totals, stock, payment, timeline, reservation, movement, and delivery job
- exact replay and conflicting-body 409
- stock/address/serviceability failures with no partial writes or replay record
- coupon usage, full wallet coverage, slot capacity, scheduling
- two concurrent identical requests creating one order and one stock decrement

Run Rust unit/lint checks and all 13 prior read comparisons in addition to checkout verification. Continue only if every check passes; otherwise fix or stop before any staging proposal.
