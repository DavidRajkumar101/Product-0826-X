# Platform tech-debt pass (2026-12-13, branch `release/platform-tech-debt`)

Senior-architect pass over the codebase after Waves 1–5. Two tracks: **platform
fixes** (shipped here) and a **business-module correctness audit** (verdicts at
the bottom; independent AI review + manual read of `packages/domain`).

## Fixed in this pass

| # | Observation | Fix |
| --- | --- | --- |
| 1 | Rate limit was an in-memory `Map` — breaks the moment a second API replica runs | Migration `017` adds `rate_limit_buckets`; `RateLimitGuard` now does one atomic upsert per mutating request in Postgres (default `RATE_LIMIT_STORE=db`), fixed-window semantics, hourly self-pruning. `RATE_LIMIT_STORE=memory` keeps the old per-process behavior for tests |
| 2 | CORS was `origin: true` on both HTTP and the socket gateway | `CORS_ORIGINS` env allowlist (comma-separated) applied in `main.ts` and the `/rt` gateway; unset keeps legacy allow-any (dev), but `AppConfig.validate()` now **fails startup in production** when it's unset |
| 3 | Default JWT secret `dev-only-change-me` would boot happily in production | `AppConfig.validate()` refuses to start when `NODE_ENV=production` and `JWT_SECRET` is unset/default, `OTP_DEV_MODE` is on, or `PAYMENTS_DEMO_MODE` is on |
| 4 | Socket auth accepted any JWT — a leaked **refresh** token could open a realtime room | `RealtimeGateway.handleConnection` now requires `typ === "access"`, same as the HTTP guard |
| 5 | No 5xx alerting — `/metrics` is admin-only and nothing pages anyone | `ALERT_WEBHOOK_URL` env: `AllExceptionsFilter` POSTs a JSON alert per 5xx (fire-and-forget, never blocks the response) |
| 6 | No DB backups anywhere | `npm run db:backup` → `infrastructure/windows/backup-db.ps1`: locates `pg_dump` (PATH → `C:\tools\pgsql-17` → Program Files → running-process dir), custom-format dump to `C:\Users\aks\.nego\backups`, keeps newest 14. Tested live: 9.7 MB dump written. Schedule it via Task Scheduler for nightly runs |
| 7 | API had a dead test script (`exit 0`) while a real `node:test` spec sat in `src/modules/chat/chat.service.spec.ts`, never executed | `@nego/api` test script is now `vitest run`; the chat spec was ported to vitest (23 tests) plus 3 new suites (`test/razorpay-signature`, `test/media-driver`, `test/crypto`) — **29/29 pass**. Root gains `npm run test:api` |

## Verified after the fixes

- `@nego/api` build clean; `npm test -w @nego/api` 29/29; `npm test -w @nego/domain` 31/31
- `npm run verify` → **VERIFY OK**, including the wave-4 check "burst trips the rate limit with 429" now exercising the Postgres store
- Live: migration `017` applied, API task restarted, health OK on :3000 and via the tunnel; backup script run once successfully

## Business-module audit verdict ("will it work?")

Reviewed: `packages/domain` (state machines, money, landed-cost, bidding rules,
retention rules, geo) and the API modules that execute them (orders, wallet,
payments, delivery, bidding, catalog, auth, ledger).

- **State machines — WILL WORK.** `state-machines.ts` is an explicit
  transition table with per-transition actor roles; clients only propose, the
  server asserts via `assertTransition`. All money is integer paise
  (`money.ts`, `landed-cost.ts`) with 31 domain tests covering the wave-2/3
  rules.
- **Payments — WILL WORK (once real keys exist).** Razorpay verify does
  HMAC `timingSafeEqual` + server-side fetch + amount/currency/status checks,
  and `finalizePaidOrder` re-checks everything under `FOR UPDATE` row locks;
  webhook is public-by-route but HMAC-authenticated. Demo gateway is refused
  when Razorpay is enabled. New unit tests pin the signature verifier.
- **Wallet/coupons/slots/tip — WILL WORK.** Wave-3 rules live in the domain and
  are enforced inside the checkout transaction (coupon row `FOR UPDATE`,
  wallet row locked, debit capped at payable, slot capacity counted per day);
  covered by 45 wave-3 e2e checks.
- **Idempotency — WILL WORK across processes.** DB-backed records + advisory
  xact lock; same key + different body is rejected.
- **Realtime — WORKS WITH CAVEATS.** Notification-only by design (clients
  refetch over HTTP); rooms are role-scoped after this pass's access-token
  check. Caveat: single-process socket.io — multi-replica needs the Redis
  adapter (noted below).

## Remaining known debt (not blocking single-replica go-live)

1. Socket.io is single-process — add `@socket.io/redis-adapter` when scaling out.
2. Product images still hot-link Unsplash's CDN — move to R2 when credentials land (media driver already supports it).
3. `Db.reset()` truncate list predates waves 2–4 tables (seed has its own list) — cosmetic, tests don't rely on it.
4. OSRM uses the public demo router — self-host or use a managed instance in production (`OSRM_BASE_URL`).
5. Rate limiting is now fixed-window (was sliding) — a client can get 2× the limit at a window edge; acceptable at 120/min, revisit if limits tighten.
6. External blockers unchanged: Twilio key, Razorpay keys + webhook, R2 + stable domain, KYC production gates, physical handset, revoke the leaked `nvapi-` key.
