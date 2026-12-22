# nego — Project Handoff

**Last updated:** 2026-12-22
**Status:** **Waves 1–10 fully shipped + stable API gateway** — Wave 10 frontend is deployed to `https://nego-web.nego-market.workers.dev` (version `e08c1f92-ae30-41c2-b5e3-7a0aa0932514`) and released as APK `v1.0.2-stable-api-gateway` on branch `hotfix/api-tunnel-2026-12-18`. The same Worker now exposes a stable `/api/v1` and `/socket.io` gateway to the laptop-hosted NestJS backend, so quick-tunnel hostname changes no longer require a web or APK rebuild. Live Razorpay, Twilio, R2 creds + custom named tunnel/`api.<domain>` (runbook `docs/STABLE_API_DOMAIN.md`), KYC production gates, native-language copy review, physical handset GPS verification, and revoked leaked `nvapi-` key remain open blockers/follow-ups in `docs/OPEN_ITEMS.md`.

---

## 1. Live URLs

| Surface | URL | Notes |
|---|---|---|
| Public storefront (Cloudflare Workers Static Assets) | **https://nego-web.nego-market.workers.dev** | Deployed and verified in browser: shops load and customer OTP login works |
| Public API (stable Cloudflare Worker gateway) | **https://nego-web.nego-market.workers.dev** | Worker routes `/api/v1/*` and `/socket.io/*` to the current quick-tunnel origin stored in KV; web and Android call this stable origin |
| Backend quick tunnel (managed) | **https://unions-gentleman-thesis-liberty.trycloudflare.com** | Current origin synced automatically by `start-tunnel.ps1` through IIS to local Node API on `localhost:3000`; hostname may rotate without a client rebuild |
| API health | https://nego-web.nego-market.workers.dev/api/v1/health | Returns `ok`, `service: nego-api`, `database: up` through the stable Worker gateway |
| IIS local hosting | `http://localhost:8080` | Static SPA served by IIS with SPA fallback |
| Local Vite dev server | `http://localhost:5173` | Dev server with `/api` and `/socket.io` proxy to `:3000` |
| Local API | `http://localhost:3000/api/v1` | NestJS modular monolith |
| Local database | `localhost:5433` | PostgreSQL 17.12, database `nego` |

**Important:** the `trycloudflare.com` URL is a quick tunnel, not a stable production hostname. The deployed web and Android apps now call the stable Worker gateway at `https://nego-web.nego-market.workers.dev`; `start-tunnel.ps1` detects a new quick-tunnel hostname and updates the Worker KV origin automatically. A custom named tunnel/`api.<domain>` remains the production-grade follow-up. **You → Connection** still allows a runtime API override without rebuilding (it takes precedence in production and native builds).

---

## 2. Product and architecture

`nego` is a Chennai hyperlocal marketplace with customer-driven price discovery: fixed-price shopping, target-price bids, and quote requests. Three roles plus admin: customer, merchant, rider, admin.

- **`packages/domain`** — pure TypeScript business rules: integer-paise money, haversine geo, landed-cost math, offer ranking, state machines, bidding rules.
- **`services/api`** — NestJS + `pg` + plain SQL migrations (`migrations/001_init.sql`, `schema_migrations` runner). No Prisma, no ORM.
- **`apps/web`** — Vite + React mobile-first PWA for customer, merchant, rider, admin, with Socket.IO realtime.
- **`apps/web/android`** — Capacitor Android shell (`com.nego.market`).
- **`infrastructure/docker`** — reproducible Postgres compose file with `cube`, `earthdistance`, `pgcrypto` extensions.
- **`infrastructure/iis`** — IIS deployment script and SPA `web.config`.
- **`infrastructure/windows`** — auto-start services and restart helpers.

Geo uses **cube + earthdistance** (not PostGIS): `ll_to_earth` GiST index plus `earth_box`/`earth_distance` queries. PostGIS remains a future upgrade path documented in `docs/ARCHITECTURE.md`.

Money is integer paise everywhere. Commission, tax, payout, and settlement derive from domain helpers.

---

## 3. Implemented backend behavior

