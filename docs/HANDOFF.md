# nego — Project Handoff

**Last updated:** 2026-12-11  
**Status:** Latest polished version is deployed publicly and pushed to **https://github.com/DavidRajkumar101/Product-0826-X**. Backend runs locally on this laptop behind IIS, exposed publicly through a Cloudflare quick tunnel. Docker is installed, but Cloudflare Containers requires Workers Paid, so it is not used for the current deployment.

---

## 1. Live URLs

| Surface | URL | Notes |
|---|---|---|
| Public storefront (Cloudflare Workers Static Assets) | **https://nego-web.nego-market.workers.dev** | Deployed and verified in browser: shops load and customer OTP login works |
| Public API (Cloudflare quick tunnel) | **https://estimate-slot-removable-harvey.trycloudflare.com** | Proxies to local Node API on `localhost:3000`; temporary quick-tunnel URL |
| API health | https://estimate-slot-removable-harvey.trycloudflare.com/api/v1/health | Returns `ok`, `service: nego-api`, `database: up` |
| IIS local hosting | `http://localhost:8080` | Static SPA served by IIS with SPA fallback |
| Local Vite dev server | `http://localhost:5173` | Dev server with `/api` and `/socket.io` proxy to `:3000` |
| Local API | `http://localhost:3000/api/v1` | NestJS modular monolith |
| Local database | `localhost:5433` | PostgreSQL 17.12, database `nego` |

**Important:** the `trycloudflare.com` URL is a quick tunnel, not a stable production hostname. If that tunnel stops or is restarted, its URL may change; the web app must then be rebuilt and redeployed with the new `VITE_API_BASE`.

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
  - fixed-price and selected-offer checkout;
  - idempotency-key replay and conflicting-body 409;
  - atomic stock reservation at checkout and stock restore on cancellation;
  - COD goes straight to `CONFIRMED`;
  - UPI starts `AWAITING_PAYMENT` (stub) and can be demo-confirmed via `POST /orders/:id/pay`;
  - merchant lifecycle `CONFIRMED → SHOP_ACCEPTED → PREPARING → READY_FOR_PICKUP`;
  - customer cancellation request and merchant approval.
- Delivery:
  - jobs offered to riders, compare-and-set accept;
  - accept → arrive → pickup OTP → start → delivery OTP;
  - explicit `POST /delivery/jobs/:id/start`;
  - active job statuses include customer-bound states so rider UI does not lose the job after pickup;
  - rider location posting and earnings.
- Settlement: on delivery, three ledger entries (SHOP = items − commission, RIDER = payout, PLATFORM = remainder) must sum to order total.
- Admin dashboard, shops/orders/config/ledger/audit views.
- Health at `/api/v1/health`.

## 4. Frontend behavior

- Customer: nearby shops, search, product listing, cart, COD/UPI checkout, order timeline/tracking, rotating delivery code.
- Bidding: target-price/quote builder, live offers with ranked factors, select and checkout.
- Merchant: live bid inbox, offer composer, order accept/pack/ready, pickup-code reveal, cancellation approval.
- Rider: available/active jobs, accept/arrive/pickup/start/deliver with OTP, availability toggle, location sharing, earnings.
- Admin: GMV/open bids/riders online/platform margin, live config, recent orders.
- Realtime namespace **`/rt`**, authenticated by the same JWT. The web socket client was fixed to use this namespace; prior default `/` namespace caused silent realtime failure.
- API responses set `cache-control: no-store` and Express ETag disabled to avoid browser 304/empty-body issues.

### Current UI theme

Storefront was re-themed to a Zepto-inspired **dark + magenta** palette:

- dark base `#101418`, card `#2e3642`, ink `#eaedf1`;
- magenta `#f9105e`, yellow `#f9d310`, green `#42b347`, red `#ed2724`;
- five-tab customer nav: Home, Cart (with count badge), Bids, Orders, You;
- verified in browser: dark body, magenta brand mark, cart badge;
- real product photos for 29 of 31 seeded products (Unsplash CDN), with emoji fallback for missing URLs;
- `framer-motion` animations on the hero, category chips, product/shop/offer cards, add-to-cart stepper, quantity bump, and bottom cart bar;
- animated banner carousel and horizontal `ProductRail` on Home, plus animated route transitions and a condensing sticky header;
- merchant **Inventory** tab to edit price, stock, availability, and open/close the shop (`pages/Inventory.tsx`);
- real OSRM road distance and ETA on order tracking (`GET /orders/:id/route`);
- live Leaflet/OpenStreetMap tracking (`components/OrderMap.tsx`) with shop, address, and rider markers;
- real OTP integration through the open-source SMS Gateway for Android, configured via `SMS_GATEWAY_URL` / `SMS_GATEWAY_USERNAME` / `SMS_GATEWAY_PASSWORD` (dev OTP remains the fallback).

The full storefront enhancement plan is in `docs/superpowers/plans/2026-12-10-rich-storefront.md`; remaining work includes richer carousel/banner layouts and further polish.

## 5. Android

Capacitor 6 Android project:

- Project: `apps/web/android`
- App ID: `com.nego.market`
- App label: `nego`
- `targetSdk 34`, `minSdk 22`, cleartext + INTERNET enabled for local HTTP API access.
- Debug APK: **`apps/web/android/app/build/outputs/apk/debug/app-debug.apk`** (~4.4 MB, verified with `aapt dump badging`).

Runtime API resolution lives in `apps/web/src/lib/config.ts`: emulator defaults to `http://10.0.2.2:3000`; physical devices use the **You → Connection** field for a LAN address or other API origin.

