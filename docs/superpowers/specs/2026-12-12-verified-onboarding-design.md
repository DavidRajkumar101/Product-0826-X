# Verified Onboarding Design — Release 2

## Scope and safety gate

Add rider and merchant/shop onboarding, encrypted private KYC documents, manual admin review with rejection/resubmission/audit, and complete approval enforcement. Only explicitly declared fake test documents are enabled in this release. Real documents require `KYC_ALLOW_REAL_DOCUMENTS=true`, a 32-byte `KYC_MASTER_KEY`, `KYC_HTTPS_CONFIRMED=true`, `KYC_BACKUPS_CONFIRMED=true`, admin OTP disabled, and a strong non-default JWT secret. No Aadhaar number, OCR, third-party verification, customer Aadhaar, public document URL, or sensitive audit payload is introduced.

## Data model

Migration `008_verified_onboarding.sql`:

- `rider_profiles`: vehicle registration, local address, `DRAFT/PENDING/APPROVED/REJECTED/SUSPENDED` KYC status, review metadata and timestamps. Existing seeded riders are backfilled `APPROVED`.
- `merchant_profiles`: one owner-name record per merchant. Merchant Aadhaar belongs to this user and is uploaded once.
- `shops`: private-before-approval photo bytes/MIME, review metadata, and `DRAFT` added to the lifecycle. Existing approved shops remain approved.
- `kyc_documents`: owner/optional shop, document type, AES-GCM ciphertext/IV/tag/key version, plaintext size/MIME/SHA-256, test-document flag, current/review state, rejection note and timestamps. A partial unique index permits one current document per owner/shop/type. Never select ciphertext into onboarding/admin DTOs.
- Reuse append-only `audit_logs` in the same review transactions; record only IDs, decisions and bounded notes.

Required rider documents: `DRIVING_LICENCE`, `RC_BOOK`, `ADDRESS_PROOF`, `AADHAAR`. Required shop-owner document: one merchant `AADHAAR`; each shop separately needs complete owner/shop details, address/pin and `SHOP_PHOTO`. Aadhaar and proofs accept JPG/PNG/PDF with magic-byte validation, 5 MiB maximum. Shop photos accept JPG/PNG/WebP, become public only after approval, and have owner/admin private routes before then.

## Encryption and upload contract

- `KycCryptoService` uses AES-256-GCM, random 12-byte IV, 16-byte authentication tag, key version, and AAD containing document/owner/shop/type/key version so ciphertext cannot be swapped between records.
- `KYC_MASTER_KEY` is base64-encoded 32 bytes. Explicit non-production `KYC_TEST_MODE=true` permits a deterministic test-only key and requires multipart `testDocument=true`; it never enables real-document mode in production.
- Upload uses one memory-buffered multipart `document`, bounded fields/parts, MIME and signature checks, and no filenames/logs/audit bytes. Resubmission encrypts and marks the prior current row `SUPERSEDED` atomically.
- Only `GET /admin/kyc/documents/:id/content` decrypts KYC documents, requiring ADMIN and returning `private, no-store`, `nosniff`. Applicants receive metadata only.

## APIs

### Rider

- `GET/PATCH /rider/onboarding`: name, vehicle type/registration, local address, KYC/review state and document metadata.
- `PUT /rider/onboarding/documents/:type` for `driving-licence`, `rc-book`, `address-proof`, `aadhaar`.
- `POST /rider/onboarding/submit`: validates all fields/documents and moves `DRAFT/REJECTED → PENDING`.

### Merchant and shops

- `GET /merchant/onboarding`, `PATCH /merchant/owner`, `PUT /merchant/onboarding/aadhaar`.
- Existing shop create/edit supports owner/shop name, phone, complete address and coordinates; new shops start `DRAFT`.
- `PUT /merchant/shops/:id/photo`, `POST /merchant/shops/:id/submit`, `GET /merchant/shops/:id/photo` (owner only).
- `GET /shops/:id/photo` serves only approved, active shop photos. Inventory drafting remains owner-only and does not publish a pending shop.

### Admin

- `GET /admin/kyc/riders?status=`, `GET /admin/kyc/riders/:id`, equivalent shop routes, and `GET /admin/kyc/audit?subjectType=&subjectId=`.
- `PATCH /admin/kyc/documents/:id` rejects/approves one document; rejection also marks the parent rejected with notes.
- `PATCH /admin/kyc/riders/:id` and `/admin/kyc/shops/:id` approve/reject/suspend with notes. Approval is transactional, revalidates completeness, approves current documents, writes review metadata/audit, and cannot be performed through the legacy shop-status route.

## Enforcement

- New rider: only approved + online riders list new jobs or receive `riders:eligible` realtime offers. Transactional accept requires approved + online + no active job. Suspension/offline stops new offers but permits an already assigned run to finish.
- Merchant: unapproved shops cannot open, appear in public shop/discovery routes, receive bids, submit offers, accept orders, or be approved with incomplete documents. Pending owners may draft inventory and see review status. Existing order fulfilment/cancellation remains available to protect customers.
- Rider eligible-room membership updates on connection and availability/review changes. HTTP authorization remains authoritative even if a socket event is missed.

## UI

- Guided `Details → Documents → Review` rider and merchant onboarding with per-document status, admin notes and targeted resubmission. Pending shops/riders see status instead of job/open controls; inventory drafting stays available.
- Admin KYC Review has rider/shop queues, status filters, applicant/map/shop details, private document viewing, per-document and overall decisions, notes, and audit history.
- Test-mode warning is prominent in applicant/admin upload/review flows. Preserve dark/magenta theme, accessible labels, 44 px controls and session-switch privacy.

## Verification and rollout

Use fake image/PDF markers and prove ciphertext does not contain them while authenticated admin download restores them exactly. Cover wrong roles/owners, invalid MIME/signature/size/test declaration, incomplete submission/approval, rejection/resubmission, audit records, rider availability/list/accept/realtime eligibility, public/merchant shop approval paths, and legacy approved demos. Run all Release 1 checks, crypto/integration checks, browser applicant/admin flows, API/web builds, migration, public fake-document E2E and Android build before an independent commit/push. Real KYC remains disabled and documented.
