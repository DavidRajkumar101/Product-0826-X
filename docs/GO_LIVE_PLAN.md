# nego go-live plan (from the Problem → Solution matrix)

**Date:** 2026-12-14 · **Source:** founder's Problem → Solution matrix (risk categories F/M/S/D/L) mapped against the shipped codebase (Waves 1–5 + platform tech-debt pass on `release/platform-tech-debt`).

## Where the codebase already covers the matrix

| Matrix item | State in repo |
| --- | --- |
| M3 bidding friction | `FIXED` checkout mode exists (buy at shop price) — default flow still bidding; **decision D2** |
| M2 delivery-fee refusal | per-shop `delivery_fee_paise` / `min_order_paise` config; free-over-threshold rule not built yet |
| M4 differentiation | bidding engine, wallet/coupons/referrals (Wave 3) — built |
| M5/D2 cluster deliveries | rider multi-drop **not built** — Phase 3 |
| S1 shop catalog | Wave 5 global product list + per-shop price/stock — built; concierge fallback |
| S2 0% commission first 10 shops | set `commission_bps = 0` in `platform_config` — no code |
| L2 cash | COD is first-class — built |
| D1 riders | availability tracking + KYC gates (Waves 1–2); backup partners = ops |
| L3 never hold customer funds | **⚠ open conflict — decision D1**: Wave 3 wallet holds funds (top-ups already disabled when Razorpay is live; refunds/referrals still credit wallet) |
| L1 legal | sole prop + PAN; privacy/ToS pages — Phase 0 web task |
| F1/F2 founder execution | 2 h daily block + public accountability — founder process, not code |

## Open decisions (owner: David)

- **D1 — wallet vs. L3 (RBI payment-aggregator risk):** (a) keep wallet as escrow with a licensed partner before public launch, or (b) refunds/credits return to the original payment method (needs Razorpay refund API — blocked on keys) and the wallet becomes zero-balance pass-through. Decides the Phase 2 refund implementation.
- **D2 — default buy flow:** one-tap "buy at shop price" as default, bidding secondary? (M3 says yes; small UI change.)

## Phases

### Phase 0 — legal & ops setup (this week)
- Sole proprietorship + PAN; simple WhatsApp agreements with shops/riders (L1).
- Privacy policy + Terms of Service pages in the web app (L1).
- `commission_bps = 0` via platform_config (S2); COD as default payment (L2).
- Visit 15 shops, sign 5 (S1/S2/S3); recruit 3 backup delivery partners (D1).

### Phase 1 — 4-week concierge test (matrix Weeks 1–4, app as-is, feature freeze)
- Week 1: shop onboarding (above). Week 2: customer acquisition via WhatsApp groups/flyers/referrals (M1/M2). Week 3: fulfill 10+ orders end-to-end; you coordinate, shops only pack (S3); collect feedback (D1/D2/M3). Week 4: go/no-go review.
- **Go/no-go metrics:** ≥10 completed orders · ≥3 shops active weekly · ≥60% would-reorder · delivery fee accepted (else test free-over-₹500, M2).
- Run the app in dev mode (OTP dev logins, seeded catalogue) — no new waves during the test.

### Phase 2 — fix what the test breaks (prioritized by findings)
1. Refunds actually move money (audit finding O1) — destination per **D1**.
2. Payment amount basis unified: provider amount = `total + tip − wallet` (audit finding O2).
3. Delivery-job compare-and-swap + claim-order-before-job (audit V1/V2); state-machine gaps (admin cancel after pickup, OFFERS_RECEIVED cancel) (audit D1/D2).
4. Fixed-price default (D2); free-delivery-over-threshold rule; ETA promise + milestone SMS once Twilio key lands.

### Phase 3 — scale prep (blocked on owner-provided credentials)
- Razorpay keys + webhook · Twilio key · R2 + stable `api.<domain>` (runbook in `docs/STABLE_API_DOMAIN.md`) · KYC production gates · physical handset validation · revoke the leaked `nvapi-` key.
- Then: rider multi-drop clustering (M5/D2), production hardening (`NODE_ENV=production`, `CORS_ORIGINS`, strong `JWT_SECRET` — startup validation already built), nightly `npm run db:backup` via Task Scheduler.

## Standing rule from the matrix

The app is not the biggest risk — real orders, shops that fulfill, and delivery partners who show up are. Keep the 2 h daily execution block non-negotiable (F1) and ship one small win per week (F2).