- OTP auth (dev code `123456`), JWT access/refresh rotation, role guards, admin dev OTP gating.
- Customer profile name editing and optional JPEG/PNG/WebP photo with canvas resize, MIME/signature/size validation, PostgreSQL storage and authenticated `private, no-store` downloads; photo bytes never appear in `/auth/me` or session payloads.
- Maximum four customer addresses enforced transactionally and by a database trigger, one-default partial unique index, full ownership checks, map coordinates, instructions and optional saved recipients.
- Rider/merchant KYC (`008_verified_onboarding.sql`, `009_kyc_legacy_and_status_guards.sql`): rider vehicle/address/DL/RC/Aadhaar, merchant owner profile with one Aadhaar per user, and separate shop details/pin/photo/status. New registrations start in `DRAFT`; only known seeded demo riders/shops retain legacy approval. Applicant writes recheck editable status under the same subject locks as admin review.
- Private KYC documents use AES-256-GCM with environment-managed 32-byte keys, per-document IV/tag/AAD/key version, current-document uniqueness and supersession, magic-byte/MIME/size checks, admin-only no-store decryption, and no bytes in JSON/log/audit/realtime payloads.
- Fake-only mode requires `testDocument=true` in multipart. Real documents additionally require `KYC_ALLOW_REAL_DOCUMENTS`, `KYC_MASTER_KEY`, HTTPS/backup confirmations, admin OTP disabled and a strong non-default JWT secret.
- Transactional admin approve/reject/suspend with notes, per-document decisions, resubmission and append-only audit. The legacy admin shop route uses the same completeness checks.
- Catalog, shops, categories, products, basket quote.
- Discovery radius/serviceability with open approved shops ordered by distance.
- Bidding:
  - customer creates `BID` or `QUOTE` with target unit prices;
  - eligible nearby shops notified via realtime;
  - shop accept-at-target or counter offers;
  - one live offer per `(request_id, shop_id)`;
  - ranking factors price/distance/rating/eta (not necessarily cheapest-first);
  - selection locks request/offer, re-checks stock, invalidates siblings;
  - in-process 30-second expiry sweeper.
- Orders:
  - fixed-price and selected-offer checkout with transactional shop/address ownership/serviceability revalidation;
  - permanent recipient/address/coordinate/instruction snapshots used by order details, rider jobs, maps and paid-order finalization;
  - one order per offer enforced by a locked duplicate check and partial unique index, including retries with a new idempotency key;
  - idempotency-key replay and conflicting-body 409;
  - atomic stock reservation at checkout and stock restore on cancellation;
  - COD goes straight to `CONFIRMED`;
  - UPI/CARD starts `AWAITING_PAYMENT`; Razorpay orders are created server-side, then signature, amount, INR currency and captured status are verified before confirmation;
  - signed Razorpay webhook uses exact raw-body HMAC, durable event deduplication and the same idempotent finalizer; late capture after cancellation is flagged for refund review;
  - demo confirmation via `POST /orders/:id/pay` is restricted to explicit development/test mode and disabled when real Razorpay keys are present;
  - merchant lifecycle `CONFIRMED → SHOP_ACCEPTED → PREPARING → READY_FOR_PICKUP`;
  - customer cancellation request and merchant approval.
- Delivery:
  - jobs offered to riders, compare-and-set accept;
  - accept → arrive → pickup OTP → start → delivery OTP;
  - explicit `POST /delivery/jobs/:id/start`;
  - active job statuses include customer-bound states so rider UI does not lose the job after pickup;
  - exact recipient/drop details restricted to the assigned rider; unassigned offers expose only approximate area, never exact coordinates;
  - only approved + online riders list/accept new jobs or receive eligible-room realtime offers; offline/suspended riders keep only already assigned fulfilment;
  - rider location posting and earnings.
- Settlement: on delivery, three ledger entries (SHOP = items − commission, RIDER = payout, PLATFORM = remainder) must sum to order total.
- Admin dashboard, shops/orders/config/ledger/audit views plus feedback moderation.
- Order chat: participant-authorized customer/rider text, realtime `order.message.created`, 60-second / 2 MiB voice notes stored as PostgreSQL `bytea`, and authenticated audio downloads.
- Mutual post-delivery feedback in all six customer/shop/rider directions. Every rating starts `PENDING`; only admin-approved reviews are public and contribute to exact shop/rider aggregates.
- Twilio Programmable SMS provider using API-key authentication, alongside SMS Gateway for Android and dev OTP fallback.
- Health at `/api/v1/health`.

## 4. Frontend behavior

