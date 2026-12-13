# Release 4 — Rider availability & full-journey tracking — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Customers/merchants see free-rider counts near a shop and a coarse nearby-riders list; order tracking exposes the rider's live pin for the whole post-acceptance journey to both customer and shop owner.

**Architecture:** One domain rule module owns rider-visibility statuses; discovery module gains two earthdistance endpoints mirroring `nearby()`; `orders.tracking` + `delivery.updateLocation` consume the domain rule; web adds a Home section, a Cart checkout pill, order-detail leg labels/pin, and a Merchant dashboard card.

**Tech Stack:** TypeScript · NestJS + plain SQL (`pg`, cube/earthdistance) · vitest (domain) + node test runner (api specs) + `scripts/verify.mjs` E2E · React/Vite web · Capacitor Android.

**Spec:** `docs/superpowers/specs/2026-12-13-rider-availability-tracking-design.md`

## Global Constraints
- Money integer paise; timestamps UTC; server-decided transitions via `packages/domain/state-machines.ts`.
- No ORM; new schema changes only as versioned `services/api/migrations/0NN_*.sql`, applied in order by `npm run db:migrate`.
- API responses `cache-control: no-store`; no coordinates in list/count payloads; distance exposed only as 500 m bands.
- Rider exact location only to order participants with an accepted rider (domain rule `canSeeRiderLiveLocation`).
- 390 px no-overflow, 44 px controls on new UI.
- APKs via GitHub Releases only, never committed to Git.

## Review Focus
1. Count/list must never leak exact coordinates or offline/unapproved riders — test asserts absence of `lat`/`lng` keys.
2. Tracking must stay hidden before rider acceptance and for foreign users (403) — visibility matrix test.
3. Merchant owner access must not leak to other merchants — ownership check reused from `orderDetail`.
4. Radius clamping (100–10 000 m) and default 2000 m — test both.
5. Socket emit on the shop-bound leg must reach both customer and shop rooms — realtime test.

---

### Task 1: Domain rider-visibility rules + unit tests

**Files:**
- Modify: `packages/domain/src/state-machines.ts`
- Create: `packages/domain/test/rider-visibility.test.ts`

**Interfaces:**
- Produces: `LIVE_TRACKING_JOB_STATUSES: readonly string[]`, `canSeeRiderLiveLocation(jobStatus: string): boolean`, `BUSY_DELIVERY_STATUSES: readonly string[]`, `isRiderBusyStatus(jobStatus: string): boolean` (all re-exported via `packages/domain/src/index.ts` since it does `export * from "./state-machines"`).

- [ ] Step 1: Write failing tests in `packages/domain/test/rider-visibility.test.ts` asserting `canSeeRiderLiveLocation` is true for `HEADING_TO_SHOP`, `ARRIVED_AT_SHOP`, `PICKED_UP`, `HEADING_TO_CUSTOMER`, `ARRIVED_AT_CUSTOMER` and false for `OFFERED`, `ACCEPTED`, `DELIVERED`, `CANCELLED`, unknown strings; `isRiderBusyStatus` true for `ACCEPTED` + the five live statuses, false for `OFFERED`/`DELIVERED`.
- [ ] Step 2: Run `npm test -w @nego/domain` — new file fails (functions undefined).
- [ ] Step 3: Implement both constants + functions in `state-machines.ts`.
- [ ] Step 4: Run `npm test -w @nego/domain` — all pass.
- [ ] Step 5: Commit `feat(domain): rider live-tracking and busy-status rules`.

### Task 2: Migration 013 + config default

**Files:**
- Create: `services/api/migrations/013_rider_geo_index.sql`
- Modify: `services/api/src/config/app-config.ts`

- [ ] Step 1: Create migration with partial GiST index `rider_profiles_geo_idx ON rider_profiles USING gist (ll_to_earth(current_lat, current_lng)) WHERE current_lat IS NOT NULL AND current_lng IS NOT NULL`.
- [ ] Step 2: Add `readonly riderDiscoveryRadiusM = num("RIDER_DISCOVERY_RADIUS_M", 2000);` to `AppConfig` near `shopDiscoveryRadiusM`.
- [ ] Step 3: Run `npm run db:migrate` — 013 applied; `npm run typecheck` passes.
- [ ] Step 4: Commit `feat(api): rider geo index and discovery radius config`.

### Task 3: Discovery endpoints — riders list + count near shop

