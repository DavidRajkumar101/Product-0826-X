# Current-location Address Display Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Replace the generic `Current location` label with a readable reverse-geocoded address and exact-coordinate fallback.

**Architecture:** Keep GPS acquisition and persistence in `location.tsx`. Add one bounded Nominatim lookup after a valid GPS result, then update the same location state so the header and discovery UI stay synchronized.

**Tech Stack:** React 19, TypeScript, Capacitor Geolocation 6, OpenStreetMap Nominatim, existing Vite/Cloudflare/Android build pipeline.

**Spec:** `docs/superpowers/specs/2026-12-12-current-location-address-design.md`

## Global Constraints

- One reverse-geocoding request per user-initiated GPS success; no polling or autocomplete.
- Address failure must not discard valid GPS coordinates or prevent shop discovery.
- No Google credentials, continuous tracking, or new backend endpoint.
- Rebuild with the current public `VITE_API_BASE`; run `npx cap sync android` before APK assembly.

## Review Focus

- GPS success + address failure: exact coordinates remain visible and discovery still runs (Task 1, Step 4).
- GPS denial: actionable permission error remains visible (Task 1, Step 4).
- Long addresses: header does not overflow and full text remains accessible (Task 1, Step 5).
- Malformed reverse-geocoding payload: coordinate fallback remains (Task 1, Step 4).
- Mobile restored session: expired access token refreshes and protected pages recover (Task 2, Step 2).

---

### Task 1: Reverse-geocoded location label

**Files:**
- Modify: `apps/web/src/lib/location.tsx`
- Modify: `apps/web/src/components/AppShell.tsx`
- Modify: `apps/web/src/styles.css`

**Interfaces:**
- Consumes: existing `Coords { lat: number; lng: number; label: string }` and `devicePosition()`.
- Produces: `reverseGeocode(lat: number, lng: number, signal?: AbortSignal): Promise<string>`; existing location consumers need no new props.

- [x] **Step 1: Reproduce the failing behavior**

  With GPS mocked to `12.9716, 77.5946` and Nominatim mocked to return `Mahatma Gandhi Road, Bengaluru, Karnataka, India`, click the location button. Expected before implementation: label remains `Current location` and no reverse request occurs.

- [x] **Step 2: Implement the bounded address lookup**

  Add `reverseGeocode` using `https://nominatim.openstreetmap.org/reverse`, `format=jsonv2`, `addressdetails=1`, and `zoom=18`. Return a non-empty `display_name`; reject malformed/error responses. Use an 8-second timeout.

- [x] **Step 3: Integrate without losing the coordinate fallback**

  After validating GPS, immediately persist label `Current location (12.97160, 77.59460)`. Await reverse geocoding, then persist the readable address on success. Keep the coordinate label on failure and do not set `locationError` for an address-only failure.

- [x] **Step 4: Verify success and failure cases**

  Browser-check readable-label persistence and a discovery request containing the GPS coordinates. Repeat with Nominatim returning 503 and malformed JSON; require coordinate labels and successful discovery. Repeat GPS denial; require the existing permission alert.

- [x] **Step 5: Verify long-address layout**

  Add ellipsis only to the top-bar strong label and expose the full address via the button `title`; keep full text in nearby-shops context. Check mobile-width horizontal overflow is false.

### Task 2: Build, regress, and deploy

**Files:**
- Modify generated Android assets through Capacitor sync; do not hand-edit generated bundles.
- Update: `docs/HANDOFF.md`

**Interfaces:**
- Consumes: Task 1 behavior and the already implemented `api()` refresh/retry path.
- Produces: verified Cloudflare/IIS web release and synced Android debug APK.

- [x] **Step 1: Run static verification**

  Run `npm run typecheck` and a production `npm run build -w @nego/web` with the current public API base. Require exit code 0.

- [x] **Step 2: Run original mobile-session regression**

  Store an invalid access token with a valid refresh token; open Orders. Require `/auth/refresh` 201, retried Orders 200, Bids 200, and no stale error. Check order detail/map loads with the recovered session.

- [x] **Step 3: Build Android and verify packaged configuration**

  Run `npx cap sync android` and `gradlew.bat assembleDebug`. Require `BUILD SUCCESSFUL`, current public API text in packaged assets, geolocation plugin sync, and both location permissions in the merged app manifest.

- [x] **Step 4: Deploy and verify publicly**

  Restart IIS API, deploy `wrangler.jsonc`, repeat address success/fallback and session recovery on `https://nego-web.nego-market.workers.dev`, and record evidence in `docs/HANDOFF.md`.

- [x] **Step 5: Commit and push**

  Review `git diff --check` and secrets, commit source/design/plan/package changes, and push `master` to `DavidRajkumar101/Product-0826-X`.