- Customer: nearby shops, search, product listing, cart, COD/UPI checkout, order timeline/tracking, rotating delivery code.
- **You → Profile:** editable customer name, optional private photo with initial fallback, and up to four addresses with GPS/draggable Leaflet pin, instructions, recipient and default controls.
- Cart and bid-offer checkout share saved-address selection plus **For me / For someone else**, formatted-phone normalization and manual delivery-code guidance. Order and assigned-rider views show the immutable recipient/drop snapshot.
- Home and You include a dismissible **Get the nego app** card with a stable GitHub Releases APK link and optional browser PWA install prompt; it is hidden in native Android. A network-only service worker never caches private/API data.
- Bidding: target-price/quote builder with saved delivery address, live offers with ranked factors, and atomic select-and-checkout with fingerprint-stable retry keys.
- Guided rider and merchant **Details → Documents → Review** onboarding with declared fake samples, per-document rejection/resubmission and status panels. Pending shops keep Inventory drafting but cannot open or receive requests/orders.
- Admin **KYC Review** includes rider/shop queues, status filters, applicant/map details, encrypted document and private shop-photo viewing, per-document/overall decisions, notes and audit history. Private object URLs are revoked on close, selection or account switch.
- Public shop photos appear only for approved active shops; owner/admin private previews remain authenticated and no-store.
- Merchant: live bid inbox, offer composer, order accept/pack/ready, pickup-code reveal, cancellation approval.
- Rider: available/active jobs, accept/arrive/pickup/start/deliver with OTP, availability toggle, location sharing, earnings.
- Admin: GMV/open bids/riders online/platform margin, live config, recent orders.
- Realtime namespace **`/rt`**, authenticated by the same JWT. IIS WebSockets is enabled; the public order page negotiates `wss` with HTTP 101 and no browser console errors.
- Restored/backgrounded mobile sessions share one refresh per login generation after a 401, persist rotated tokens across tabs, and retry only within the same user/login. Logout/account switches cannot resurrect or replay an old request; discarded rotated tokens are revoked best-effort. Bids/Orders clear stale load errors after recovery, while offer-action errors remain separate.
- App launch now requests the current location once through the existing flow; a ref-backed in-flight guard prevents Strict Mode/rerender duplicates while manual retry remains available. Web and native Android use high-accuracy GPS, a JavaScript-side native timeout with stale-result protection, readable OpenStreetMap/Nominatim addresses, exact-coordinate fallback, actionable permission errors, and overflow-safe long-address display. Reverse geocoding needs no OSM OAuth client/secret; none is stored.
- Wave 9 Home uses photo-led categories, a ₹64 breakfast hero and one catalog response shared by Fresh picks, Breakfast and Under ₹50. Rail-scoped Framer IDs prevent duplicate-product animation collisions; catalog failures show one Fresh error while curated rails disappear without eternal skeletons. Nearby shops have deterministic branded accents, light surfaces are warm, and empty states have contained illustration.
- **Wave 10 languages:** English remains the default/fallback; Login and Account offer English, हिन्दी and தமிழ் with persistence, no reload and `<html lang>` updates. Customer Home, product/rails, Cart, checkout delivery, Orders and shared controls use typed dictionaries plus customer-only money/date/status formatting; product/shop/address names and API values are not translated. Merchant/rider/admin behavior and global format helpers are unchanged. Wallet UI/payment fields stay hidden without deleting backend balances or transaction history. All 12 customer views passed 288 local + 288 public language/width/theme combinations with no unintended text collisions, clipping or page overflow. Hindi/Tamil copy still needs native-language review.
- Support tickets and messages each have a PostgreSQL UUID primary key; ticket messages reference `ticket_id`. There is no shorter human-readable ticket number, and the current Help UI lists subject/status/time rather than displaying the UUID.
- A logged-out **Reset server override** action on the login screen clears stale API addresses and restores the built-in backend.
- API responses set `cache-control: no-store` and Express ETag disabled to avoid browser 304/empty-body issues.

### Current UI theme

Storefront was re-themed to a Zepto-inspired **dark + magenta** palette:

- layered near-black base `#0a0e12`, glass surfaces, gradient borders and ambient colour blobs;
- Inter body type with Playfair Display headings; magenta `#f9105e`, yellow `#f9d310`, green `#22c55e`;
- time-aware greeting, premium carousel, visual category tiles, image-led product cards, rich shop shelf and premium checkout;
- lazy-loaded route bundles, reduced-motion support and responsive mobile layouts;
- five-tab customer nav: Home, Cart (with count badge), Bids, Orders, You;
- verified in browser: dark body, magenta brand mark, cart badge;
- 29 self-hosted seeded product photos served same-origin from Workers and bundled in Android, with an 8 s watchdog and icon fallback for missing/broken URLs;
- `framer-motion` animations on the hero, category chips, product/shop/offer cards, add-to-cart stepper, quantity bump, and bottom cart bar;
- animated banner carousel and horizontal `ProductRail` on Home, plus animated route transitions and a condensing sticky header;
- merchant **Inventory** tab to edit price, stock, availability, and open/close the shop (`pages/Inventory.tsx`);
- real OSRM road distance, ETA and full GeoJSON geometry on `GET /orders/:id/route`;
- stable dark SVG Leaflet/OpenStreetMap tracking with road polyline, custom shop/home/rider markers, rider pulse, ETA overlays and recenter control;
- real-time order text/voice chat in customer tracking and rider active runs;
- mutual 1–5 star feedback forms and admin approve/reject queue with moderation notes;
- Razorpay Standard Checkout with a development-only demo fallback;
- Twilio + SMS Gateway for Android OTP providers (dev OTP remains the fallback until valid Twilio sender credentials are supplied).

The full storefront enhancement plan is in `docs/superpowers/plans/2026-12-10-rich-storefront.md`; remaining work includes richer carousel/banner layouts and further polish.

## 5. Android

Capacitor 6 Android project:

