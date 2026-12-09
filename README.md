# nego

**Your neighbourhood. Your price.**

A hyperlocal, three-sided commerce marketplace connecting customers,
neighbourhood shops and independent delivery partners. Its differentiation is
**customer-driven price discovery**: buy at a listed price, make a price offer,
or request competing quotations from nearby shops.

Initial market: Chennai, Tamil Nadu. Initial shop-discovery radius: 1 km.

## Repository layout

```
apps/web/              Mobile-first React app (Vite) — customer, merchant, rider,
                       admin surfaces — with an Android shell via Capacitor
services/api/          NestJS modular monolith (the shared backend)
packages/domain/       Pure business logic: money, geo, landed cost, offer
                       ranking, state machines
services/api/migrations/   Versioned SQL schema (001_init.sql)
docs/                  Architecture, schema, API, bidding engine, build report
```

## Quick start

```bash
npm install
cp .env.example .env

# Start Postgres (earthdistance, not PostGIS — see docs/ARCHITECTURE.md)
docker compose -f infrastructure/docker/compose.yaml up -d
npm run db:migrate -w @nego/api
npm run db:seed    -w @nego/api

# API  (http://localhost:3000/api/v1)
npm run dev:api

# Web  (http://localhost:5173, proxies /api and /socket.io to the API)
npm run dev -w @nego/web
```

`DATABASE_URL` defaults to `postgresql://nego:nego@localhost:5433/nego`. OTP is
in dev mode (`OTP_DEV_MODE=true` returns `devCode` `123456`); demo accounts are
printed by the seed.

## Verify

```bash
npm test -w @nego/domain        # pure-logic tests, no database
npm run verify                  # full E2E: auth → bid → offer → order → delivery → settlement
```

## Android build

The same web app ships as an installable Android app (Capacitor):

```bash
npm run build -w @nego/web
cd apps/web
npx cap sync android
cd android
gradlew assembleDebug          # android/app/build/outputs/apk/debug/app-debug.apk
```

The native app resolves the API origin at runtime (`apps/web/src/lib/config.ts`):
the Android emulator uses host loopback `10.0.2.2:3000`; a physical device sets
its computer's LAN address in **You → Connection**.

## IIS hosting

The production web build is a static site that talks to the Node API directly
(CORS is enabled), so no reverse proxy is needed.

```bash
npm run build -w @nego/web       # produces apps/web/dist (includes web.config)
powershell -ExecutionPolicy Bypass -File infrastructure\iis\deploy-iis.ps1
```

The script (self-elevating) creates the `nego` app pool + site on `:8080` with
SPA fallback. The app targets the API at `http://<same-host>:3000`, so start the
API first (`npm run dev:api`) and keep it running.

## Principles (from the master plan)

- Bidding is optional; fixed-price shopping stays easy.
- Compare **total landed cost**, never product price alone.
- Money is integer paise; timestamps are UTC.
- Explicit order states with auditable transitions; clients never set status directly.
- Stock is reserved at order confirmation, not while browsing.
- Modular monolith first; extract services only when scale demands it.
