# Open items — parked (2026-12-14)

Everything below is **not code work** — it is blocked on owner-provided
credentials, hardware, or a founder decision. The codebase itself is shipped
and verified: Waves 1–5 on their `release/…` branches, platform tech-debt +
business-module audit fixes on `release/platform-tech-debt` (`3b46233`),
`VERIFY OK`, domain 31/31, API unit 29/29. Details: `docs/WAVES.md`,
`docs/TECH_DEBT.md`, `docs/HANDOFF.md`, `docs/GO_LIVE_PLAN.md`.

## Credentials / external services (owner: David)

| # | Item | Blocks | Where it's needed |
| --- | --- | --- | --- |
| 1 | Real Twilio key (current one returns 401/8001) | Real OTP SMS; ETA/milestone SMS in Phase 2 of the go-live plan | `TWILIO_*` env; `SmsService` falls back to dev codes when unconfigured |
| 2 | Razorpay key id + secret **and** webhook signing secret | Real online payments + refunds (refund path is built: `RazorpayService.refundPayment`, driven on cancel/issue) | `RAZORPAY_*` env; webhook route is HMAC-verified already |
| 3 | Cloudflare R2 credentials + a stable `api.<domain>` (runbook ready) | Product images off the Unsplash hot-link; permanent API URL for the APK | `R2_*` env + media driver; `docs/STABLE_API_DOMAIN.md` |
| 4 | Revoke the leaked `nvapi-` key | Security — the key is exposed and must be treated as compromised | Provider console |
| 5 | KYC production gates | Rider/merchant KYC in production mode (fail-closed gate already built) | `KYC_MASTER_KEY` + non-default `JWT_SECRET` + HTTPS/backup confirmations |
| 6 | Physical Android handset | Native GPS + Share-sheet validation on a real device | — |
| 7 | Native Hindi/Tamil language review | Production sign-off for the implementer-authored Wave 10 customer copy | Native-speaker review; English fallback remains available |

## Founder decisions (tracked in `docs/GO_LIVE_PLAN.md`)

- **D1 — wallet vs. L3 (RBI payment-aggregator risk):** keep the wallet as
  escrow with a licensed partner before public launch, or refund/credit back
  to the original payment method and shrink the wallet to pass-through?
  Decides how Phase 2 wires refunds (code already supports both paths).
- **D2 — default buy flow:** one-tap "buy at shop price" as the default,
  bidding secondary? Small UI change, recommended by the M3 finding.

## Production hardening checklist (when 1–5 land)

`NODE_ENV=production` + strong `JWT_SECRET` (≥32 chars, non-default) +
`CORS_ORIGINS` allowlist + `OTP_DEV_MODE=false` + `PAYMENTS_DEMO_MODE=false`
— startup already **fails fast** if any of these are unsafe in production.
Schedule `npm run db:backup` nightly via Task Scheduler (script tested,
keeps newest 14 dumps in `C:\Users\aks\.nego\backups\`).

## Known non-blocking debt (in `docs/TECH_DEBT.md`)

Single-process socket.io (needs Redis adapter at multi-replica) · Unsplash
product images until R2 · public OSRM demo router (`OSRM_BASE_URL`) ·
fixed-window rate limit can double-burst at a window edge · `Db.reset()`
truncate list predates waves 2–4 tables (cosmetic).
