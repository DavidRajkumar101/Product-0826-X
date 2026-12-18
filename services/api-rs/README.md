# nego Rust read-only API pilot

Axum + SQLx implementation of the public read paths currently served by NestJS. It uses the same PostgreSQL database and `cube`/`earthdistance`, with no migration or production cutover.

## Scope

- `GET /api/v1/health`
- `GET /api/v1/discovery/shops`
- `GET /api/v1/discovery/serviceability`
- `GET /api/v1/catalog/categories`
- `GET /api/v1/catalog/products`
- `POST /api/v1/orders/checkout` (fixed-price COD, sandbox only)

No offer/UPI/CARD checkout, settlement, realtime/push, or production cutover is included.

## Run

Prerequisites: stable Rust, nego PostgreSQL on `localhost:5433`, and NestJS on `:3000` for comparisons.

```powershell
$env:DATABASE_URL = "postgres://nego:nego@127.0.0.1:5433/nego"
$env:PORT = "3001"
$env:JWT_SECRET = "dev-only-change-me"
$env:RUST_LOG = "info,api_rs=debug"
cargo run
```

The listener is loopback-only (`127.0.0.1:3001`). Keep NestJS on `:3000`; do not point deployed clients at this pilot.

## Verify

```powershell
cargo fmt --check
cargo clippy -- -D warnings
cargo test
node scripts/compare.mjs
node scripts/benchmark.mjs
node scripts/sandbox.mjs
node scripts/verify-checkout.mjs
node scripts/compare-checkout.mjs
cargo build --release
```

`compare.mjs` checks health after removing volatile fields, nearby/far discovery, invalid coordinates/radius/limit, serviceability, categories, filtered/offset products, and `Cache-Control: no-store`.

For transactional verification, `sandbox.mjs` recreates only `nego_rust_sandbox`. Start Rust on 3001 and, for a direct response comparison, start NestJS with the same sandbox on 3002. `verify-checkout.mjs` proves rollback/replay/options/concurrency; `compare-checkout.mjs` compares COD responses after generated-field normalization.

`benchmark.mjs` alternates requests against the optimized Rust binary and NestJS on the same host. It is a laptop smoke benchmark, not a production capacity test.