- Project: `apps/web/android`
- App ID: `com.nego.market`
- App label: `nego`
- `targetSdk 34`, `minSdk 22`, cleartext + INTERNET enabled for local HTTP API access; coarse/fine location permissions and Capacitor Geolocation 6.1.1 included.
- Debug APK: **`apps/web/android/app/build/outputs/apk/debug/app-debug.apk`** (8,382,968 bytes; SHA-256 `E5B1B80A6346E21CAF224FCAC7501584E9F8856D6F51D1758689C56584AE149A`). Latest build embeds the stable Worker API origin and Wave 10 bundle `index-BX5lfymG.js` (no embedded `trycloudflare.com` hostname); merged manifest keeps location permissions and the `ACTION_SEND` / `text/plain` share receiver; `apksigner verify` passes v1+v2 schemes.
- Release APK (GitHub): **`v1.0.2-stable-api-gateway`** — https://github.com/DavidRajkumar101/Product-0826-X/releases/tag/v1.0.2-stable-api-gateway (asset `nego-android.apk`, 8,382,968 B, uploaded state and matching local/remote SHA-256 digest verified via API). Previous: `v1.0.1-api-tunnel` (8,382,968 B, stale quick-tunnel hostname), `v1.0.0-wave10-i18n` (8,381,903 B).
- Public download: **https://github.com/DavidRajkumar101/Product-0826-X/releases/latest/download/nego-android.apk** (latest release is the stable API gateway build; APK binary is not committed to Git). No physical handset was attached, so on-device GPS permission/settings and native 15 s timeout behavior remain a follow-up check.

Runtime API resolution lives in `apps/web/src/lib/config.ts`: an explicit **You → Connection** override wins, then the build-time public API, then emulator loopback (`http://10.0.2.2:3000`) for development. Production/public builds need no LAN setup.

## 6. Windows / IIS operations

- PostgreSQL runs as Windows service **`nego-postgres`** under LocalSystem, auto-start, port `5433`, data directory `C:\Users\aks\.nego\pgdata`.
- API runs as boot-time scheduled task **`nego-api`** using `infrastructure/windows/start-api.ps1`; it waits for Postgres, sets `DATABASE_URL` and `OTP_DEV_MODE`, runs `node dist/main.js`, and restarts the process on exit.
- Public IIS exposure runs as boot-time scheduled task **`nego-tunnel`** (`infrastructure/windows/install-tunnel-service.ps1`), which now launches **`infrastructure/windows/start-tunnel.ps1`**. The wrapper keeps `cloudflared tunnel --url http://localhost:8080 --no-autoupdate` alive, restarts it on exit, detects each new quick-tunnel hostname, and POSTs it to the Worker origin-sync endpoint using the local `C:\Users\aks\.nego\origin-sync-token.txt` secret (never committed). Both `nego-api` and `nego-tunnel` have unlimited execution time and automatic restart (999 attempts, 1-minute interval) instead of Task Scheduler's default 72-hour limit.
- `infrastructure/windows/install-services.ps1` registers both; `restart-api.ps1` restarts the task.
- IIS site **`nego`** on `:8080` serves `apps/web/dist`; `infrastructure/iis/deploy-iis.ps1` creates the app pool/site and grants `IUSR` + `IIS_IUSRS` read access to the repo.
- `apps/web/public/web.config` provides SPA fallback and `.webmanifest` MIME type; copied into `dist` at build time.
- **IIS now also reverse-proxies the backend:** ARR was enabled via `infrastructure/iis/install-arr.ps1`; `web.config` rewrites `/api/v1/*` and `/socket.io/*` to `http://127.0.0.1:3000`. The frontend uses same-origin `/api/v1` on port 8080. Verified `http://localhost:8080/api/v1/health` and a full E2E order through the IIS proxy.
- **IIS WebSockets enabled:** `Enable-WindowsOptionalFeature -Online -FeatureName IIS-WebSockets -All -NoRestart`; restart `WAS`/`W3SVC` elevated after enabling. Verified a direct public Socket.IO websocket connection and browser HTTP 101 upgrade through the quick tunnel.

## 7. Cloudflare deployment performed

1. Installed `cloudflared` at `C:\tools\cloudflared\cloudflared.exe`.
2. Started quick tunnel to the local API:

   ```powershell
   C:\tools\cloudflared\cloudflared.exe tunnel --url http://localhost:3000 --no-autoupdate
   ```

   Current backend quick-tunnel URL (managed automatically): `https://unions-gentleman-thesis-liberty.trycloudflare.com`. Clients use the stable Worker gateway `https://nego-web.nego-market.workers.dev` instead of this hostname.
3. Built frontend with that API origin:

   ```powershell
   $env:VITE_API_BASE = "https://rolling-literacy-advancement-untitled.trycloudflare.com"
   npm run build -w @nego/web
   ```

4. Registered Workers subdomain **`nego-market`** using the Cloudflare API (`PUT /accounts/{account}/workers/subdomain`).
5. Added root `wrangler.jsonc`:

   ```jsonc
   {
     "name": "nego-web",
     "compatibility_date": "2025-04-01",
     "assets": {
       "directory": "./apps/web/dist",
       "not_found_handling": "single-page-application"
     }
   }
   ```

