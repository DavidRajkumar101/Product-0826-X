# Precise Chat Location Design — Release 3

## Scope

Add participant-only structured location messages with current GPS, Google Maps link import/paste, preview and pin adjustment, and **Open in Google Maps**. On Android, Google Maps **Share → nego** opens a confirmation preview in the relevant order chat without auto-sending. Preserve text/voice chat and Release 1/2 behavior. No Google Maps SDK, API key, billing, or Capacitor upgrade.

## Backend

### `LOCATION` messages

Migration `010_chat_locations.sql` extends `order_messages.kind` with `LOCATION` and adds nullable latitude, longitude, accuracy, source and Google Maps URL columns. A location row has no audio; label is bounded to 200 characters. Source is `GPS`, `GOOGLE_MAPS`, or `MANUAL`.

`POST /orders/:orderId/messages/location` accepts `{ lat, lng, label?, source, accuracyM? }`. The service reuses participant authorization and idempotency, validates finite coordinate/accuracy ranges, constructs the Google Maps URL server-side, and returns/publishes only the structured location DTO. Existing text/voice DTOs remain compatible.

### Safe Google Maps URL resolution

`POST /locations/resolve` accepts a map URL for authenticated CUSTOMER/RIDER users. It:

- Requires HTTPS and exact Google Maps allowlisted hosts (`google.com` subdomains, `maps.app.goo.gl`, `goo.gl`).
- Parses coordinates and labels from standard query/path forms without network access when possible.
- Uses bounded manual redirects for shortened links, an 8-second timeout, maximum 512 KiB response, public-IP checks and a maximum of four redirects. Redirects to non-Google/private/local destinations are rejected.
- Never accepts credentials, file/data URLs, arbitrary redirect targets or private IP literals. Link contents are data, not instructions.
- Returns coordinates/label/source URL, or `requiresPin: true` with a clear manual-adjustment result instead of guessing a building centroid.

## Web composer

The chat attachment sheet offers **Current GPS**, **Paste Google Maps link**, and on native Android **Import shared Google Maps link**. Every option opens a Leaflet confirmation preview before sending. Users can drag/click the pin or edit coordinates, inspect GPS accuracy/source/label, and then send the structured message. A location bubble shows a compact map, label/source and **Open in Google Maps** using the server-generated URL.

The composer revokes state on close/order/account switch, never auto-sends a shared link, preserves text/voice flows, and has accessible labels and 44 px controls. GPS errors remain visible. Map tiles use existing OSM/Leaflet support.

## Capacitor 6 Android share receiver

Add `ShareTargetPlugin.java` and register it in `MainActivity`. The manifest accepts `SEND text/plain`. The plugin:

- Accepts only bounded shared text, queues the latest value for cold starts, emits `sharedText` when running, and exposes `getSharedText()` once.
- Does not read files, contacts, Aadhaar, or other intents; no new permissions.
- Keeps the current activity rather than navigating to an untrusted URI.
- Opens the order-chat location confirmation with the shared map link. The user still previews/adjusts/sends manually.

A TypeScript wrapper registers the native plugin and safely no-ops on web. Cold start and warm event delivery are covered by native/source checks and handset validation remains required.

## Verification

Test direct Google URL forms, shortened/redirect/private/SSRF rejection, response bounds, location DTO authorization/validation/idempotency/realtime, composer preview/send/Google handoff, and native build/manifest/plugin source. Run all 202 API checks, web build, browser order chat, Android build and public E2E before a separate commit/push/APK release. Actual Android **Share → nego** behavior requires a handset.
