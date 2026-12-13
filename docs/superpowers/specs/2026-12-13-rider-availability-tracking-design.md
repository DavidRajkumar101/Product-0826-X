# Release 4 — Rider availability & full-journey tracking (design)

**Date:** 2026-12-13 · **Status:** approved by product owner in conversation (decisions below)

## Intent
Customers ordering from a shop should see how many riders are free near that shop, and once a rider accepts the job they should be able to follow the rider's whole journey (to shop → pickup → to customer). Shop owners should see the same live pin on their own orders. A home-page "Nearby riders" browse list (coarse) completes the visibility story.

## Approved decisions
- "Available rider" = `is_online` + `kyc_status='APPROVED'` + has current location + **no active delivery job** (`ACCEPTED`, `HEADING_TO_SHOP`, `ARRIVED_AT_SHOP`, `PICKED_UP`, `HEADING_TO_CUSTOMER`, `ARRIVED_AT_CUSTOMER` count as busy).
- Radius around the shop: **2000 m default** (`RIDER_DISCOVERY_RADIUS_M`), request-clamped to 100–10 000 m.
- Merchant owner of the order **also sees the live rider pin** (same order-participant rule as the customer).
- Home-page "Nearby riders" browse list: **yes**, coarse only.

## Privacy model (unchanged in principle, extended in scope)
Exact rider coordinates are visible only to participants of an order whose job has an accepted rider — now for **all post-acceptance job statuses** (previously only `PICKED_UP` and later), and to both customer and shop owner. Everyone else gets counts or coarse bands only:
- Count endpoints return numbers only.
- Browse list returns distance rounded **down to 500 m bands**, never `lat/lng`.
- Before a rider accepts, tracking returns no coordinates.

## API
- `GET /discovery/riders/count?shopId=&radiusM=` — roles CUSTOMER, MERCHANT → `{ shopId, radiusM, onlineCount, availableCount }`. `onlineCount` = approved+located+online riders in radius (busy included); `availableCount` = those without an active job. 404 unknown shop, 400 invalid params.
- `GET /discovery/riders?lat=&lng=&radiusM=&limit=` — roles CUSTOMER, MERCHANT → `{ center, radiusM, distanceKind: "straight_line", items: [{ displayName, vehicleType, rating, ratingCount, busy, lastLocationAt, distanceBandM }] }`. No coordinates, no user ids.
- `GET /orders/:id/tracking` — method-level roles widened to CUSTOMER, MERCHANT, RIDER, ADMIN (ownership still enforced inside `orderDetail`); rider `lat/lng` exposed when `canSeeRiderLiveLocation(job.status)`; response gains `jobStatus`.
- `POST /riders/location` — `rider.location.updated` now emitted to **customer and shop** when the active job status is a live-tracking status (previously customer-only, customer-bound leg only).

## Domain
`packages/domain` gains the single source of truth:
- `LIVE_TRACKING_JOB_STATUSES` + `canSeeRiderLiveLocation(status)` — used by HTTP tracking and the socket emit.
- `BUSY_DELIVERY_STATUSES` + `isRiderBusyStatus(status)` — used by availability count/list.

## Schema
Migration `013_rider_geo_index.sql`: partial GiST index on `rider_profiles (ll_to_earth(current_lat, current_lng)) WHERE current_lat IS NOT NULL AND current_lng IS NOT NULL`.

## Web
- Home: "Nearby riders" section (signed-in only) — name, vehicle, rating, Available/On a delivery badge, distance band.
- Cart checkout: "🛵 N riders available near this shop" pill via the count endpoint.
- Order detail (customer + merchant): rider pin on the map from acceptance onward; leg label per job status (On the way to shop → At shop → Picked up → On the way to you → Arrived); availability badge before a rider is assigned.
- Merchant dashboard: "Riders nearby" count card for the merchant's shop.
- Accessibility: 390 px no-overflow, 44 px touch targets.

## Verification
- Domain unit tests for the two rules.
- `verify.mjs` additions: count auth (401 anonymous), count correctness/radius clamp/unknown shop; list has no coordinate fields and only online+approved riders with busy flags; tracking visibility matrix (pin visible for `HEADING_TO_SHOP`…, hidden pre-acceptance, merchant owner allowed, foreign customer 403); `rider.location.updated` fires on the shop-bound leg.
- 390 px browser check; public E2E through the tunnel.

## Release
Migrate live, restart API, build + `wrangler deploy`, public checks, APK rebuild + GitHub release, `docs/HANDOFF.md` evidence, commit + push.

**Branching decision (product owner, 2026-12-13):** all Release 4 work is committed on a **new branch** `release/rider-availability-tracking` and pushed there — `master` is not advanced until the release is verified end to end. APK/GitHub-release publishing still happens from the branch tip.