**Files:**
- Modify: `services/api/src/modules/discovery/discovery.service.ts`, `services/api/src/modules/discovery/discovery.controller.ts`

**Interfaces:**
- `DiscoveryService.nearbyRiders(input: { lat: number; lng: number; radiusM?: number; limit?: number })` → `{ center, radiusM, distanceKind: "straight_line", items: Array<{ displayName: string|null, vehicleType: string, rating: number, ratingCount: number, busy: boolean, lastLocationAt: string|null, distanceBandM: number }> }`
- `DiscoveryService.riderCountNearShop(input: { shopId: string; radiusM?: number })` → `{ shopId, radiusM, onlineCount: number, availableCount: number }`
- Controller: `@Roles("CUSTOMER","MERCHANT") @Get("riders")` and `@Get("riders/count")` on `DiscoveryController`, reusing the existing `coordinate()` validator; `shopId` validated as UUID (400 otherwise); unknown shop → 404 `shop_not_found`.
- SQL mirrors `nearby()`: bbox prefilter + `earth_distance <= radiusM`, `WHERE is_online AND kyc_status='APPROVED' AND current_lat IS NOT NULL AND current_lng IS NOT NULL`; busy via `EXISTS (SELECT 1 FROM delivery_jobs j WHERE j.rider_id = rp.user_id AND j.status = ANY($busy::text[]))` with `BUSY_DELIVERY_STATUSES`; count query uses `count(*) FILTER (WHERE is_online)` / `FILTER (WHERE is_online AND NOT busy)` over approved+located riders in radius. `distanceBandM = floor(distance_m/500)*500`. Radius clamp 100–10 000 (default `config.riderDiscoveryRadiusM`), limit clamp 1–50.

- [ ] Step 1: Implement service methods + controller endpoints.
- [ ] Step 2: `npm run typecheck` passes; `npm run build -w @nego/api` passes.
- [ ] Step 3: Commit `feat(api): nearby riders list and availability count`.

### Task 4: Full-journey tracking in orders

**Files:**
- Modify: `services/api/src/modules/orders/orders.service.ts` (`tracking`), `services/api/src/modules/orders/orders.controller.ts` (method-level `@Roles("CUSTOMER","MERCHANT","RIDER","ADMIN")` on `@Get(":id/tracking")`)

**Interfaces:**
- `tracking()` response rider object keeps `display_name`, `vehicle_type`, `rating`, `lat`, `lng` (snake_case, web-compatible) and adds `job_status: string`; `lat/lng` are the real values when `canSeeRiderLiveLocation(job.status)`, else `null`. Ownership/assignment authorization stays inside `orderDetail` (customer, shop owner, assigned rider, admin).

- [ ] Step 1: Rewrite the rider query in `tracking()` to select `current_lat/current_lng` unconditionally and null them in TS via `canSeeRiderLiveLocation(job.status)`; add `job_status` to the rider payload.
- [ ] Step 2: Widen the tracking method roles in the controller.
- [ ] Step 3: `npm run typecheck` passes.
- [ ] Step 4: Commit `feat(api): full-journey rider tracking for customer and shop owner`.

### Task 5: Realtime emit on shop-bound leg, to shop too

**Files:**
- Modify: `services/api/src/modules/delivery/delivery.service.ts` (`updateLocation`)

- [ ] Step 1: In `updateLocation`, select `o.shop_id` alongside `customer_id`; when the active job status satisfies `canSeeRiderLiveLocation`, emit `rider.location.updated` to both `emitToCustomer(customer_id, …)` and `emitToShop(shop_id, …)` with `{ orderId, jobId, lat, lng }`.
- [ ] Step 2: `npm run typecheck` passes.
- [ ] Step 3: Commit `feat(api): rider location events on shop-bound leg to customer and shop`.

### Task 6: E2E checks in verify.mjs

**Files:**
- Modify: `services/api/scripts/verify.mjs`

