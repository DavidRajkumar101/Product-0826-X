# Precise Chat Location Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship safe structured chat locations across web and Android, including Google Maps sharing and manual pin confirmation.

**Architecture:** Add a location resolver with strict host/redirect/IP/response bounds and a participant-authorized `LOCATION` message path. Reuse Leaflet for confirmation/map bubbles. Implement a small Capacitor 6 plugin that queues shared map text for cold start and emits warm events without navigating to untrusted content.

**Tech Stack:** NestJS, PostgreSQL, Node fetch/dns/net, React/Leaflet, Capacitor 6 Java plugin, existing session/idempotency/E2E/Android pipeline.

**Spec:** `docs/superpowers/specs/2026-12-12-chat-location-design.md`

## Global Constraints

- Only order customer/assigned rider can read/send locations; admins retain existing read-only chat access.
- No Google SDK/API keys/billing, no Capacitor major upgrade, no arbitrary URL fetching or auto-send.
- Google Maps links are HTTPS allowlist-only; redirects require public IPs and stay on allowlisted hosts.
- Shared links always require explicit preview/confirmation; coordinates can be manually adjusted.
- Preserve existing text/voice, profiles, KYC, recipient snapshots and idempotency protections.

## Review Focus

- Short link redirects to localhost/private metadata IP: reject without fetching the target (Task 1, Steps 1–3).
- Place-only/uncoordinated link: request manual pin instead of inventing coordinates (Task 1, Step 3).
- Foreign participant/other rider: location read/send/audio-style privacy remains denied (Task 2).
- Cold native share: latest text is delivered once, warm event never duplicates it (Task 4).
- Account/order switch during preview: old label/coordinates/shared text never render (Task 3, Step 4).

---

### Task 1: Safe map-link resolver

**Files:**
- Create: `services/api/src/modules/chat/location.service.ts`, `locations.controller.ts`
- Modify: `services/api/src/modules/chat/chat.module.ts`
- Test: `services/api/src/modules/chat/location.service.spec.ts`

**Interfaces:**
- Produces: `resolveMapUrl(raw): Promise<{ lat: number|null; lng: number|null; label: string|null; sourceUrl: string; requiresPin: boolean }>`.

- [x] **Step 1: Write failing tests for direct query/path coordinates, place-only links, shortened redirects, private IP/literal/redirect, non-Google host, HTTP/data URL and oversized response.**
- [x] **Step 2: Run tests to confirm the resolver is absent/fails.**
- [x] **Step 3: Implement bounded parsing, allowlist, manual redirect and public-IP checks.**
- [x] **Step 4: Run resolver tests and API typecheck.**

### Task 2: Structured LOCATION messages

**Files:**
- Create: `services/api/migrations/010_chat_locations.sql`
- Modify: `services/api/src/modules/chat/{chat.service.ts,chat.controller.ts,chat.dto.ts}`
- Test: `services/api/scripts/verify.mjs`

**Interfaces:**
- Produces: `sendLocation(orderId, actor, input)` and `LocationMessageDto { lat,lng,label,accuracyM,source,googleMapsUrl }`.

- [x] **Step 1: Add failing E2E for invalid coordinates, foreign participant, idempotent replay, realtime DTO and Google URL.**
- [x] **Step 2: Implement migration, validation, server URL construction and publish projection.**
- [x] **Step 3: Run full 202-check suite plus new location cases.**

### Task 3: Web location composer and bubbles

**Files:**
- Create: `apps/web/src/components/{LocationComposer.tsx,LocationMessage.tsx}`, `apps/web/src/lib/locations.ts`
- Modify: `apps/web/src/components/{OrderChat.tsx,chat.css,PinMap.tsx}`

**Interfaces:**
- Produces: controlled `LocationDraft {lat,lng,label,source,accuracyM?}` and confirmation/send callbacks; no automatic submission.

- [x] **Step 1: Add browser assertions for GPS success/failure, direct/place links, manual adjustment, participant send and Google handoff.**
- [x] **Step 2: Implement responsive accessible composer/map bubbles with stale-session cancellation.**
- [x] **Step 3: Run web build and desktop/390 px chat flows.**
- [x] **Step 4: Verify order/account switch clears draft/private location state.**

### Task 4: Android Share → nego

**Files:**
- Create: `apps/web/android/app/src/main/java/com/nego/market/ShareTargetPlugin.java`, `apps/web/src/lib/share-target.ts`
- Modify: `apps/web/android/app/src/main/{AndroidManifest.xml,java/com/nego/market/MainActivity.java}`, `apps/web/src/components/LocationComposer.tsx`

**Interfaces:**
- Produces: native `getSharedText()` and `sharedText` event consumed once; web no-op.

- [x] **Step 1: Add source checks for SEND text/plain, cold queue/warm listener and no auto-send.**
- [x] **Step 2: Implement bounded Java plugin/activity registration and TypeScript wrapper.**
- [x] **Step 3: Sync/build Android and inspect merged manifest; document required handset share test.**

### Task 5: Independent review and Release 3 deployment

**Files:**
- Update: `docs/HANDOFF.md`, `.opencode/harness-memory/SIM.md`

- [ ] **Step 1: Run all resolver/API/web/domain checks, independent security review and public location E2E.**
- [ ] **Step 2: Deploy API/web, publish a new GitHub APK release and verify digest metadata.**
- [ ] **Step 3: Record evidence/handset limitation, commit Release 3 only, push and verify remote equality.**
