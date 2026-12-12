# Premium Commerce Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a polished premium storefront, real road-route tracking, Razorpay payments with safe demo fallback, and secure customer/rider text and voice chat.

**Architecture:** React/Vite lazy routes and reusable motion components consume the existing NestJS API. OSRM supplies GeoJSON paths, Razorpay signatures are verified server-side, and order messages/voice bytes are stored in PostgreSQL with Socket.IO notifications.

**Tech Stack:** React 19, TypeScript, Framer Motion, Leaflet, NestJS, PostgreSQL, Razorpay REST/Checkout, Socket.IO.

**Spec:** `docs/superpowers/specs/2026-12-11-premium-commerce-design.md`

## Global Constraints
- Money remains integer paise; timestamps UTC; server decides transitions.
- No ORM; schema changes are ordered SQL migrations.
- Real gateway credentials are environment-only; demo E2E must work without them.
- No customer/rider message or audio may be accessible to another order's participants.

## Review Focus
- Invalid Razorpay signatures must never confirm an order (Task 3 signature test).
- A rider from another order must not read/send chat or audio (Task 4 authorization test).
- Rider location updates must preserve a manually adjusted map viewport (Task 2 browser check).
- Missing product images and voice recording denial must leave usable fallbacks (Tasks 1 and 4 browser checks).
- Repeated payment verification or message submission must not duplicate effects (Tasks 3 and 4 API checks).

### Task 1: Premium responsive customer journey
**Files:** `apps/web/src/styles.css`, reusable components, Home/Shop/Cart/Auth pages, `App.tsx`.
- [x] Add the premium design system, animated ambient background, image-led product cards and responsive grids.
- [x] Add dynamic greeting, banner/carousel, category discovery, rich shop shelf and checkout.
- [x] Lazy-load non-home routes and preserve reduced-motion behavior.
- [x] Run `npm run build -w @nego/web` and browser smoke checks with no console errors.

### Task 2: Dark real-route order map
**Files:** `osrm.service.ts`, `orders.service.ts`, `OrderMap.tsx`, `Orders.tsx`, `styles.css`.
- [x] Return full OSRM GeoJSON geometry with distance/ETA.
- [x] Render CARTO dark tiles, route casing/line, participant pins, rider pulse and recenter control.
- [x] Build and verify geometry plus live update behavior on an actual order.

### Task 3: Razorpay payment integration
**Files:** payment provider/module, order payment controller/service, configuration, migration if required, checkout/tracking UI and tests.
- [x] Add environment-driven Razorpay configuration and server order creation.
- [x] Verify `razorpay_order_id|razorpay_payment_id` HMAC signatures server-side before the existing confirmation transaction.
- [x] Add Razorpay Standard Checkout browser flow with a demo fallback.
- [x] Test valid/invalid signatures and run API/domain verification.
- [x] Add exact raw-body webhook verification, durable deduplication and idempotent capture finalization.

### Task 4: Order text and voice chat
**Files:** chat module/migration, order detail and rider UI, chat components and tests.
- [x] Add participant-authorized message list/send endpoints and bounded voice upload/download.
- [x] Emit `order.message.created` to customer and assigned rider.
- [x] Add real-time chat UI, MediaRecorder voice capture, preview and authenticated audio playback.
- [x] Verify authorization, recording fallback, typecheck and full E2E.

### Task 4b: Admin-moderated mutual feedback
- [x] Add all six customer/shop/rider feedback directions with 1–5 ratings and comments.
- [x] Require admin approval before publication or aggregate changes; support rejection notes and edit-resubmission.
- [x] Add participant forms and admin moderation UI with stale-request protection.
- [x] Verify 24 backend checks and release E2E submission/approval/exact aggregates.

### Task 5: Release
**Files:** handoff/environment documentation and deployment configuration.
- [x] Run `npm run typecheck`, `npm test -w @nego/domain`, API build and full E2E.
- [x] Restart IIS API, apply migrations, build with the current public API base and deploy `wrangler.jsonc`.
- [x] Run public E2E and browser smoke checks; commit and push to `DavidRajkumar101/Product-0826-X`.
