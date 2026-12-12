# Customer Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship customer profiles/photos, four saved addresses, recipient checkout with immutable delivery snapshots, and website app installation as one independently verified release.

**Architecture:** Add a customer module for authorized profile/address mutations and private photo streaming. Resolve and lock the customer-owned delivery address inside checkout, then copy its values plus recipient overrides into order snapshot columns consumed by every detail/map path. Build reusable React profile/address/map/install components without changing session or marketplace conventions.

**Tech Stack:** NestJS, PostgreSQL plain SQL, Multer, React 19, TypeScript, Leaflet, Capacitor 6, existing E2E/browser/Android/Cloudflare pipelines.

**Spec:** `docs/superpowers/specs/2026-12-12-customer-foundation-design.md`

## Global Constraints

- Money remains integer paise; timestamps UTC; order transitions server-decided.
- Maximum four addresses is enforced by the database and backend, not only the UI.
- No profile-photo bytes in `/auth/me`, JWT/session storage, logs, or realtime payloads.
- Address ownership and shop availability are revalidated server-side on every checkout path.
- Recipient orders keep purchaser `customer_id`; delivery codes are shared manually for now.
- Use the existing public API and GitHub Releases; no APK binary or secrets in Git.

## Review Focus

- Concurrent fifth-address inserts: exactly four survive (Task 1, Step 4).
- Foreign/deleted address checkout: rejected without stock or order changes (Task 2, Steps 1–4).
- Address edit/delete after checkout: old recipient, coordinates and route remain unchanged (Task 2, Steps 1–4).
- Expired session during photo/profile mutation: one refresh and safe retry, never replay after account switch (Task 3, Step 5).
- Native app and narrow viewport: no redundant APK card or horizontal overflow; all controls labelled (Tasks 3–4).

---

### Task 1: Customer schema, profile/photo and address API

**Files:**
- Create: `services/api/migrations/006_customer_foundation.sql`
- Create: `services/api/src/modules/customer/{customer.module.ts,customer.controller.ts,customer.service.ts,photo.ts}`
- Modify: `services/api/src/app.module.ts`, `services/api/src/modules/auth/auth.service.ts`
- Test: `services/api/scripts/verify.mjs`

**Interfaces:**
- Produces: `AddressInput`, `RecipientInput`, customer profile/address endpoints specified in the design; `/auth/me` adds `customer.has_photo` and address recipient/instruction fields without photo bytes.
- Database trigger `enforce_customer_address_limit()` and unique partial default index enforce invariants independently of UI.

- [x] **Step 1: Add failing E2E checks** for empty-name rejection, profile rename, non-customer denial, invalid photo signature, authenticated photo round-trip, address CRUD/default, four-address limit, foreign-address update/delete denial, and no photo bytes in `/auth/me`.
- [x] **Step 2: Run the focused new checks and confirm the expected 404/schema failures.**
- [x] **Step 3: Implement migration and customer module.** Use transactions with `pg_advisory_xact_lock(hashtext($customerId))`, normalized phone validation, UUID ownership predicates, multipart memory limits, magic-byte MIME checks, and private content headers.
- [x] **Step 4: Run migration and focused E2E; require all Task 1 checks and concurrent-fifth-insert rejection to pass.**

### Task 2: Recipient checkout and immutable snapshots

**Files:**
- Modify: `services/api/src/modules/orders/orders.controller.ts`, `services/api/src/modules/orders/orders.service.ts`
- Modify: `services/api/migrations/006_customer_foundation.sql`
- Test: `services/api/scripts/verify.mjs`

**Interfaces:**
- Consumes: Task 1 address rows and `RecipientInput { name: string; phone: string }`.
- Produces: checkout `recipient?`; order detail `address` and `recipient` projections backed exclusively by order snapshot columns.

- [x] **Step 1: Add failing E2E checks** for recipient validation, foreign/missing address rejection, recipient snapshot on fixed and offer checkout, shop-status revalidation, and unchanged detail/route after address edit/delete.
- [x] **Step 2: Run focused checks; confirm current live-address/ownership behavior fails them.**
- [x] **Step 3: Implement a single transactional delivery resolver and snapshot insert.** Backfill old rows in the migration; make new address/coordinate snapshots mandatory; calculate distance from resolved coordinates, including paid-order finalization.
- [x] **Step 4: Run focused checks and full `npm run verify`; require no stock/order side effects on rejected checkout and all existing checks to pass.**

### Task 3: Profile, address book and checkout UI

**Files:**
- Create: `apps/web/src/lib/customer.ts`, `apps/web/src/components/{ProfileEditor.tsx,AddressBook.tsx,AddressEditor.tsx,PinMap.tsx}`
- Modify: `apps/web/src/pages/Auth.tsx`, `apps/web/src/pages/Cart.tsx`, `apps/web/src/styles.css`
- Modify: `apps/web/src/lib/api.ts` only to add session-safe multipart support

**Interfaces:**
- Consumes: Tasks 1–2 APIs and existing `useLocation`, `api`, auth session generation.
- Produces: reusable `Address`, `CustomerProfile`, `AddressDraft` types and controlled profile/address/checkout components.

- [x] **Step 1: Add browser assertions** for name/photo editing, four-address capacity, add/edit/delete/default, GPS/draggable pin, keyboard labels, recipient conditional fields, and account-switch/no-replay behavior.
- [x] **Step 2: Confirm the assertions fail against the current account/checkout UI.**
- [x] **Step 3: Implement private image loading/upload, responsive address management and recipient checkout.** Revoke object URLs, resize through canvas, preserve form values on errors, and derive initial selection from the default address.
- [x] **Step 4: Run `npm run build -w @nego/web` and browser checks at mobile/desktop widths; require no overflow or inaccessible unnamed controls.**
- [x] **Step 5: Re-run expired-token/logout/account-switch regressions for JSON and multipart requests.**

### Task 4: Install card, release verification and deployment

**Files:**
- Create: `apps/web/src/components/AppInstallCard.tsx`, `apps/web/public/{sw.js,icon-192.png,icon-512.png}`
- Modify: `apps/web/src/pages/Home.tsx`, `apps/web/src/pages/Auth.tsx`, `apps/web/src/main.tsx`, `apps/web/public/manifest.webmanifest`, `apps/web/src/styles.css`
- Update: `docs/HANDOFF.md`

**Interfaces:**
- Produces: stable `https://github.com/DavidRajkumar101/Product-0826-X/releases/latest/download/nego-android.apk` action and optional bounded `beforeinstallprompt` flow, hidden in native Android.

- [x] **Step 1: Add browser assertions for web/native/dismissed/install-prompt states and valid manifest icons/service worker.**
- [x] **Step 2: Implement install UI and network-only service worker; do not cache API/private responses.**
- [x] **Step 3: Run domain tests, full API E2E, root/web typechecks, `git diff --check`, and a fresh independent release review; fix blockers.**
- [x] **Step 4: Migrate/restart the API, deploy Cloudflare, run public profile/address/order regressions, sync/build Android, publish `nego-android.apk` to GitHub Releases, and verify the public download.** Stable redirect plus GitHub state/size/SHA-256 matched; the asset host timed out locally, so handset download remains documented for a reachable network.
- [x] **Step 5: Record evidence/limitations in HANDOFF and SIM, commit Release 1 only, push `master`, and verify remote commit equality.**
