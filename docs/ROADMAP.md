# nego — Product roadmap (post-Release 3)

**Last updated:** 2026-12-13 · **Owner:** product owner decisions recorded inline.
Source: competitive review vs Zepto / Instamart / Blinkit (`docs/zepto-competitive-reference.md` + `docs/HANDOFF.md`), adapted to nego's customer-driven price-discovery model.

## Wave 1 — Release 4: rider availability & full-journey tracking
**Status:** implemented and verified on branch `release/rider-availability-tracking` (commits `d0c7216`…`c735018`); release steps (deploy/APK/push) in progress at time of writing.
Spec: `docs/superpowers/specs/2026-12-13-rider-availability-tracking-design.md` · Plan: `docs/superpowers/plans/2026-12-13-rider-availability-tracking.md`.
- `GET /discovery/riders/count?shopId&radiusM` (CUSTOMER/MERCHANT) — free riders near a shop, default 2 km (clamped 100–10 000 m). "Free" = online + KYC-approved + located + no active job.
- `GET /discovery/riders?lat&lng&radiusM&limit` — coarse list (name, vehicle, rating, busy, 500 m distance band; never coordinates/ids).
- Order tracking exposes the rider's live pin for the **whole post-acceptance journey** to **customer and shop owner**; `rider.location.updated` emitted to both on the shop-bound leg too.
- UI: home "Nearby riders" section, cart checkout pill, order-detail availability pill + leg labels, merchant "Riders nearby" KPI + live pin on own orders.
- Migration `013` (rider geo index). Domain rules `canSeeRiderLiveLocation` / `isRiderBusyStatus`.
- Also in this wave: **ETA promise per shop** ("Delivery in ~N min" from prep + distance + free-rider count) and **milestone SMS** (needs real Twilio key — external blocker).

## Wave 2 — trust & post-purchase
Search upgrades (autosuggest, recents, filters), POD photo at delivery, instant reviews with verified badge + photos, report-issue/refund flow on delivered orders, **Help & Support inbox** (one admin inbox, separate from order chat — product-owner approved, see HANDOFF §13), quick-add steppers + bottom cart bar.

## Wave 3 — retention & monetization
Wallet/cashback, coupons, referral, one-tap reorder, favorites/wishlist, scheduled (subscription) orders, delivery slots, rider tip (ledger change — paise-integer care), merchant analytics (daily sales, top products, low-stock alerts), rider demand/earnings insights.

## Wave 4 — platform hardening
Media (shop/product/customer photos) from Postgres to R2 + CDN with config-flag fallback; push notifications (Capacitor Push), offline cart, app badge; API rate limiting; monitoring/backups; stable API domain replacing the quick tunnel.

## Wave 5 — go-live polish (product owner, 2026-12-13)
1. **Remove every demo badge/label** so the app looks totally live (OTP dev-code hints, "demo payment"/UPI-stub UI, KYC test-mode banners, any "DEMO" chips) — dev conveniences stay config-gated (`OTP_DEV_MODE`, `KYC_TEST_MODE`), never visible in the default build.
2. **Global product list for inventory:** any shopkeeper can add inventory by reusing a product from the global catalogue (search + pick) or creating a new global product, then setting their own price and stock on their listing.

## External blockers (need the owner)
- Real Razorpay keys + webhook; Twilio key with Messaging permission (current key 401/8001); production KYC gates (admin OTP off, strong JWT secret, KYC_MASTER_KEY, HTTPS/backup confirmations).
- An Android handset for native GPS + Share → nego validation (ADB shows no device here).
- The `nvapi-…` NVIDIA key pasted in chat on 2026-12-13 was told to be revoked/rotated — confirm done.

## Model/harness note
`nvidia/moonshotai/kimi-k3.1-pro` returns 404 "Function id … not found in account …" — deprovisioned server-side (verified by direct `opencode run` tests on 2026-12-13). Working alternatives verified: `nvidia/mistralai/mistral-large-4-1t-a52b` (used for releases), `nvidia/z-ai/glm-5.3-flash`; `opencode-go/kimi-k3.1-pro` hits the Go weekly limit; `openrouter/*` key has no credits. Stay on an uncapped model for build sessions.
