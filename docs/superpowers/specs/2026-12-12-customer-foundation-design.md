# Customer Foundation Design — Release 1

## Approved scope

Add first-class customer profile name and optional photo, a server-enforced four-address book, ordering for another recipient, immutable order delivery snapshots, a polished responsive account/checkout flow, and website Android/PWA installation actions. Rider/shop KYC and chat location sharing are separate later releases.

## Data and API

- `customer_profiles.display_name` remains the canonical customer name. Add private photo bytes/MIME and `updated_at`; never place image bytes in `/auth/me`, JWTs, sessions, or realtime events.
- Add `GET/PATCH /customer/profile`, `PUT/DELETE/GET /customer/profile/photo`, and `GET/POST /customer/addresses`, `PATCH/DELETE /customer/addresses/:id`. All require `CUSTOMER` and enforce ownership.
- Photos are multipart `photo`, JPEG/PNG/WebP only, maximum 2 MiB, with signature validation. Browser uploads are resized to at most 512 px and stripped of metadata through canvas. Retrieval is authenticated and `private, no-store`.
- Addresses contain label, line1, area, city, pincode, lat/lng, optional delivery instructions, optional recipient name/phone, and default flag. A database trigger and transactional service enforce at most four rows per customer. A partial unique index permits one default.
- Checkout accepts optional `recipient: { name, phone }`. The saved address supplies location/instructions; the explicit recipient overrides any recipient stored on that address. Ordering for someone never changes the purchaser profile.
- Every order stores recipient and complete delivery address/coordinates/instructions as a snapshot. Backfill existing orders before making snapshot coordinates required where an address exists. Detail, rider and route reads use snapshots rather than live address rows.
- Checkout rejects missing addresses and addresses owned by another customer. Both fixed-price and selected-offer paths revalidate an approved, active, open shop and use the same snapshot logic.

## UI

- **You → Profile** shows editable customer name, optional authenticated photo with initial fallback, saved-address count, add/edit/delete/default controls, and reusable map-pin editor.
- Address editing supports current GPS and a draggable Leaflet pin. Validation and serviceability errors remain visible and non-destructive.
- Checkout uses selectable address cards and **For me / For someone else**. Recipient fields are required only for the latter; a hint explains that the purchaser shares the delivery code initially.
- Home and You show a dismissible **Get the nego app** card outside native Android, with a stable GitHub Releases APK link and browser install action when `beforeinstallprompt` is available.
- Preserve the dark/magenta identity, session-generation protections, responsive layout, keyboard focus, labels, 44 px touch targets, and reduced-motion support.

## Verification and rollout

Test profile/photo authorization and file validation, four-address concurrency/default/ownership rules, recipient validation, foreign-address rejection, selected-offer shop revalidation, and address edit/delete preservation. Run existing domain and full API E2E regressions, web/API typechecks, responsive browser checks, Android build, public deployment smoke tests, then commit/push only this release. Do not commit APK binaries or unrelated untracked files.
