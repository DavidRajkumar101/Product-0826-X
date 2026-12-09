# Architecture

## Shape

A **modular monolith**: one NestJS application, feature modules with explicit
boundaries, one PostgreSQL database, and an in-process scheduler for the small
amount of deferred work the pilot needs.

```
apps/web ──HTTP/WS──▶ services/api ──▶ PostgreSQL
   (Vite + React)         (NestJS)         (cube + earthdistance)
     └─ Android shell via Capacitor
```

Clients never own business rules. Price calculation, stock reservation,
transition legality, offer ranking and commission math live in
`packages/domain` and are executed server-side only. The web app (and its
Android build) is a thin, mobile-first UI over the same HTTP + Socket.IO API.

## Modules

| Module | Responsibility |
| --- | --- |
| `auth` | OTP issue/verify, JWT access + refresh rotation, role claims |
| `catalog` | Product master, categories, shop listings, basket quote |
| `discovery` | Nearby shop lookup (earthdistance radius), serviceability |
| `bidding` | Price requests, offer lifecycle, counters, expiry, ranking |
| `orders` | Checkout, atomic inventory reservation, order state machine, codes |
| `delivery` | Job creation, rider assignment, pickup/delivery OTP, location, earnings |
| `ledger` | Commission, rider payout, platform margin, immutable postings |
| `admin` | Dashboard, shop approval, config, order/ledger views |
| `health` | Liveness (`/api/v1/health`) |

## Persistence

No ORM. `services/api` talks to PostgreSQL through the `pg` driver with plain
SQL. Schema changes are versioned `.sql` files in `services/api/migrations/`,
applied in filename order by `services/api/src/scripts/migrate.ts`, which tracks
them in a `schema_migrations` table and is idempotent.

## Geospatial

Windows has no PostGIS, so discovery uses the contrib `cube` + `earthdistance`
extensions. Shops carry `lat`/`lng` columns and a GiST index on
`ll_to_earth(lat, lng)`; radius queries use the `earth_box` + `earth_distance`
pattern:

```sql
ll_to_earth(s.lat, s.lng) <@ earth_box(ll_to_earth($1,$2), $3)
AND earth_distance(ll_to_earth($1,$2), ll_to_earth(s.lat, s.lng)) <= $3
```

`earthdistance` treats the Earth as a perfect sphere; accuracy is ample for a
1 km neighbourhood radius. PostGIS is a documented future upgrade — the query
lives in one place (`discovery.service.ts`) so the swap does not touch business
logic. A haversine helper exists in `packages/domain/geo.ts` for tests and the
offline path.

## Invariants

1. **Money** is integer paise end to end. No floats, no strings in arithmetic.
2. **Idempotency**: mutating endpoints accept `Idempotency-Key`; a repeated key
   returns the first result instead of creating a second order.
3. **Reservation at checkout**: browsing never holds stock. `orders.checkout`
   runs in one transaction: revalidate → lock rows → reserve stock → create
   order + items.
4. **Transitions are server-decided**. `packages/domain/state-machines.ts` is the
   single source of truth; a client request is a *proposal*, rejected if the
   actor/state pair is not permitted.
5. **Offers expire**. Every offer and request carries an expiry; selection and
   checkout revalidate it inside the transaction.
6. **Settlement balances**. On delivery the ledger posts three entries — SHOP
   (items − commission), RIDER (payout) and PLATFORM (remainder). The service
   throws `ledger_imbalance` unless they sum exactly to the order total.

## Asynchrony

The pilot keeps a single process and sweeps expiry in-process
(`bidding.service.sweepExpired()`, 30 s interval). Socket.IO carries realtime
events (`/rt` namespace, rooms per user/role/shop) but events are notifications
of state change, never the source of truth — clients recover by re-querying.

Redis + BullMQ (queues `offer-expiry`, `request-expiry`,
`notification-dispatch`, `settlement-release`) is the documented replacement
when the deployment grows beyond one node; the sweep and the realtime gateway
are the only places that need to change.

## Evolution

Extract a service when one of these is true: independent scaling profile,
independent release cadence with a different team, or a hard isolation
requirement (for example payment tokenisation). Not before.
