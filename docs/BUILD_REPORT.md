# nego — build report

Status: **functional local build, end-to-end verified**. Product name is **nego**
(formerly "Pakkam"); the full rename (code, packages, database, folders, brand)
is applied throughout.

## What exists

- **`packages/domain`** — pure TypeScript business rules: integer-paise money,
  haversine geo, landed-cost (`computeLandedCost`, `percentOf`), offer ranking
  (weighted price/distance/rating/eta), order + delivery state machines, and
  bidding validation. 14 vitest tests pass with no database.
- **`services/api`** — NestJS modular monolith. OTP auth (dev mode), catalogue,
  discovery, bidding, checkout with atomic stock reservation, order lifecycle +
  codes, delivery lifecycle + OTP, ledger settlement, admin dashboard, health.
  Schema is `migrations/001_init.sql`, applied by a `schema_migrations` runner.
- **`apps/web`** — mobile-first React (Vite) PWA hosting all four surfaces
  (customer storefront, merchant counter, rider runs, city ops) against the same
  API + Socket.IO. Also packaged as an **Android APK** via Capacitor.
- **`infrastructure/docker/compose.yaml`** — reproducible Postgres 17 with
  `cube` + `earthdistance` + `pgcrypto` extensions.

## Verified

- **`npm test -w @nego/domain`** — 14 unit checks.
- **`npm run verify`** — 81 end-to-end checks against a freshly migrated and
  seeded database (`VERIFY OK`). Covers: OTP auth for all roles (wrong OTP, role
  mismatch, guards), discovery radius/ordering/serviceability, catalogue search,
  bidding (realtime event, idempotent replay, accept-at-target vs counter,
  ranking, selection, landed-cost arithmetic), checkout (idempotency replay +
  conflicting-body 409), merchant lifecycle incl. illegal skip, code-reveal
  permissions, rider accept/pickup/start/deliver, tracking, completion, COD
  paid, timeline, ledger balance, rider earnings, admin dashboard, fixed-price
  checkout, stock reserve/restore on cancel, **UPI stub + demo pay**, token
  rotation.
- Manual browser pass of the customer → merchant → rider loop (place a COD
  order, accept/pack/ready, rider pickup OTP → delivery OTP → payout).

## Key decisions

| Topic | Decision |
| --- | --- |
| Backend | NestJS modular monolith + PostgreSQL, no ORM |
| DB access | `pg` + plain SQL migrations (`schema_migrations`) |
| Geo | `cube` + `earthdistance` GiST index (PostGIS unavailable on Windows) |
| Money | integer paise everywhere |
| Scheduler | in-process 30 s expiry sweep (Redis/BullMQ documented replacement) |
| OTP | dev mode `123456`; real SMS provider is a stub |
| Payments | COD → `CONFIRMED`; UPI → `AWAITING_PAYMENT` + demo pay endpoint |
| Settlement | 3 ledger rows at delivery (SHOP/RIDER/PLATFORM), must sum to total |
| Frontend | one React PWA for all roles + Capacitor Android shell |

## Known gaps / follow-ups

- **PostGIS** — swap the single discovery query for `ST_DWithin` on Linux.
- **Redis + BullMQ** — move expiry sweep, rate limits, notification dispatch off
  the single process before multi-node.
- **Real SMS / UPI / maps / OSRM** — all stubbed: OTP dev code, demo pay button,
  a static map stub, straight-line distance instead of routed ETA.
- **Realtime** — Socket.IO rooms work; admin/city-op tooling is read-mostly.
- **Android** — debug-signed APK for local install; release signing + icon set
  are packaging follow-ups. Physical devices need the host's LAN address set in
  **You → Connection**.

## Run it

```bash
npm install
npm run db:migrate -w @nego/api && npm run db:seed -w @nego/api
npm run dev:api                    # http://localhost:3000/api/v1
npm run dev -w @nego/web           # http://localhost:5173
```

Demo accounts (OTP `123456`): customer `+919000000001`; merchants
`+919000000011/12/13`; riders `+919000000021/22`; admin `+919000000000`.