6. Deployed with `wrangler deploy --config wrangler.jsonc` to:
   **`https://nego-web.nego-market.workers.dev`**.
   Latest Release 2 verified-onboarding deployment: Cloudflare Version ID `5dff04dc-b3dc-4cce-ac8d-038563d39c59`.
   Latest Release 3 precise-chat-location deployment: Cloudflare Version ID `f84af395-8964-4a8a-b36a-158157c42415` (serves bundle `index-CnpFcRGi.js`; verified the live `index.html` references that asset).
   Latest Wave 8 rich-storefront/mobile/launch-GPS deployment: Cloudflare Version ID `7fe05599-2ae4-403c-9f6a-cc5d860d8e48` (serves bundle `index-B3li48CM.js`; verified the live `index.html` references that asset).
   Latest stable API gateway deployment: Cloudflare Version ID `e08c1f92-ae30-41c2-b5e3-7a0aa0932514` (Worker + assets; serves bundle `index-BX5lfymG.js` and proxies `/api/*` + `/socket.io/*` via KV namespace `nego-api-origin` / binding `NEGO_API_ORIGIN`, id `45bba4bd875f46bfb0efc87f25bae6f6`). Previous hotfix: `f3e3f6a0-f84f-431a-8dc0-83505ee76bfa`; Wave 10: `1bb69838-c4b2-45ec-8299-374ea88added`.
7. Verified public frontend (HTTP 200), API health, discovery shops, and customer OTP login in the browser.
8. Ran a full public end-to-end test through the quick tunnel: discovery → catalog → COD checkout → merchant accept/pack/ready → rider accept/arrive/pickup/start → delivery OTP → `COMPLETED`, with a balanced ledger (`PUBLIC E2E OK`).

**Do not commit credentials.** Wrangler OAuth tokens were used locally via the logged-in CLI and were not written into project docs/config.

## 8. Verification history

- Wave 10 (2026-12-17): domain **31/31**, API **29/29**, web **83/83**, full `npm run verify` **VERIFY OK**, independent review, Astryx built audit with zero failures, and production typecheck/build. Real Tamil COD checkout/detail preserved the payload and rendered `COD_DUE` with no raw keys/page errors. All 12 customer views passed **288 local + 288 public** combinations of English/Hindi/Tamil, 320/390/412/768 px and light/dark themes with zero unintended collisions, clipping, raw keys, page errors, overflow or wallet requests. Lighthouse accessibility **0.98** in both themes with color-contrast/target-size **1**. Cloudflare `1bb69838-c4b2-45ec-8299-374ea88added`; APK 8,381,903 B with matching local/remote digest on `v1.0.0-wave10-i18n`.
- `npm test -w @nego/domain` — **14 tests passed**.
- `node services/api/scripts/verify.mjs` — **202 checks passed, `VERIFY OK`**, including all Release 1 checks plus rider/merchant KYC, encrypted marker absence, exact admin decryption, GCM tamper rejection/recovery, rejection/resubmission, post-approval write denial, draft inventory, approval eligibility, private/public shop photos and audit history.
- Chat unit tests — **6/6 passed**; feedback integration suite — **24 checks passed**; Razorpay checkout/raw-webhook signature checks — **11 passed**.
- Local + public release feature E2E — text chat authorization, voice byte/MIME integrity, all six mutual reviews, admin approvals, exact shop/rider aggregates, 22-point OSRM geometry and balanced ledger.
- Browser checks — storefront/shop/cart, online demo payment, map route/recenter/unmount with no console errors, chat send, customer feedback submit, and admin approval.
- Mobile session regression, local IIS and public Workers — invalid access token + valid refresh token produces refresh 201, Orders retry 200, Bids 200, cleared stale errors, and no invalid-token message.
- Public order map — 8 loaded tiles, 3 SVG paths, shop/home markers, route 200, OSRM distance/ETA, websocket 101, and zero console errors.
- Address release — real Nominatim 200 and readable Bengaluru test address; 503/malformed lookup preserve exact coordinates; GPS denial shows an actionable alert; long labels have no horizontal overflow.
- Release 1 browser checks — customer name/photo editing, address create/default/map pin, recipient checkout, GPS-denial visibility, valid PWA icons/service worker, no console errors, and no viewport overflow or sub-44 px address-editor buttons at 390 px.
- Session regressions — multipart photo `PUT 401 → refresh 201 → PUT 200`; delayed customer-A address mutation cannot overwrite customer-B after account switch; NewBid/Rider clear private state and reject stale responses.
- Public Release 1 E2E — recipient address → formatted-phone COD checkout → address edit/delete with unchanged order snapshot → cancellation → stock restoration (`PUBLIC RELEASE1 OK`, cancelled test order `227ffb72-4c41-438c-987c-9c72c5d902fd`).
- Release 2 browser checks — fresh rider details/documents/review, admin private preview, RC rejection/replacement/approval, rider online unlock, merchant draft/Aadhaar/photo/review, admin shop approval/open, and no 390 px overflow or sub-44 px KYC controls.
- Public Release 2 E2E — **25 checks, `PUBLIC KYC OK`**: fresh rider upload/decrypt/reject/replace/approve/online plus merchant draft/Aadhaar/photo/reject/replace/approve/open/public photo; test rider/shop then suspended and hidden (`c9f15e0c-6152-42f4-a996-a1cfdbef0982`, `48085775-b962-4a40-85ba-1c8dddb8f0bd`).
- Public KYC hardening — post-approval edits denied, and seeded demo riders/shops still work after migration `009` (`PUBLIC KYC HARDENING OK`). Independent review identified legacy-scope and post-approval race concerns; both were corrected and rerun before release.
- Release 3 chat location — `node services/api/scripts/verify.mjs` **219 checks, `VERIFY OK`** (realtime LOCATION, concurrent replay single insert, forced rollback of business row + idempotency response); resolver **13/13**, native share lifecycle **9/9**, chat unit **6/6**, domain **14/14**; API/web typecheck+build pass.
- Public Release 3 location E2E — **19 checks, all pass**: order → rider accept → LOCATION → replay/concurrent single insert → foreign rider 403 → blank coords 400 → direct/percent-encoded label → embedded `!3d!4d` pin beats viewport → place-only manual pin → unsafe host 400 → controlled short-link failure → cleanup cancel.
- Release 3 browser checks — production 390×844: no horizontal overflow, 44 px share/close controls, real Google Maps handoff links; delayed order/account switch and stale location send reproductions pass; expired-token preview/send recovers via refresh 201. Final review's delayed warm-share account-crossing race was fixed with an invalidation epoch + regression test (22 focused tests pass) and redeployed as version `f84af395-8964-4a8a-b36a-158157c42415`.
- Android final Release 3 build — clean `assembleDebug` `BUILD SUCCESSFUL`; `aapt` badging shows `com.nego.market` targetSdk 34 with coarse/fine location permissions; merged manifest contains `ACTION_SEND` + `text/plain`; `apksigner verify` passes v1 and v2; embedded bundle matches `dist` (`index-CnpFcRGi.js`); APK 5,971,804 bytes, SHA-256 `95CE609E8EA19D71DBF5D699078505BE14F60EA1549182BED9D8BC102B646ED6`.
- Android final build — `BUILD SUCCESSFUL`; current public API embedded; coarse/fine permissions present in both merged debug manifests.
- Manual end-to-end browser/API passes:
  - customer COD order through merchant pack and rider pickup/delivery to `COMPLETED`;
  - bid → merchant accepted-at-target → customer select → order;
  - cancellation request → merchant approval → stock restore;
  - rider earnings and balanced three-way ledger;
  - live offer arriving on an open bid page via socket.