## 6. Windows / IIS operations

- PostgreSQL runs as Windows service **`nego-postgres`** under LocalSystem, auto-start, port `5433`, data directory `C:\Users\aks\.nego\pgdata`.
- API runs as boot-time scheduled task **`nego-api`** using `infrastructure/windows/start-api.ps1`; it waits for Postgres, sets `DATABASE_URL` and `OTP_DEV_MODE`, runs `node dist/main.js`, and restarts the process on exit.
- Public IIS exposure runs as boot-time scheduled task **`nego-tunnel`** (`infrastructure/windows/install-tunnel-service.ps1`), which starts `cloudflared tunnel --url http://localhost:8080 --no-autoupdate` on boot and logs to `C:\Users\aks\.nego\tunnel.log`. This keeps the laptop-hosted backend publicly reachable after restarts (quick-tunnel URL may still change).
- `infrastructure/windows/install-services.ps1` registers both; `restart-api.ps1` restarts the task.
- IIS site **`nego`** on `:8080` serves `apps/web/dist`; `infrastructure/iis/deploy-iis.ps1` creates the app pool/site and grants `IUSR` + `IIS_IUSRS` read access to the repo.
- `apps/web/public/web.config` provides SPA fallback and `.webmanifest` MIME type; copied into `dist` at build time.
- **IIS now also reverse-proxies the backend:** ARR was enabled via `infrastructure/iis/install-arr.ps1`; `web.config` rewrites `/api/v1/*` and `/socket.io/*` to `http://127.0.0.1:3000`. The frontend uses same-origin `/api/v1` on port 8080. Verified `http://localhost:8080/api/v1/health` and a full E2E order through the IIS proxy.

## 7. Cloudflare deployment performed

1. Installed `cloudflared` at `C:\tools\cloudflared\cloudflared.exe`.
2. Started quick tunnel to the local API:

   ```powershell
   C:\tools\cloudflared\cloudflared.exe tunnel --url http://localhost:3000 --no-autoupdate
   ```

   Current public tunnel URL: `https://estimate-slot-removable-harvey.trycloudflare.com`.
3. Built frontend with that API origin:

   ```powershell
   $env:VITE_API_BASE = "https://estimate-slot-removable-harvey.trycloudflare.com"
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
7. Verified public frontend (HTTP 200), API health, discovery shops, and customer OTP login in the browser.
8. Ran a full public end-to-end test through the quick tunnel: discovery → catalog → COD checkout → merchant accept/pack/ready → rider accept/arrive/pickup/start → delivery OTP → `COMPLETED`, with a balanced ledger (`PUBLIC E2E OK`).

**Do not commit credentials.** Wrangler OAuth tokens were used locally via the logged-in CLI and were not written into project docs/config.

## 8. Verification history

- `npm test -w @nego/domain` — **14 tests passed**.
- `node services/api/scripts/verify.mjs` — **81 checks passed, `VERIFY OK`**, including auth, discovery, catalog, bidding, idempotency, order lifecycle, rider lifecycle, codes, tracking, completion, ledger, earnings, admin, fixed price, cancellation/stock restore, UPI demo pay, and refresh rotation.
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
fe96c30 feat: re-theme storefront to Zepto dark/magenta
be666e6 add restart-api helper for the nego-api boot task
6dd03aa add Windows auto-start services (postgres service + api boot task)
8057b3d iis: grant IUSR+IIS_IUSRS read access and fix appcmd syntax
f5bd643 fix realtime socket namespace and add IIS hosting
cb15e04 nego: hyperlocal marketplace — modular monolith, web app, Android build
```

`wrangler.jsonc` and this handoff file are the deployment/handoff additions to commit next.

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

1. **Temporary backend URL:** replace the quick tunnel with a stable production API deployment or named tunnel + domain. A URL change requires rebuilding `apps/web` with a new `VITE_API_BASE` and rerunning `wrangler deploy`.
2. **Docker Desktop and WSL now work, but Cloudflare Containers requires Workers Paid:** after the laptop restart, `docker version` reports both client and server, and the API image builds successfully. Deployment then fails at activation with `401 Unauthorized: You do not have access to Cloudflare Containers. Deploying containers requires the Workers Paid plan`. Upgrade the plan to finish `wrangler deploy --config wrangler.api.jsonc`, or use the current quick tunnel / an alternative backend host. Wrangler may need `WRANGLER_DOCKER_BIN=C:\Program Files\Docker\Docker\resources\bin\docker.exe`.
3. **Storefront enhancement unfinished:** real product photos and the remaining Zepto-style layout/animation tasks are pending.
4. **Stubs:** OTP SMS is dev-only, UPI uses a demo confirmation endpoint, maps are static, ETA/distance is straight-line rather than routed.
5. **Offline/native:** product images (when added via hotlinks) need internet; release signing and production app icons are follow-ups.
6. **Production hardening:** custom domain + HTTPS, real SMS/payment providers, rate limits, Redis/BullMQ for multi-node scheduling, and production secrets management are still needed.

## 13. Recommended next steps

1. Finish the storefront plan (real product images, rich Zepto layout, animations).
2. Install Docker Desktop, then containerize and deploy the API + DB to Cloudflare Containers.
3. Replace the quick tunnel with that stable API URL and redeploy the frontend.
4. Re-run `npm test -w @nego/domain` and `node services/api/scripts/verify.mjs` after changes.
5. Rebuild/re-sync the Android app when the storefront changes are finalized.
