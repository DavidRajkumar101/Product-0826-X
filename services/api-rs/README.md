# nego Rust read-only API pilot

Axum + SQLx implementation of the public read paths currently served by NestJS. It uses the same PostgreSQL database and `cube`/`earthdistance`, with no migration or production cutover.

## Scope

- `GET /api/v1/health`
- `GET /api/v1/discovery/shops`
- `GET /api/v1/discovery/serviceability`
- `GET /api/v1/catalog/categories`
- `GET /api/v1/catalog/products`

No auth, writes, checkout, orders, payments, wallet, KYC, media upload, or Socket.IO migration is included.

## Run

Prerequisites: stable Rust, nego PostgreSQL on `localhost:5433`, and NestJS on `:3000` for comparisons.

```powershell
$env:DATABASE_URL = "postgres://nego:nego@127.0.0.1:5433/nego"
$env:PORT = "3001"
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
cargo build --release
```

`compare.mjs` checks health after removing volatile fields, nearby/far discovery, invalid coordinates/radius/limit, serviceability, categories, filtered/offset products, and `Cache-Control: no-store`.

`benchmark.mjs` alternates requests against the optimized Rust binary and NestJS on the same host. It is a laptop smoke benchmark, not a production capacity test.