## 9. Competitor research artifacts

- `docs/zepto-competitive-reference.md` — Zepto v26.12.1 analysis (Hermes bytecode string-level only; colors, animation stack, IA, limitations).
- `docs/superpowers/plans/2026-12-10-rich-storefront.md` — storefront re-theme and enhancement plan.
- `docs/ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_SPECIFICATION.md`, `BIDDING_ENGINE.md` — reconciled with actual implementation (plain SQL + earthdistance, no Prisma/PostGIS/Redis assumptions).
- `docs/BUILD_REPORT.md` — earlier build report.

## 10. Git history

Recent commits, newest first:

```text
2fb176e feat: add precise chat location sharing with Android share target   (Release 3, pushed)
c506a96 docs: record verified onboarding release
5aa7421 feat: add encrypted rider and shop onboarding                       (Release 2, pushed)
9ff5d93 docs: record customer foundation release
...
```

Release 3 source commit `2fb176e6dda61d01dd2c1abee57f9bca2642387c` == `origin/master`; APK published as release `v0.4.0-precise-locations`.

**Release 4 (in progress):** branch `release/rider-availability-tracking` (per product-owner decision, new releases go to a feature branch first; master not advanced until verified). Commits `d0c7216`…`8d69bd2`: rider availability count/list near shops (`GET /discovery/riders`, `/discovery/riders/count`, default 2 km, clamped 100–10 000 m, 500 m distance bands, no coordinates), full-journey rider tracking for customer + shop owner (`/orders/:id/tracking` widened to MERCHANT; live pin for all post-acceptance statuses via domain rule `canSeeRiderLiveLocation`; `rider.location.updated` to customer AND shop rooms on the shop-bound leg), migration `013` (rider geo index), web Home/Cart/Orders/Merchant UI. Verification: domain 18/18, `VERIFY OK` (243 checks incl. 24 new rider-availability/tracking checks), API+web typecheck, web build `index-C9e-Ei64.js`. Deployed: API task restarted (healthy on :3000, new endpoints live), Cloudflare version `c2c01452-50e5-4708-9625-d69e339dbf42` serving `index-C9e-Ei64.js`; public tunnel checks passed — 401 unauthenticated, count shape `{"shopId","radiusM":2000,"onlineCount","availableCount"}`, live rider online+located → `onlineCount:1, availableCount:1`, list item `distanceBandM:0` with no lat/lng keys, reverted to 0/0 after. Branch pushed: `origin/release/rider-availability-tracking` = `1c75edefab375282606d4613ee0fdd23d3ddf745` (master intentionally untouched). APK: clean `assembleDebug` BUILD SUCCESSFUL, merged manifest keeps `SEND text/plain`, 5,978,510 bytes, SHA-256 `8FCEFEF8863F71B27CE941563DE06FF1B35234132FE1B55AA8FF9FFB2E04D400`; published as GitHub release **`v0.5.0-rider-visibility`** (target `1c75ede…`), asset size+digest verified via API, `releases/latest` → `v0.5.0-rider-visibility` so `releases/latest/download/nego-android.apk` serves it. Spec/plan: `docs/superpowers/specs|plans/2026-12-13-rider-availability-tracking*.md`; roadmap: `docs/ROADMAP.md`.