Add a "rider availability & tracking" section reusing existing login/order/rider-accept helpers:
- [ ] count endpoint 401 without token; 400 invalid shopId; 404 unknown shop; default radiusM 2000; `radiusM=1` clamps to 100.
- [ ] count correctness against seeded riders: set one demo rider online+located near a seeded shop and offline far away; assert `availableCount`/`onlineCount` reflect online+approved+free-only.
- [ ] list endpoint: response items contain no `lat`/`lng`/`userId` keys; only online+approved riders; `busy` true for a rider with an active job; `distanceBandM` is a multiple of 500.
- [ ] tracking matrix: fresh order (job OFFERED, no rider) → `rider` null; rider posts location then accepts → job `HEADING_TO_SHOP` → tracking returns `lat/lng` + `job_status`; merchant owner GET tracking → 200 with lat; foreign customer → 403; before acceptance coordinates are null.
- [ ] realtime: socket listener receives `rider.location.updated` while job is `HEADING_TO_SHOP` (customer room), and merchant shop room receives it too.
- [ ] Run `npm run verify` — all checks pass (`VERIFY OK`).
- [ ] Commit `test(api): rider availability and full-journey tracking E2E`.

### Task 7: Web — Home nearby riders + Cart pill + Orders leg labels + Merchant card

**Files:**
- Modify: `apps/web/src/pages/Home.tsx`, `apps/web/src/pages/Cart.tsx`, `apps/web/src/pages/Orders.tsx`, `apps/web/src/pages/Merchant.tsx`, `apps/web/src/components/chat.css` or `styles.css` (new styles, follow existing class naming)

- [ ] Home: when `token` present, fetch `/discovery/riders?lat=${location.lat}&lng=${location.lng}&radiusM=2000&limit=10`; render a "Nearby riders" section after "Nearby shops": cards with displayName, vehicleType, `★ rating`, badge `On a delivery`/`Available`, distance band (`~{distanceBandM} m` / km). Handle 401/empty gracefully (hide section when signed out).
- [ ] Cart: when `token && cart.shopId`, fetch `/discovery/riders/count?shopId=${cart.shopId}`; render pill next to the secure pill: `🛵 {availableCount} riders available near this shop` (fallback `No riders free right now` when 0; hide on error).
- [ ] Orders detail: when `order.delivery?.rider_id` is null and shop id present, show the same availability pill; when rider present, show leg label mapped from `tracking.rider.job_status` (HEADING_TO_SHOP → "Rider is on the way to the shop", ARRIVED_AT_SHOP → "Rider arrived at the shop", PICKED_UP → "Order picked up", HEADING_TO_CUSTOMER → "Rider is on the way to you", ARRIVED_AT_CUSTOMER → "Rider is arriving"); update map caption to "Live position from rider acceptance · exact address visible only to order participants". Pin already renders when lat/lng present.
- [ ] Merchant: dashboard card "Riders nearby" showing `/discovery/riders/count?shopId=<first owned shop>`; in the selected-order panel, fetch `/orders/:id/tracking` (now merchant-authorized) and show the same leg label + live pin via `OrderMap` when `rider.lat/lng` present.
- [ ] Verify: `npm run build -w @nego/web` passes; 390 px layout check (no overflow, 44 px controls) via the Playwright smoke script pattern used in Release 3.
- [ ] Commit `feat(web): nearby riders UI and full-journey tracking`.

### Task 8: Release — verify, deploy, APK, docs, push

- [ ] Run full gates: `npm test -w @nego/domain`, `npm run typecheck`, `npm run verify` (VERIFY OK), web build.
- [ ] Restart live API (`infrastructure/windows/restart-api.ps1` or task restart) so migration 013 is live; confirm `/api/v1/health`.
- [ ] Build web with tunnel `VITE_API_BASE`, `npx wrangler deploy --config wrangler.jsonc`; confirm live `index.html` asset hash; run public E2E spot checks (count endpoint public-auth, tracking flow) through the tunnel.
- [ ] `npx cap sync android` + clean `assembleDebug`; compute APK bytes + SHA-256; check merged manifest unchanged (SEND text/plain intact).
- [ ] Publish GitHub release `v0.5.0-rider-visibility` with `nego-android.apk`; verify asset size/digest via API; confirm `releases/latest`.
- [ ] Update `docs/HANDOFF.md` (evidence: check counts, Cloudflare version, APK hash, handset limitation), `docs/API_SPECIFICATION.md` endpoints, `.opencode/harness-memory/SIM.md` (new attempt entry, keep ledger), run `npm run sim:validate`.
- [ ] Stage only Release 4 files (exclude `.opencode/harness-memory/evals/`, `.opencode/tmp/`, unrelated SIM/FCC edits); commit on branch `release/rider-availability-tracking`, push that branch (`git push -u origin release/rider-availability-tracking`), confirm `git rev-parse HEAD` == `origin/release/rider-availability-tracking`. Do NOT merge/push to master until verified.
