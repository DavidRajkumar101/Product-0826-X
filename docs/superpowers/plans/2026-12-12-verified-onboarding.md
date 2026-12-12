# Verified Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship fake-document rider/shop KYC with encrypted storage, manual admin review, resubmission and server-side approval enforcement without weakening the working marketplace.

**Architecture:** Add a focused KYC module for uploads, AES-GCM encryption, onboarding projections and transactional admin review. Extend rider/shop rows for approval metadata and keep documents in a separate ciphertext table. Enforce eligibility through delivery, realtime, catalog, bidding and orders, then expose guided applicant/admin UI.

**Tech Stack:** NestJS, Node `crypto` AES-256-GCM, PostgreSQL plain SQL, Multer, React/TypeScript, existing maps/uploads/E2E/Cloudflare/Android pipeline.

**Spec:** `docs/superpowers/specs/2026-12-12-verified-onboarding-design.md`

## Global Constraints

- Fake test documents only in this release; no Aadhaar number entry/OCR/third-party verification and no customer KYC.
- AES-256-GCM with environment-managed 32-byte key, per-document IV/tag/AAD and key versioning.
- No private document bytes in DTOs, JWT/session state, logs, realtime or audit payloads.
- Existing seeded demo riders/shops remain approved; all new registrations require approval.
- Merchant Aadhaar is once per merchant user; each shop has separate details/photo/pin/status.
- Preserve integer paise, UTC timestamps, server-decided transitions and Release 1 delivery snapshots.

## Review Focus

- Ciphertext substitution/tampering: AAD/tag rejection and no plaintext marker in DB (Task 1, Steps 1–4).
- Incomplete application or legacy admin approval route: mandatory fields/documents still block approval (Tasks 2–3).
- Unapproved/offline rider: no list/accept/realtime offer, but assigned fulfilment remains possible (Task 3).
- Rejected document resubmission: only the current replacement is reviewed; old bytes are superseded and audit remains (Tasks 2 and 4).
- Account switch during upload/review: previous applicant/admin private state never renders (Task 4, Step 4).

---

### Task 1: KYC schema, configuration and cryptography

**Files:**
- Create: `services/api/migrations/008_verified_onboarding.sql`
- Create: `services/api/src/modules/kyc/{kyc.module.ts,kyc-crypto.service.ts,document-upload.ts}`
- Modify: `services/api/src/config/app-config.ts`, `.env.example`, `services/api/src/app.module.ts`
- Test: `services/api/scripts/verify.mjs`

**Interfaces:**
- Produces: `KycCryptoService.encrypt/decrypt`, upload validator supporting `DocumentKind`, and test/real configuration gates from the spec.

- [x] **Step 1: Add failing tests for key shape, AES-GCM round-trip, tampered ciphertext/tag/AAD, invalid MIME/signature/oversize and missing fake declaration.**
- [x] **Step 2: Confirm the new crypto/configuration tests fail before implementation.**
- [x] **Step 3: Implement migration, test-only configuration gate, bounded upload validation and AAD-bound encryption.**
- [x] **Step 4: Migrate isolated DB and require crypto/upload tests plus Release 1 regressions to pass.**

### Task 2: Applicant and admin KYC APIs

**Files:**
- Create: `services/api/src/modules/kyc/{kyc.service.ts,rider-onboarding.controller.ts,merchant-onboarding.controller.ts,admin-kyc.controller.ts}`
- Modify: `services/api/src/modules/auth/auth.service.ts`, `services/api/src/modules/admin/admin.module.ts`, `services/api/src/modules/catalog/*`
- Test: `services/api/scripts/verify.mjs`

**Interfaces:**
- Produces: applicant/admin routes and document metadata exactly as specified; no ciphertext in any JSON response.

- [x] **Step 1: Add E2E for fresh rider/merchant registration, incomplete submission, fake uploads, owner/role denial, encrypted admin readback, rejection, resubmission, approval and audit.**
- [x] **Step 2: Run focused checks to establish current-route failure.**
- [x] **Step 3: Implement transactional applicant/review services and controllers, including legacy approval-route protection and public shop-photo gating.**
- [x] **Step 4: Require all Task 2 E2E and ciphertext-marker assertions to pass.**

### Task 3: Approval enforcement and realtime eligibility

**Files:**
- Modify: `services/api/src/modules/delivery/*`, `services/api/src/common/realtime.gateway.ts`, `services/api/src/modules/orders/*`, `services/api/src/modules/bidding/*`, `services/api/src/modules/catalog/*`, `apps/web/src/pages/Inventory.tsx`
- Test: `services/api/scripts/verify.mjs`

**Interfaces:**
- Produces: `RealtimeGateway.setRiderEligibility(riderId, eligible)` and `emitToEligibleRiders(...)`; approved+online HTTP guards remain authoritative.

- [x] **Step 1: Add E2E for rider availability/list/accept/socket eligibility and unapproved shop open/public/bid/offer/checkout routes.**
- [x] **Step 2: Confirm pre-approval attempts fail closed and existing approved demos still pass.**
- [x] **Step 3: Implement eligibility room transitions, transactional rider guards, consistent shop checks and the inventory route correction.**
- [x] **Step 4: Run the full 133+ API suite and new KYC/eligibility checks.**

### Task 4: Guided applicant and admin UI

**Files:**
- Create: `apps/web/src/lib/kyc.ts`, `apps/web/src/components/{RiderOnboarding.tsx,MerchantOnboarding.tsx,KycReview.tsx,KycDocumentUpload.tsx}`
- Modify: `apps/web/src/pages/{Rider.tsx,Merchant.tsx,Admin.tsx,Home.tsx,Shop.tsx}`, `apps/web/src/styles.css`

**Interfaces:**
- Consumes: Tasks 2–3 JSON/multipart/photo routes and existing session-safe `api()` helper.

- [x] **Step 1: Add browser checks for details→documents→review, rejection/resubmission, admin private viewing/decision/audit, test-mode warning and approved surfaces.**
- [x] **Step 2: Implement responsive accessible components with token-change cancellation and no retained private documents.**
- [x] **Step 3: Run web build and desktop/390 px applicant/admin flows; require no overflow or unnamed controls.**
- [x] **Step 4: Simulate delayed account switches/uploads and prove old applicant/admin data cannot render.**

### Task 5: Independent review and Release 2 deployment

**Files:**
- Modify: `infrastructure/windows/start-api.ps1`, `docs/HANDOFF.md`, `.opencode/harness-memory/SIM.md`

- [x] **Step 1: Run all domain/API/crypto/web checks, `git diff --check`, secrets scan and a fresh independent security/correctness review.**
- [x] **Step 2: Apply migration to live DB, restart API, deploy Cloudflare and run public fake-document applicant→reject→resubmit→approve E2E.**
- [x] **Step 3: Sync/build Android, update the existing GitHub APK release with a new Release 2 tag/asset and verify GitHub digest metadata.**
- [x] **Step 4: Record evidence and real-document gate, commit Release 2 only, push `master`, and verify remote equality.**