**Wave 2 (shipped):** branch `release/wave-2-trust` = `9f37876` (pushed). Migration `014`; domain 23/23; `VERIFY OK` incl. 30 new checks (search/filters, verified reviews, issue+refund cap+ledger, POD matrix, support inbox matrix). CF version `2d7a4874-e8f6-4927-b207-301522e6c39f` serving `index-B7IYaOl9.js`; API task restarted; public tunnel checks pass. APK 6,002,962 B SHA-256 `8B998586…CB7EE1E` → release **`v0.6.0-wave2-trust`** (`releases/latest`), digest verified via API. Per-wave target/solution/verification log: `docs/WAVES.md`.

**Wave 4 (shipped):** branch `release/wave-4-hardening` = `3893968` (pushed).

**Platform tech-debt pass (shipped):** branch `release/platform-tech-debt`. DB-backed rate limiting (migration `017`, cross-replica), `CORS_ORIGINS` allowlist + production startup validation (JWT secret / OTP dev / demo payments / CORS), socket access-token check, `ALERT_WEBHOOK_URL` 5xx alerts, `npm run db:backup` (pg_dump, retention 14, tested live), API unit tests enabled (`vitest`, 29/29 incl. the previously-dead chat spec). `VERIFY OK`, domain 31/31, migration 017 applied live, API healthy on :3000 + tunnel. Audit + remaining debt: `docs/TECH_DEBT.md`.

**Wave 5 (shipped):** branch `release/wave-5-golive`. Demo UI compiled out of production bundles (verified by grepping `index-rBq7ZCwq.js`); `OTP_DEV_MODE` off by default in production; merchants list global products (reuse-or-create with dedupe) with own price/stock — `VERIFY OK` incl. 7 new checks, domain 31/31. CF version `ef1d632e-bbba-49a8-91b8-a7b6e92277df` serving `index-rBq7ZCwq.js`; API task restarted, tunnel checks pass. APK 6,026,560 B SHA-256 `165E0AAD…9F09` → release **`v0.9.0-wave5-golive`**, digest verified via API. **All waves 1–5 are now shipped on their own release branches.** Migration `016` applied live; `VERIFY OK` incl. 12 new checks (media key + DB fallback bytes, push token auth/CRUD, metrics 401/403/200, 429 rate limit with reads unaffected). CF version `e80a01e3-9533-4c85-bbe3-9db30831de42` serving `index-D7cGC_gT.js`; API task restarted, tunnel health 200, metrics/push anon 401. APK 6,020,730 B SHA-256 `CA798B01…D82881` → release **`v0.8.0-wave4-hardening`**, digest verified via API. Stable API domain runbook: `docs/STABLE_API_DOMAIN.md`.

**Wave 3 (shipped):** branch `release/wave-3-retention` = `f3cd49f` (pushed). Migration `015` applied live; domain 31/31; `VERIFY OK` incl. 45 new checks (wallet/coupon/referral/reorder/favorites/slots/scheduled/tip/analytics/insights). CF version `96ed9f13-f0b0-497c-b25d-7d13a49d6971` serving `index-kAcdiS78.js`; API task restarted; tunnel checks pass (new authed routes 401, public slots 200). APK 6,019,206 B SHA-256 `58510E64…11D8F` → release **`v0.7.0-wave3-retention`**, digest verified via API.

**Wave 6 (shipped):** branch `release/wave-6-apple-ui` = `5409ea6` (pushed). Apple-professional dual-theme UI: token layer in `styles.css` (dark `#000`/`#1c1c1e` surfaces, light `#f2f2f7`/`#fff`, one brand `#f9105e`, system typography, hairlines, spring curve), SVG icon set (~32 icons), theme boot script + `ThemeProvider` auto/light/dark persisted, topbar theme-toggle cycle, bottom iOS-style tabs, cart FAB, Account segmented control; `chat.css`/`payment.css`/`feedback.css` tokenized, `AmbientBackground` neutralized; zero behavior/route/socket/cart changes, no new deps. `VERIFY OK` (337 checks): domain 31/31, API 29/29, web typecheck+build clean; visual pass 390×844 + desktop, light+dark, all 4 roles; contrast ≥4.5:1. Cloudflare Workers deployed `https://nego-web.nego-market.workers.dev` (version `9da8b69b-bc39-4ba6-9799-c97f963d6ca4` serving `index-Bzosp-SO.js`); APK 6,026,560 B SHA-256 `165E0AADE5D2A3332BDED1012529487DB316E2972CF213DC07EC661655829F09` → release **`v1.0.0-wave6-apple-ui`**, digest verified via API.

