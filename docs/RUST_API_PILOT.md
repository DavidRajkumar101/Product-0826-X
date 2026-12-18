# Rust API pilot — evidence and next decision

Date: 2026-12-18 · Branch: `release/rust-api-pilot`

## Delivered

A standalone Axum/Tokio/SQLx crate in `services/api-rs` runs on `127.0.0.1:3001` alongside the authoritative NestJS service on `:3000`. It reuses the existing PostgreSQL schema and earthdistance queries. No production traffic, client configuration, migration, write path, or Socket.IO behavior changed.

Implemented public reads:

- health
- nearby shops and serviceability
- categories
- filtered/paginated products

## Verification

- `cargo fmt --check` — pass
- `cargo clippy -- -D warnings` — pass
- `cargo test` — **7/7 pass**
- `node scripts/compare.mjs` — **13/13 response comparisons pass**, including error envelopes, invalid coordinates, non-numeric radius/limit, far locations, filters, offsets, and `Cache-Control: no-store`
- Final optimized binary also passes all 13 comparisons

## Laptop benchmark

100 alternating requests per service per endpoint after 10 warm-ups, using the optimized Rust binary and production NestJS build on the same Windows host:

| Endpoint | NestJS median / p95 | Rust median / p95 |
| --- | --- | --- |
| Discovery nearby shops | 7.51 / 11.28 ms | 4.81 / 6.68 ms |
| Catalog products | 8.85 / 14.23 ms | 6.96 / 9.37 ms |

The release binary is **2,349,056 bytes**, SHA-256 `654D52130BC36B62017D521C7180CC0EC73D5AAAF9C61AF2BDD6A4FDF2F414FF`.

These results show lower median/p95 latency in this local read-only test. They do not prove production capacity, memory efficiency, or performance under concurrency. No production inference should be drawn from the laptop result alone.

## Decision

The pilot justifies evaluating **one transactional module on a staging environment**, not a full rewrite or immediate production migration. The next stage must have:

1. A disposable PostgreSQL sandbox and rollback fixtures.
2. Contract tests for row locking, idempotent replay, stock reservation, order transitions, and settlement totals.
3. Concurrent load tests with p95/p99 latency and memory measurements.
4. A feature flag and an immediate NestJS rollback path with no dual writes.

Do not start KYC or payment migration first. If staging does not show a material benefit beyond this read-only smoke test, keep NestJS and optimize database indexes, pooling, caching, and realtime scaling instead.
