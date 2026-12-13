# nego — Wave delivery log (target → solution → verification)

Each wave ships on its own branch (`release/…`), is verified locally + publicly, and is documented here so an independent reviewer can re-check code and tests against this file. Machine-readable roadmap: `docs/ROADMAP.md`.

## Wave 1 — Release 4: rider availability & full-journey tracking
**Branch:** `release/rider-availability-tracking` (`addcb94`) · **APK release:** `v0.5.0-rider-visibility`

- **Target:** customers see free-rider counts near a shop at order time; after a rider accepts, customer AND shop owner track the full journey (to shop → pickup → to customer) with a live pin; home "Nearby riders" browse list; 390 px / 44 px a11y; exact rider coords never exposed outside an accepted order.
- **Solution:** domain rules `LIVE_TRACKING_JOB_STATUSES`/`canSeeRiderLiveLocation`/`BUSY_DELIVERY_STATUSES` (`packages/domain/src/state-machines.ts`); migration `013` (rider geo partial index); `GET /discovery/riders` + `/discovery/riders/count` (CUSTOMER/MERCHANT, default 2000 m clamp 100–10 000, 500 m distance bands, no coords/ids); `/orders/:id/tracking` widened to MERCHANT with `job_status` and pin gated by the domain rule; `rider.location.updated` emitted to customer AND shop rooms on the shop-bound leg; web: Home section, Cart pill, Orders leg labels + pre-assignment pill, Merchant KPI + live pin. Design: `docs/superpowers/specs/2026-12-13-rider-availability-tracking-design.md`.
- **Tested:** domain 18/18 (`rider-visibility.test.ts`); `npm run verify` **VERIFY OK** 243 checks incl. 24 new (401 matrix, invalid/unknown shop, radius clamp, banded distances, no `lat`/`lng` keys, busy flag, null pin pre-acceptance, merchant 200 pin, foreign 403, socket delivery to both rooms); public tunnel checks (count shape, live rider 1/1 with banded item, revert 0/0); web build `index-C9e-Ei64.js` deployed as CF version `c2c01452-50e5-4708-9625-d69e339dbf42`; APK 5,978,510 B SHA-256 `8FCEFEF8…E04D400` on release `v0.5.0-rider-visibility` (`releases/latest` verified via API).

## Wave 2 — trust & post-purchase
**Branch:** `release/wave-2-trust` · status: in progress

(entries appended as shipped — see git log on the branch)

## Wave 3 — retention & monetization
status: pending

## Wave 4 — platform hardening
status: pending

## Wave 5 — go-live polish (demo-badge removal + global product inventory)
status: pending — scope (product owner): (1) remove all demo badges/labels so the app looks totally live, dev conveniences config-gated only; (2) shopkeepers add inventory by reusing the global product list or creating a new global product, with their own price/stock per listing.