**Wave 7 (shipped):** branch `release/wave-7-worlds-best` = `d112026872e059b06020ba56b637809d226d4558` (pushed). World's-best-design polish on Wave 6: motion primitives (`components/motion/` — spring/stagger/skeleton/shared-layout/pulse/morph-sheet/pull-to-refresh/haptics, all `prefers-reduced-motion`-gated), shared-element transitions, cart FAB→sheet, pull-to-refresh on 5 pages, global stagger + skeleton cross-fade, toast tones + haptics; **role-aware notifications** (`components/notifications/`: socket-event templates for customer/merchant/rider/admin, bell + center + toasts + critical banner + permission gate, reconnect replay; new backend surface limited to migration `018` + `GET/PATCH /notifications/preferences`, quiet hours 22:00–08:00 server-enforced); intelligence UX (trending search, auto-nearest address, reorder slot chips, merchant slot suggestions, rider best-window, admin anomaly flags). No new npm deps. `VERIFY OK`: domain 31/31, API 29/29, web typecheck+build clean; prefs endpoint exercised live via tunnel (GET defaults → PATCH → GET persisted); live browser pass (customer login, bell + panel, Account prefs/coachmark replay). CF version `09e28b01-7163-415a-bcd7-7881f5e4e6a3` serving `index-CHdrpnii.js`; APK 6,961,867 B SHA-256 `176862217A217B63619F1368BBF3EB0C6EE86A67A2562A64E35FE993CAE00ED6` → release **`v1.0.0-wave7-worlds-best`**, digest verified via API.

## 11. Demo accounts (OTP `123456`)

| Role | Phone |
|---|---|
| Customer | `+919000000001` |
| Merchant (Sri Balaji) | `+919000000011` |
| Merchant (Pazhamudhir) | `+919000000012` |
| Merchant (Annapoorna) | `+919000000013` |
| Rider | `+919000000021` / `+919000000022` |
| Admin | `+919000000000` |

## 12. Known limitations / next work

1. **Backend hosting:** clients now use the stable Worker gateway, and tunnel URL changes are synced automatically without rebuilding web/Android. For production, replace the laptop-hosted quick tunnel with a stable named tunnel/custom domain or hosted API (`docs/STABLE_API_DOMAIN.md`).
2. **Docker Desktop and WSL now work, but Cloudflare Containers requires Workers Paid:** after the laptop restart, `docker version` reports both client and server, and the API image builds successfully. Deployment then fails at activation with `401 Unauthorized: You do not have access to Cloudflare Containers. Deploying containers requires the Workers Paid plan`. Upgrade the plan to finish `wrangler deploy --config wrangler.api.jsonc`, or use the current quick tunnel / an alternative backend host. Wrangler may need `WRANGLER_DOCKER_BIN=C:\Program Files\Docker\Docker\resources\bin\docker.exe`.
3. **Razorpay credentials:** set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`, then point the Razorpay webhook to `/api/v1/payments/razorpay/webhook`. Demo payments remain available only for local development/test.
4. **Twilio sender and key permissions:** the supplied API key was rejected with HTTP 401 / code 8001 (`actor doesn't have any assertions`). Provide a Standard API key with Messaging permission and a Messaging Service SID with an SMS-capable sender. No live SMS claim is made until that succeeds.
5. **Offline/native:** product images need internet; release signing and production app icons are follow-ups. Actual native GPS and Google Maps **Share → nego** cold/warm delivery still require a connected handset: direct ADB showed no attached device for the Release 3 checks, so only the clean Android build, merged manifest and native lifecycle tests are claimed.
6. **APK download-host check:** the stable latest URL redirects to the correct asset and GitHub reports matching digest/size/state, but `release-assets.githubusercontent.com` timed out from this environment. Verify actual handset download/install when that host is reachable.
7. **Production hardening:** custom domain + HTTPS, provider credential rotation, rate limits, Redis/BullMQ for multi-node scheduling, and production secrets management are still needed. Real KYC uploads remain gated on admin OTP removal, strong stable JWT/encryption keys, HTTPS and backups.

## 13. Recommended next steps

 Full prioritized backlog with wave status and external blockers: **`docs/ROADMAP.md`** (Wave 1 = Release 4 rider availability & tracking, in progress on branch `release/rider-availability-tracking`).

1. Configure valid Twilio Messaging and Razorpay credentials; run provider smoke tests without exposing secrets.
2. Replace the quick tunnel with a stable named tunnel/domain or stable backend host and redeploy with its `VITE_API_BASE`.
3. Add reorder, push/WhatsApp order alerts, ratings discovery, refunds/disputes and production monitoring/backups.
4. **Future enhancement — Help & Support:** add a support entry point to customer, rider and merchant views so each role can submit queries and follow their own conversation history. Route every query into one shared admin inbox where admins can triage and reply, with role/participant authorization, unread/status handling and realtime updates. Keep support conversations separate from order customer/rider chat.
5. Rebuild/re-sync the Android app and add release signing/icons.
6. Keep running `npm test -w @nego/domain`, `npm run verify`, the release feature E2E and browser smoke checks after changes.
