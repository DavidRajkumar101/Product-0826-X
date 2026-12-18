# Rust API read-only pilot design

Date: 2026-12-18 · Branch: `release/rust-api-pilot`

## Intent

Evaluate Rust on real nego data with the smallest useful compatibility surface. This is not a full migration and must not interrupt NestJS, the current tunnel, web/Android clients, or PostgreSQL.

## Goals

- Run an Axum/Tokio service on `127.0.0.1:3001` while NestJS remains on `:3000`.
- Match health, public discovery, serviceability, categories, and product-read responses against the same database.
- Reuse existing PostgreSQL schema and `cube`/`earthdistance`; no ORM, migration, or data rewrite.
- Add unit tests and an executable NestJS↔Rust compatibility comparison with documented benchmark evidence.
- Make a measured go/no-go recommendation for the next transactional stage.

## Non-goals

- No authentication, checkout, bids, orders, delivery, payments, wallet, KYC, media upload, support writes, or Socket.IO migration.
- No production deployment, tunnel replacement, dual writes, schema change, or client API-base change.
- No claim that Rust is faster without measurements.

## Approach

Use `axum`, `tokio`, `sqlx` with plain SQL, `serde`, `chrono`, and `tower-http`. Health uses `SELECT 1`. Discovery uses the existing earth-box/distance SQL and shop presentation contract. Categories are assembled into the same parent/child tree. Product queries preserve dynamic filters, count-as-text behavior, limit/offset rules, and `Cache-Control: no-store`.

Configuration is environment-based: `DATABASE_URL`, `PORT` (default 3001), `SHOP_DISCOVERY_RADIUS_M` (default 1000), and `RUST_LOG` (default `info,api_rs=debug`). Errors retain `code`/`message` shapes for invalid coordinates and radii.

## Verification

- `cargo fmt --check`, `cargo clippy -- -D warnings`, and `cargo test`.
- Run NestJS and Rust simultaneously, compare health after normalizing volatile fields, and deep-equal all other pilot responses.
- Include invalid-input parity and far-location/1 km boundary checks.
- Run repeated read-only requests against both services and report median/p95 latency plus memory/binary evidence where practical. Do not infer production superiority from a laptop microbenchmark.

## Cutover rule

Proceed to a transactional Rust stage only if every compatibility check passes and measurements justify the maintenance cost. Otherwise keep the NestJS implementation and use this pilot as profiling evidence.
