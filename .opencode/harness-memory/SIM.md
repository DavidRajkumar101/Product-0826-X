# Self-Improvement Memory (SIM)

> Memory of the **OpenCode harness improvement process**, so that when the policy
> model changes (or the harness is otherwise re-tuned), the optimizer knows *why*
> each instruction, rule, skill, or plan exists and *how it actually performed* —
> instead of re-deriving that knowledge from scratch.

This file implements **SIM** from *"Self-Improvement Memory Enables Continual
Recursive Self-Improvement"* (arXiv:2611.18856), adapted to the OpenCode harness.

- **Harness** = the prompt/instruction scaffolding that wraps the LLM:
  `AGENTS.md`, project skills (`.opencode/skills/`), plans
  (`docs/superpowers/plans/`), `opencode.json(c)` config, MCP/model settings.
- **Policy model** = the LLM OpenCode is configured to run.
- **Record** here every time a harness edit is *proposed* and (after it is tried)
  its *observed* outcome, even when the edit regresses or fails.

---

## When to use

| Trigger | Action |
| --- | --- |
| You (or the agent) add/change/remove a rule, skill, instruction, or plan | **Record** a new attempt under its root cause (create the entry if new) |
| A harness edit has been tried and you saw how it behaved | **Update** the attempt's *Observed outcome* + *Decision* |
| You are changing the policy model (or deciding what to keep) | **Consult** — run the keep/revise/replace/remove pass below |
| You actually switched the policy model | **Record** the switch in the *Model switches* ledger and append observed outcomes to affected entries |

Use the `harness-memory` skill for the full workflow.

---

## Model switches

Append-only log of policy-model transitions and the outcome of each consult
pass. With arbitrary switching (e.g. Kimi → Claude → OpenAI, or any model),
this is the running record of which harness edits survived each transition and
which had to be revised.

| Date | From | To | Outcome (kept / revised / removed) |
| --- | --- | --- | --- |
| 2026-12-10 | opencode-go/deepseek-v4-pro | nvidia/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-10 | nvidia/moonshotai/kimi-k3.1-pro | opencode-go/deepseek-v4-pro | pending |
| 2026-12-10 | opencode-go/deepseek-v4-pro | nvidia/nvidia/nemotron-3.5-bolt-e4b | pending |
| 2026-12-10 | nvidia/nvidia/nemotron-3.5-bolt-e4b | opencode-go/deepseek-v4-pro | pending |
| 2026-12-10 | opencode-go/deepseek-v4-pro | nvidia/mistralai/mistral-large-4-1t-a52b | pending |
| 2026-12-10 | openrouter/anthropic/claude-fable-5.2 | nvidia/nvidia/nemotron-3-ultra-550b-a55b | pending |
| 2026-12-10 | nvidia/nvidia/nemotron-3-ultra-550b-a55b | openrouter/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-10 | openrouter/moonshotai/kimi-k3.1-pro | openrouter/~deepseek/deepseek-flash-latest | pending |
| 2026-12-10 | openrouter/~deepseek/deepseek-flash-latest | openrouter/meta-llama/llama-3.3-70b-instruct | pending |
| 2026-12-10 | openrouter/meta-llama/llama-3.3-70b-instruct | openrouter/nvidia/nemotron-3.5-super-vl:free | pending |
| 2026-12-11 | nvidia/moonshotai/kimi-k3.1-pro | openrouter/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-11 | openrouter/moonshotai/kimi-k3.1-pro | nvidia/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-11 | nvidia/moonshotai/kimi-k3.1-pro | nvidia/mistralai/mistral-large-4-1t-a52b | pending |
| 2026-12-11 | nvidia/mistralai/mistral-large-4-1t-a52b | nvidia/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-11 | nvidia/moonshotai/kimi-k3.1-pro | opencode/tidepool-alpha-free | pending |
| 2026-12-11 | opencode/tidepool-alpha-free | openrouter/nvidia/nemotron-3.5-super-vl:free | pending |
| 2026-12-11 | openrouter/nvidia/nemotron-3.5-super-vl:free | nvidia/moonshotai/kimi-k3.1-pro | kept P-01–P-11; all model-agnostic, no harness edits required |
| 2026-12-12 | nvidia/moonshotai/kimi-k3.1-pro | nvidia/nvidia/nemotron-3.5-bolt-e4b | pending |
| 2026-12-12 | nvidia/nvidia/nemotron-3.5-bolt-e4b | nvidia/moonshotai/kimi-k3.1-pro | kept P-01–P-12; all model-agnostic, no harness rules removed |
| 2026-12-12 | openrouter/openrouter/free | nvidia/moonshotai/kimi-k3.1-pro | kept P-01–P-13; all model-agnostic, no harness rules changed |
| 2026-12-14 | opencode/muse-ember-1.1-free | nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b | pending |
| 2026-12-14 | nvidia/mistralai/mistral-large-4-1t-a52b | nvidia/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-14 | nvidia/moonshotai/kimi-k3.1-pro | nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b | pending |
| 2026-12-14 | nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b | nvidia/mistralai/mistral-large-4-1t-a52b | pending |
| 2026-12-14 | nvidia/mistralai/mistral-large-4-1t-a52b | nvidia/nvidia/nemotron-3-ultra-550b-a55b | pending |
| 2026-12-14 | nvidia/mistralai/mistral-large-4-1t-a52b | nvidia/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-14 | nvidia/nvidia/nemotron-3-ultra-550b-a55b | nvidia/mistralai/mistral-large-4-1t-a52b | kept P-01–P-12; all model-agnostic, no harness edits required |
| 2026-12-15 | nvidia/mistralai/mistral-large-4-1t-a52b | nvidia/mistralai/mistral-large-4-1t-a52b (continue) | consult pass: keep all P-01–P-12 (model-agnostic); no harness changes; wave-7 build blocker (TS2322 at CartSheetContent.tsx:253 col 29 = token prop, not selfPhone) diagnosed and fixed on first read this session |
| 2026-12-15 | nvidia/mistralai/mistral-large-4-1t-a52b | nvidia/moonshotai/kimi-k3.1-pro | kept P-01–P-12; all model-agnostic (code/env conventions), no harness edits required |
| 2026-12-15 | nvidia/moonshotai/kimi-k3.1-pro | nvidia/mistralai/mistral-large-4-1t-a52b | pending |
| 2026-12-15 | nvidia/moonshotai/kimi-k3.1-pro | nvidia/mistralai/mistral-large-4-1t-a52b | pending |
| 2026-12-15 | nvidia/mistralai/mistral-large-4-1t-a52b | nvidia/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-15 | nvidia/moonshotai/kimi-k3.1-pro | nvidia/mistralai/mistral-large-4-1t-a52b | pending |
| 2026-12-15 | nvidia/mistralai/mistral-large-4-1t-a52b | nvidia/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-15 | openrouter/nvidia/nemotron-3.5-super-vl:free | openrouter/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-15 | openrouter/moonshotai/kimi-k3.1-pro | nvidia/moonshotai/kimi-k3.1-pro | pending |
| 2026-12-16 | nvidia/mistralai/mistral-large-4-1t-a52b | nvidia/moonshotai/kimi-k3.1-pro | pending |

---

## Schema

Each entry is one **root cause** (a recurring harness problem). It accumulates an
append-only list of **attempts** (edits made to fix it), each with its rationale,
predicted vs. observed outcome, and provenance.

```text
### P-<NN> — <short root-cause label>

- **Root cause:**   <the recurring problem, one or two sentences>
- **Model-specific:** yes | no   (+ which model, if yes)
- **Status:**       open | active | superseded | reverted
- **Artifact:**     <path to the harness file(s) this modifies>

#### Attempts

##### A<NN> — <YYYY-MM-DD> · <model>
- **Modification:** <what changed, concretely>
- **Rationale:**    <why this should fix the root cause>
- **Predicted:**    <what we expected before trying>
- **Observed:**     <what actually happened, and on which model>
- **Decision:**     kept | reverted | revised  (+ why)
```

Rules:

- **Merge, don't duplicate.** Two edits that address the same root cause go under
  one entry; do not create a second entry with the same root-cause text.
- **Append.** Never delete older attempts; mark the entry `superseded`/`reverted`
  instead. History is the whole point.
- **Record before evaluating predictions, fill in after.** *Predicted* is written
  at proposal time; *Observed* and *Decision* after the edit has been tried.
- **Record failures too.** A reverted or regressing edit is evidence.

---

## Index

| ID | Root cause | Model-specific | Status |
| --- | --- | --- | --- |
| P-01 | Money is integer paise end-to-end | no | active |
| P-02 | cube+earthdistance instead of PostGIS | no (env: Windows) | active |
| P-03 | Transitions are server-decided | no | active |
| P-04 | Stock reserved at checkout, not browse | no | active |
| P-05 | Transparent offer ranking, not cheapest-only | no | active |
| P-06 | Settlement must balance to the paise | no | active |
| P-07 | Plain SQL, no ORM, versioned migrations | no | active |
| P-08 | Idempotency-Key on mutating endpoints | no | active |
| P-09 | Bidding optional; fixed-price stays easy | no | active |
| P-10 | Stubbed OTP/payments for local E2E | no (env: dev) | active |
| P-11 | Harness memory (this SIM system) | no | active |
| P-12 | Multi-feature releases need one verification and deployment plan | no | active |
| P-13 | Astryx setup and generated conventions must be wired before component use | no | active |
| P-14 | Rust migration must prove compatibility and useful performance before cutover | no | active |

> These are the **model-agnostic** conventions harvested from `docs/`. They
> encode code/environment constraints, not LLM-parse quirks, so a model change
> should `keep` them all (re-verify only). **Model-specific** entries — prompt
> phrasing, instruction tweaks, or skill edits tuned for a particular LLM — will
> be appended here as they occur; none existed in the repo at seed time.
>
> **Arbitrary switching:** every attempt records the model it was observed on, so
> an entry accumulates per-model evidence over time (e.g. "helped on Claude, no
> effect on Kimi, not yet tried on OpenAI"). The consult pass reads that
> per-model history rather than assuming a fixed source→target pair.

---

## Entries

### P-01 — Money is integer paise end-to-end

- **Root cause:** Floating-point/string currency arithmetic rounds and leaks money across listing, landed-cost, offers, and settlement.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `AGENTS.md` (Conventions); `packages/domain/money.ts` (`computeLandedCost`, `percentOf`); DB `integer` paise columns

#### Attempts

##### A01 — 2026-12-10 (seed) · model-agnostic
- **Modification:** Adopted "integer paise end to end" as a standing convention; no floats or strings in arithmetic.
- **Rationale:** Floating point cannot represent currency exactly, and the app compares *total landed cost*, not product price alone, so errors compound.
- **Predicted:** Deterministic, exact money math and auditable settlement.
- **Observed:** In effect; `npm run verify` (81 E2E checks) exercises landed-cost and settlement arithmetic.
- **Decision:** kept

---

### P-02 — cube + earthdistance instead of PostGIS

- **Root cause:** The dev host is Windows, which has no PostGIS; a pure-PostGIS radius query would not run locally.
- **Model-specific:** no (environment-specific: Windows)
- **Status:** active
- **Artifact:** `services/api/src/modules/discovery/discovery.service.ts`; `migrations/001_init.sql` (`shops_geo_idx` GiST on `ll_to_earth`)

#### Attempts

##### A01 — 2026-12-10 (seed) · model-agnostic
- **Modification:** Use the contrib `cube` + `earthdistance` extensions with the `earth_box`/`earth_distance` pattern instead of PostGIS.
- **Rationale:** `earthdistance` ships with Postgres and runs on Windows; accuracy is ample for a 1 km radius. The query is isolated in one place so a future `ST_DWithin` swap touches only `discovery.service.ts`.
- **Predicted:** Working radius discovery on the local Windows cluster.
- **Observed:** In effect; discovery radius/ordering/serviceability verified in E2E.
- **Decision:** kept

---

### P-03 — Transitions are server-decided

- **Root cause:** Letting clients set status directly permits illegal order/offer/delivery transitions.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `AGENTS.md` (Conventions); `packages/domain/state-machines.ts`; `services/api/src/modules/orders/orders.service.ts`

#### Attempts

##### A01 — 2026-12-10 (seed) · model-agnostic
- **Modification:** Make `packages/domain/state-machines.ts` the single source of truth; a client request is a *proposal*, rejected if the actor/state pair is not permitted.
- **Rationale:** Business rules must be enforced server-side in one place so no surface (web, Android, future) can bypass them.
- **Predicted:** No illegal transitions regardless of client.
- **Observed:** In effect; E2E includes an "illegal skip" check.
- **Decision:** kept

---

### P-04 — Stock reserved at checkout, not browse

- **Root cause:** Holding stock while a customer browses starves inventory for other orders.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `services/api/src/modules/orders/orders.service.ts` (checkout transaction)

#### Attempts

##### A01 — 2026-12-10 (seed) · model-agnostic
- **Modification:** Reserve stock only inside the atomic checkout transaction (revalidate → lock rows → reserve → create order+items).
- **Rationale:** Browsing and quoting must never block real purchases; reservation happens exactly once, atomically, at confirmation.
- **Predicted:** No stock leaks or oversell; restore on cancel.
- **Observed:** In effect; E2E verifies stock reserve/restore on cancel.
- **Decision:** kept

---

### P-05 — Transparent offer ranking, not cheapest-only

- **Root cause:** An opaque "best price" ranking erodes customer trust and can hide better trade-offs.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `packages/domain/offer-ranking.ts`; `docs/BIDDING_ENGINE.md`

#### Attempts

##### A01 — 2026-12-10 (seed) · model-agnostic
- **Modification:** Rank by weighted normalised score (price/distance/rating/eta) and always return the factors so the customer sees *why* an offer is recommended.
- **Rationale:** The marketplace differentiator is customer-driven price discovery; transparency preserves trust and never hides an offer.
- **Predicted:** Explainable recommendations; no hidden offers.
- **Observed:** In effect; ranking verified in E2E.
- **Decision:** kept

---

### P-06 — Settlement must balance to the paise

- **Root cause:** Unbalanced ledger postings leak money between shop, rider, and platform.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `services/api/src/modules/ledger/ledger.service.ts`

#### Attempts

##### A01 — 2026-12-10 (seed) · model-agnostic
- **Modification:** Post exactly three entries at delivery (SHOP items−commission, RIDER payout, PLATFORM remainder) and throw `ledger_imbalance` unless they sum to the order total.
- **Rationale:** Immutable, append-only postings must reconcile to zero every time.
- **Predicted:** No silent money drift.
- **Observed:** In effect; ledger balance verified in E2E.
- **Decision:** kept

---

### P-07 — Plain SQL, no ORM, versioned migrations

- **Root cause:** An ORM obscures query semantics and complicates schema evolution; ad-hoc schema changes are unreproducible.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `services/api/migrations/*.sql`; `services/api/src/scripts/migrate.ts`

#### Attempts

##### A01 — 2026-12-10 (seed) · model-agnostic
- **Modification:** Talk to Postgres through `pg` with plain SQL; version schema as ordered `.sql` files tracked in `schema_migrations` and applied idempotently.
- **Rationale:** Full control over queries and indexes; reproducible, reviewable schema history.
- **Predicted:** Reliable migrations and transparent SQL.
- **Observed:** In effect; migrations + seed + verify run cleanly.
- **Decision:** kept

---

### P-08 — Idempotency-Key on mutating endpoints

- **Root cause:** Client retries (network, timeouts) can create duplicate orders, offers, or payments.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `services/api/src/common/idempotency.service.ts`; `docs/API_SPECIFICATION.md`

#### Attempts

##### A01 — 2026-12-10 (seed) · model-agnostic
- **Modification:** Require an `Idempotency-Key` on mutating endpoints; replay the first result, and return `409` if a retry body conflicts.
- **Rationale:** Retries are inevitable; only the first mutation should take effect.
- **Predicted:** No duplicate orders/offers under retry.
- **Observed:** In effect; idempotent replay + conflicting-body 409 verified in E2E.
- **Decision:** kept

---

### P-09 — Bidding optional; fixed-price stays easy

- **Root cause:** Forcing price discovery on every shopper adds friction for customers who just want quick checkout.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `README.md` (Principles); `docs/BIDDING_ENGINE.md` (modes `FIXED`/`BID`/`QUOTE`)

#### Attempts

##### A01 — 2026-12-10 (seed) · model-agnostic
- **Modification:** Support a `FIXED` path (immediate checkout at listed price) alongside `BID` and `QUOTE`.
- **Rationale:** The differentiator is *optional* price discovery; fixed-price shopping must stay easy so neither path blocks the other.
- **Predicted:** Low-friction shopping for everyone, price discovery for those who want it.
- **Observed:** In effect; fixed-price checkout verified in E2E.
- **Decision:** kept

---

### P-10 — Stubbed OTP / payments for local E2E

- **Root cause:** Local dev cannot receive real SMS or hit real UPI/payment gateways, so end-to-end verification would be blocked.
- **Model-specific:** no (environment-specific: dev)
- **Status:** active
- **Artifact:** `.env.example` (`OTP_DEV_MODE`, `OTP_DEV_CODE`); `services/api/src/modules/auth/auth.service.ts`; demo pay endpoint

#### Attempts

##### A01 — 2026-12-10 (seed) · model-agnostic
- **Modification:** Dev mode returns a fixed OTP (`123456`); UPI orders stay `AWAITING_PAYMENT` until a demo pay endpoint simulates the gateway callback; SMS/maps/routed-ETA are stubs.
- **Rationale:** Keep the full lifecycle verifiable without external providers; production replaces the stubs, not the flows.
- **Predicted:** Fully scriptable E2E verification locally.
- **Observed:** In effect; `npm run verify` reports `VERIFY OK` (81 checks).
- **Decision:** kept

##### A02 — 2026-12-10 · kimi-k3.1-pro
- **Modification:** Added an environment-configured SMS Gateway for Android provider (`services/api/src/modules/auth/sms.service.ts`) and replaced the tracking map stub with a live Leaflet/OpenStreetMap component (`apps/web/src/components/OrderMap.tsx`). Dev OTP remains the fallback when `SMS_GATEWAY_URL` is empty; configured dispatch failures no longer create unusable OTP requests.
- **Rationale:** Replace provider stubs with open-source options without changing the OTP or tracking flows. The Android gateway avoids paid SMS providers; Leaflet + OSM needs no API key, and OSRM remains available for future routed ETA.
- **Predicted:** Real SMS OTP when gateway credentials are configured, and live shop/address/rider markers on the order map; no change to existing dev E2E behavior.
- **Observed:** API + web builds pass; `verify.mjs` still reports `VERIFY OK` (81 checks). A mock gateway test passed the recipient, code payload, and basic-auth header, with `devCode` hidden. A separate `.env`-driven `start-api.ps1` startup test also dispatched a real OTP through the configured gateway and returned no devCode. Leaflet map works locally and on the public Cloudflare URL. Real handset delivery still requires user-supplied gateway URL/credentials.
- **Decision:** kept (open-source integration preserves the existing flows and dev fallback)

---

### P-11 — Harness memory (this SIM system)

- **Root cause:** Harness tuning decisions were undocumented, so re-tuning after a model change repeated past mistakes ("no memory of past tuning decisions").
- **Model-specific:** no
- **Status:** active
- **Artifact:** `.opencode/harness-memory/SIM.md`; `.opencode/skills/harness-memory/SKILL.md`; `AGENTS.md`

#### Attempts

##### A01 — 2026-12-10 · model-agnostic
- **Modification:** Added SIM (this file), the `harness-memory` skill (record/update/consult), and an `AGENTS.md` that routes every harness edit through SIM.
- **Rationale:** The harness alone doesn't explain *why* an instruction exists or *how it performed*; SIM carries that experience alongside the harness (the paper's central claim).
- **Predicted:** Model changes become a guided keep/revise/replace/remove pass instead of blind re-tuning.
- **Observed:** In effect from 2026-12-10; the 2026-12-11 consult kept P-01–P-11 and the 2026-12-12 resumed-session consult kept P-01–P-12 on nvidia/moonshotai/kimi-k3.1-pro because all root causes are model-agnostic.
- **Decision:** kept

---

### P-12 — Multi-feature releases need one verification and deployment plan

- **Root cause:** Simultaneous UI, payments, maps, chat, voice and moderation work can leave partially integrated features or unverified deployments without a shared release checklist.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `docs/superpowers/specs/2026-12-11-premium-commerce-design.md`; `docs/superpowers/plans/2026-12-11-premium-commerce.md`

#### Attempts

##### A01 — 2026-12-11 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added a short design and native implementation plan covering premium UI, real-route maps, Razorpay, order chat/voice, verification and deployment.
- **Rationale:** Shared interfaces and explicit evidence requirements keep parallel backend work and frontend integration coherent.
- **Predicted:** Fewer partial integrations and a repeatable release gate.
- **Observed:** API/web builds, domain 14 tests, full 81-check E2E, chat 6 tests, feedback 24 checks, signature 11 checks and release feature E2E passed. Browser checks caught and led to fixes for credential-required CARTO tiles, Leaflet cleanup/redraw errors and a moderation filter race. Twilio live enable remains blocked by provider permissions, accurately documented rather than claimed complete.
- **Decision:** kept (the plan exposed integration issues before deployment and preserved working demo fallbacks)

##### A02 — 2026-12-12 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added an approved current-location address design and native implementation plan (`2026-12-12-current-location-address*`), alongside a live mobile-session reliability hotfix and explicit public/Android regression gates.
- **Rationale:** The earlier release proved endpoint health but missed restored-token expiry, silent GPS fallback, stale packaged Android configuration, and disabled IIS WebSockets. Reproduction-driven checks cover the actual user symptoms instead of only API health.
- **Predicted:** Expired sessions recover without manual re-login, GPS/address failures become visible and non-destructive, and web/Android deployment evidence stays aligned.
- **Observed:** Public invalid-token reproduction recovered via refresh 201 → Orders 200 and Bids 200. Independent review caught logout/account-switch races, native timeout, shared offer-action error, and logged-out override recovery gaps; all were fixed before commit. Isolated delayed-refresh tests proved logout stays cleared with revoked rotated tokens and account B is preserved without old-request replay. Real Nominatim address 200, coordinate fallback for 503/malformed responses, no long-label overflow, actionable permission denial, and logged-out override reset passed. Public map rendered tiles/routes/markers with websocket 101 and no console errors. Domain 14/14, backend 81 checks, web/API typechecks, and Android `BUILD SUCCESSFUL` passed; merged manifests include both location permissions.
- **Decision:** kept (live symptom reproduction exposed and prevented failures that the earlier release suite missed)

##### A03 — 2026-12-12 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added an approved Release 1 customer-foundation design and native implementation plan (`2026-12-12-customer-foundation-design.md`, `2026-12-12-customer-foundation.md`) with explicit profile/address/snapshot interfaces, adversarial ownership/concurrency tests, public deployment and Android-download evidence gates. KYC and chat location remain separate release plans.
- **Rationale:** The approved multi-feature product scope crosses schema, private media, checkout integrity, responsive UI and APK distribution; independent release gates prevent later KYC/location work from destabilizing the customer foundation.
- **Predicted:** Address ownership and immutable delivery snapshots are proven server-side, while profile/install UI and existing marketplace flows remain independently releasable and regressions are caught before deployment.
- **Observed:** Release 1 deployed and pushed (`e9151ca`) with Cloudflare version `6dd9a818-ac52-4b03-ae5b-35e4a8b718c1`; 133 API E2E checks, 14 domain tests, API/web builds and Android `BUILD SUCCESSFUL` passed. Browser tests covered profile/photo/address/recipient flows, 390 px overflow/touch targets, GPS denial, multipart 401?refresh?retry and delayed account-switch isolation. Public cancelled-order E2E preserved recipient snapshots after address deletion and restored stock. Independent review exposed and led to fixes for offer stranding/duplication, rider coordinate privacy, formatted phones, session retention/races and mobile overflow. GitHub release `v0.2.0-customer-foundation` reports uploaded 7,211,089-byte APK with matching SHA-256; release-assets download timed out locally and remains a documented handset/network check.
- **Decision:** kept (independent verification and public E2E caught integration/privacy failures before release; deployment evidence and remaining network limitation recorded)

##### A04 — 2026-12-12 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added an approved Release 2 verified-onboarding design and native implementation plan (`2026-12-12-verified-onboarding-design.md`, `2026-12-12-verified-onboarding.md`) for AES-GCM fake-document KYC, rider/merchant onboarding, admin review/audit/resubmission, and complete approval/realtime enforcement.
- **Rationale:** Sensitive document handling and cross-module eligibility need a separate security-focused release gate rather than being mixed into customer profiles or chat location work.
- **Predicted:** Fake documents remain encrypted and admin-only, incomplete/unapproved applicants cannot bypass eligibility through legacy routes, and rejection/resubmission is provable end to end without enabling real KYC.
- **Observed:** Release 2 deployed with migrations `008`/`009` and Cloudflare version `5dff04dc-b3dc-4cce-ac8d-038563d39c59`; 202 API checks, 14 domain tests and web/API builds passed. Browser rider/merchant onboarding, private admin viewing, rejection/replacement/approval and 390 px checks passed. Public fake-document E2E completed 25 checks including decryption, rejection/replacement, approval, public photo access and test suspension; public hardening confirmed post-approval write denial and demo compatibility. Independent review identified legacy-scope and post-approval race concerns; both were corrected and rerun. Android `BUILD SUCCESSFUL`; APK 7,211,459 bytes, SHA-256 `ABDFB6E849C0593587F631055625C4A6AE4169CCAFB7D443031E8DCBF0A69E23`. Real KYC remains disabled by explicit production configuration gates.
- **Decision:** kept (encrypted fake-only KYC is independently releasable; eligibility, privacy, resubmission and public lifecycle evidence recorded)

##### A05 — 2026-12-12 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added an approved Release 3 precise chat-location design and native implementation plan (`2026-12-12-chat-location-design.md`, `2026-12-12-chat-location.md`) for safe Google Maps resolution, structured LOCATION messages, preview/pin adjustment, and a custom Capacitor 6 Android share receiver.
- **Rationale:** Location links and native shared content introduce SSRF/privacy/auto-send risks that need a dedicated resolver and participant/order verification release gate.
- **Predicted:** Customers can share exact GPS or Google Maps locations with explicit confirmation, riders receive a safe map and Google handoff, and no unvalidated URL or cold-start share is sent automatically.
- **Observed:** Release 3 deployed with migrations `010`/`011`/`012` and Cloudflare version `f84af395-8964-4a8a-b36a-158157c42415` serving bundle `index-CnpFcRGi.js`; 219 API checks (`VERIFY OK`), 14 domain tests, 13 resolver tests, 9 native share-lifecycle tests, 6 chat tests and web/API builds passed. Public location E2E completed 19 checks (participant-only LOCATION, replay/concurrent single insert, foreign rider 403, blank coords 400, embedded pin precedence, unsafe host 400, controlled short-link failure). Production 390 px checks passed with 44 px controls, no overflow and real Google Maps handoff links; delayed account/order-switch and stale-send reproductions pass. Final review found a delayed warm-share callback that could cross account boundaries; fixed with an invalidation epoch plus listener/acknowledgement guards and an exact regression test (22 focused tests pass). Android clean `BUILD SUCCESSFUL`, merged manifest keeps `SEND text/plain`, v1+v2 signing verifies; APK 5,971,804 bytes, SHA-256 `95CE609E8EA19D71DBF5D699078505BE14F60EA1549182BED9D8BC102B646ED6`. Handset GPS / Share → nego delivery remains a documented limitation (no attached device).
- **Decision:** kept (safe resolver, atomic idempotency, stale-safe composer/share lifecycle and epoch-guarded account isolation are independently verified; device validation pending)

##### A06 — 2026-12-13 · nvidia/mistralai/mistral-large-4-1t-a52b
- **Modification:** Added an approved Release 4 rider-availability & full-journey-tracking design and plan (`2026-12-13-rider-availability-tracking-design.md`, `2026-12-13-rider-availability-tracking.md`); product-owner decision recorded in both docs: all release work goes on a new branch `release/rider-availability-tracking`, pushed as a branch — master advances only after verification. Also added `docs/ROADMAP.md` (waves 1–4 vs Zepto/Instamart/Blinkit + external blockers) so the roadmap survives context compaction.
- **Rationale:** Rider availability at order time and live tracking for both order participants close the biggest trust gap vs quick-commerce apps; branch-per-release keeps master green while a release is being verified.
- **Predicted:** Domain-owned visibility rule (`canSeeRiderLiveLocation`/`isRiderBusyStatus`) keeps coordinates participant-only; count/list endpoints leak no coordinates (500 m bands); shop-bound leg reaches customer AND shop rooms.
- **Observed:** Domain 18/18 tests; `VERIFY OK` with 24 new rider-availability/tracking checks (auth matrix, radius clamp 100–10 000 m default 2000, banded distances, no lat/lng keys, busy flag, pre-acceptance null pin, merchant 200 pin, foreign 403, socket events to both rooms). One verify iteration failed on a stale `dist/` build (rebuilt API before rerun) and one on a reused `addressId` (switched to `/auth/me` lookup) — both fixed in `verify.mjs`. Web build OK (`index-C9e-Ei64.js`).
- **Decision:** kept (branch workflow + domain rule + E2E matrix proved out; release deploy/APK steps in progress)

##### A07 — 2026-12-13 · nvidia/mistralai/mistral-large-4-1t-a52b
- **Modification:** Product owner authorized no-approval execution of roadmap Waves 2–4 ("work on all the waves… COMPLETE ALL THE WAVES"), each wave on its own `release/…` branch with design→code→tests→deploy→push, and a per-wave target/solution/verification log in `docs/WAVES.md` for a later independent model review of code+tests against the doc. SIM consult: no rule changes; P-12 (one verification+deployment plan per release) is extended to "per wave".
- **Rationale:** Waves are individually verifiable; branch-per-wave keeps each reviewable; the WAVES.md log is the review contract.
- **Predicted:** Faster delivery; risk of doc/code drift — mitigated by updating WAVES.md in the same commit as each wave's evidence.
- **Observed:** in progress (Wave 2 building on `release/wave-2-trust`).
- **Decision:** kept

##### A08 — 2026-12-15 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Resumed the approved Wave 8 rich-storefront spec/plan from session `ses_da90c4799ffeWVS8yZeG6CxaDW` without rewriting its commits or pending fixes. Added a user-requested deployed-mobile-fit gate: numeric layout audits at 320/390/412/768 px across customer routes, explicit detection of content clipped by `overflow-x:hidden`, and local → deployed regression checks. Screenshots stay out of the chat.
- **Rationale:** The earlier session stopped after motion and layout edits with repeated provider content-screening errors. The live 320 px audit showed a 292 px `.page` containing a 772 px grid track and wide hero/cards, while `body { overflow-x:hidden }` made `document.scrollWidth` falsely appear correct. Verification must measure rendered children, not rely on document overflow alone.
- **Predicted:** Min-content constraints are fixed at their owners, prior image/motion fixes remain intact, and mobile fit is proven locally and on the deployed site without repeating blind edit loops or posting large image payloads.
- **Observed:** Live baseline reproduced the 772 px grid track inside a 292 px page at 320 px. Local numeric audits then caught and fixed a second 2,340 px nested SkeletonFade/product-rail overflow and a final shop-card min-content overflow. Independent review added timing/touch/contrast/toolchain fixes; public Lighthouse added carousel hit-area hardening. Final local and public signed-in/signed-out route audits report zero non-scroller clipped elements at 320/390/412/768 px in both themes, all 14 home images loaded, and 44 px controls. All 29 public product assets return 200. Full `VERIFY OK`, domain 31/31, API 29/29, web 45/45 and typechecks/builds passed. Deployed Cloudflare version `7fe05599-2ae4-403c-9f6a-cc5d860d8e48`; release `v1.0.0-wave8-rich-storefront` published with verified APK digest. Physical handset validation remains documented.
- **Decision:** kept

##### A09 — 2026-12-15 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Extended the Wave 8 plan with launch-time current-location detection. Reuse the existing GPS permission, native timeout, coordinate-validation, reverse-geocode and persistence flow; add focused browser/native/Strict Mode tests and a ref-backed in-flight guard rather than a new location service.
- **Rationale:** The user explicitly wants the app to pick their location automatically on launch. A naive effect depending on a callback that changes with `locating` would request repeatedly; Strict Mode can also double-run mount effects.
- **Predicted:** Exactly one automatic request per provider mount, manual retry unchanged, denied/unavailable GPS remains visible and retryable, and no regression to the existing native timeout/address fallback behavior.
- **Observed:** Three launch assertions failed before implementation (no GPS call); after the stable ref guard + mount effect, focused browser/native/Strict Mode/manual-retry tests pass 4/4 and the final declared web suite passes 45/45. Local and deployed production-browser launches made exactly one GPS call and one address lookup, persisted the resolved address, and showed no error. Web build, signed-in mobile audits and GitHub-release APK passed. Actual handset GPS remains a device-validation risk; the earlier root Vitest 5/Vite 5 mismatch was corrected through the declared Vitest 2/Vite 5 toolchain instead of a one-off runner.
- **Decision:** kept

##### A10 — 2026-12-15 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added independent-review findings to the Wave 8 verification gate and corrected them before release: four remaining Framer millisecond delays in delivery-code/offer/feedback components; 44 px topbar controls with narrow-screen brand/space reclamation; dark `--muted` contrast on `--surface-rare`; and a declared web-test command with compatible Vitest/coverage/jest-dom versions. Also aligned Haptics to Capacitor 6 instead of bypassing peer dependencies.
- **Rationale:** The first implementation fixed the reported home overflow and launch location, but the reviewer proved that critical handoff/offer UI could still wait 40–150 seconds, topbar icons shrank below 44 px, dark secondary text failed contrast, and the new tests did not run through the repository toolchain.
- **Predicted:** All Framer delays use seconds, narrow authenticated topbars fit without shrinking controls, every measured text token meets 4.5:1, and `npm run test:web` runs the complete suite normally with a valid dependency tree.
- **Observed:** New timing/contrast tests failed before the fixes (3.48:1 dark-muted contrast and all four delay assertions), then `npm run test:web` passed 45/45 through the declared toolchain. Signed-in local and public audits at 320/390/412/768 px show zero clipped non-scroller elements, 44×44 px topbar icons and 44 px location control. Web build and `npm ls` dependency validation passed. Final `VERIFY OK`, domain 31/31 and API 29/29 passed. Public Lighthouse found undersized carousel dots; their visual 9 px indicators now have 44 px hit areas, and both themes have no color-contrast or target-size failures (accessibility 0.97). Final deploy `7fe05599-2ae4-403c-9f6a-cc5d860d8e48` and verified APK release are complete.
- **Decision:** kept

##### A11 — 2026-12-16 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added the user-approved Wave 9 fresh-editorial design: photo-led categories, an offer-driven breakfast hero, shared-data curated rails, deterministic nearby-shop art, warmer light surfaces and polished empty states. No backend/checkout changes; a fresh builder-check reviews the design before the implementation plan.
- **Rationale:** Wave 8 established reliability and responsive layout. The next user-visible improvement is merchandising/content hierarchy rather than more animation, and the design explicitly prevents duplicate catalog requests, nonexistent shop-cover dependencies and personalized-history scope creep.
- **Predicted:** A more attractive, curated home with no extra API requests, broken art, mobile overflow or regression to Wave 8 timing/location behavior.
- **Observed:** Independent builder-check reported "nothing important left". Test-first plan implemented through four tasks: 22 curated-helper tests; one catalog response shared by all rails; photo categories + ₹64 hero; deterministic shop art + warm light + empty states. Independent review found duplicate Framer layout IDs and catalog-failure skeletons; rail-scoped IDs + shared-error hiding were added, with component tests (70/70) and forced-500 local/public checks proving Fresh shows one error while curated rails disappear with zero product skeletons. Local and public audits show exactly one catalog request, correct filters, zero clipping at 320/390/412/768 px, 50/50 images and 44 px controls. Full `VERIFY OK`, domain 31/31, API 29/29 and typechecks passed. Cloudflare `4474bffc-0b68-49b4-852c-f11bda7e45d0` and release `v1.0.0-wave9-editorial-storefront` are live with verified APK digest 8247800CA2DFD838021AC2ABA4C3984CD9938A0C897307B3E5DC5072B169FE09. Physical handset GPS remains documented.
- **Decision:** kept

##### A12 — 2026-12-16 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added the approved Wave 10 English-first internationalization design: a dependency-free `I18nProvider` with English/Hindi/Tamil dictionaries, persistent native-script selector, English fallback, locale-aware money/dates, and customer-flow translations. Existing wallet-hide and all Wave 8/9 behavior remain included.
- **Rationale:** The user wants multiple Indian languages with English primary. A typed dictionary is proportional to three languages and avoids a new dependency; explicit high-frequency translations protect payment/delivery trust copy better than runtime machine translation.
- **Predicted:** Instant language switching without reload, no paise/status/backend behavior changes, no missing fallback or Indic overflow, and no reappearance of wallet controls.
- **Observed:** Builder-check raised four gaps, resolved in the design: implementer-authored conservative drafts for later native review; selector on Login as well as Account; shared checkout/product children included; localization limited to customer surfaces with global helpers unchanged. Implementation plan saved at `docs/superpowers/plans/2026-12-16-wave10-i18n.md`; no product code changed yet.
- **Decision:** kept

##### A13 — 2026-12-17 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Completed the Wave 10 plan and expanded its responsive gate from five localized surfaces to every customer route and real data state after the user explicitly requested no overlapping text in any language. Added settled text-collision checks for 12 customer views in English/Hindi/Tamil at 320/390/412/768 px in both themes, locally and on Workers; preserved native-language review and physical-GPS follow-ups in the release docs.
- **Rationale:** Tamil often needs more space than English, and page-width checks alone cannot detect two labels occupying the same pixels or untested bid/detail/support states. Repeating the same matrix locally and publicly proves the exact deployed layout rather than relying on translation intent.
- **Predicted:** Customer UI remains usable in every supported language without collisions, clipping, overflow, raw keys, runtime errors or wallet-network regressions; any discovered issue is fixed before the APK is published.
- **Observed:** Independent review found missing CARD/COD_DUE/ACKNOWLEDGED mappings and conditional order hooks; live detail testing also exposed React-Fragment SVG serialization and map-label collisions. The expanded matrix found bid grid/form overflow and install-dismiss overlap. All were fixed. Final results: domain 31/31, API 29/29, web 83/83, full `VERIFY OK`, 288 local + 288 public customer-view combinations with zero findings, Lighthouse contrast/target-size 1 in both themes, Astryx zero failures, Cloudflare `1bb69838-c4b2-45ec-8299-374ea88added`, and GitHub `v1.0.0-wave10-i18n` with matching local/remote APK digest. Native-language review and physical-handset GPS remain explicitly open.
- **Decision:** kept (the broader collision gate caught real narrow-screen defects before release and verified the final public build)

##### A14 — 2026-12-17 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added the user-authorized Wave 11 launch-polish design and native implementation plan: complete customer translations plus a permanent 12-view audit, copyable UUID-derived ticket references, backward-compatible saved-per-shop carts, lazy Home/Socket.IO, and one final deployment/release gate. Stable domain, provider credentials, native-language approval and physical-handset checks remain explicitly external.
- **Rationale:** The user asked to action every suggested improvement. Independent testable tracks preserve marketplace invariants while allowing broad customer polish without multi-shop checkout, migrations, runtime translation or false production-readiness claims.
- **Predicted:** Existing baskets and UUID routes migrate compatibly, all customer text remains covered by the 288-view matrix, initial JavaScript falls below 600 kB, and the verified web/APK release contains every code-actionable item.
- **Observed:** Design and plan saved; implementation has not run yet.
- **Decision:** kept

---

### P-13 — Astryx setup and generated conventions must be wired before component use

- **Root cause:** Installing Astryx packages alone leaves components unstyled and theme checks incomplete; generated agent docs also need to be read and followed rather than treated as an install-only task.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `AGENTS.md`; `GEMINI.md`; `astryx-themes.js`; `astryx-themes.d.ts`; `apps/web/src/main.tsx`; `package.json`; `package-lock.json`

#### Attempts

##### A01 — 2026-12-16 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Installed `@astryxdesign/core`, `@stylexjs/stylex`, `@astryxdesign/theme-neutral`, and `@astryxdesign/cli`; ran `npx @astryxdesign/cli init` and `npx astryx theme add neutral`; read generated docs; imported reset/core CSS and wired the generated neutral theme at the app root. Added a root theme declaration for TypeScript.
- **Rationale:** Generated instructions require stylesheets and a theme before Astryx components can render correctly; existing pages are preserved and extended instead of rewritten.
- **Predicted:** Doctor reports no missing stylesheet/theme failures and the existing app builds with the generated theme module.
- **Observed:** `astryx doctor` passes 24 checks with zero failures after setup; only the unrelated `astryx` name-on-PATH warning remains (`npx astryx` works). Production web build passed. The generated setup is committed separately from i18n product changes. Final Wave 10 `astryx doctor --built apps/web` reports 26 passes and zero failures, including built theme/stylesheet checks; the existing raw-element/className purity findings and PATH warning remain non-blocking and unchanged in kind.
- **Decision:** kept

---

### P-14 — Rust migration must prove compatibility and useful performance before cutover

- **Root cause:** Rewriting NestJS in Rust could consume weeks without improving a database-bound system or could silently change checkout, discovery, and provider contracts. A small measured pilot is required before any transactional migration or traffic change.
- **Model-specific:** no
- **Status:** active
- **Artifact:** `docs/superpowers/specs/2026-12-18-rust-api-pilot-design.md`; `docs/superpowers/plans/2026-12-18-rust-api-pilot.md`; `services/api-rs/`

#### Attempts

##### A01 — 2026-12-18 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added an approved read-only Rust pilot plan: local Axum health/discovery/catalog compatibility, shared PostgreSQL, unit tests, NestJS comparison, and explicit go/no-go evidence. No production deployment or write-path migration is allowed in this stage.
- **Rationale:** The user authorized Rust implementation after discussing benefits. Starting with real read-only compatibility protects current clients while producing evidence about whether further migration is justified.
- **Predicted:** Rust and NestJS return equivalent pilot responses; measured evidence determines whether to continue rather than assuming Rust is inherently better.
- **Observed:** Rust 1.100.1 installed; Axum health/discovery/catalog reads implemented and run on port 3001 with no production changes. `cargo fmt --check`, `cargo clippy -D warnings`, and 7/7 unit tests pass. Final release passes all 13 NestJS comparisons, including error envelopes and invalid input. Laptop medians are 4.81 ms vs 7.51 ms discovery and 6.96 ms vs 8.85 ms catalog; binary is 2,349,056 B. Evidence supports only a sandboxed transactional evaluation with load tests and rollback, not full cutover.
- **Decision:** kept (read-only pilot validates compatibility and gives a measured next-stage gate)

##### A02 — 2026-12-18 · nvidia/moonshotai/kimi-k3.1-pro
- **Modification:** Added a fixed-COD transactional pilot plan with real JWT auth, advisory-lock idempotency, stock/order writes, recipient/coupon/tip/slot/schedule/wallet support, and a recreated sandbox. No production traffic, current-database writes, offers, UPI/CARD, or realtime side effects are allowed.
- **Rationale:** The user authorized the next stage. A single high-value transaction is the correct way to test Rust correctness and performance without risking marketplace state.
- **Predicted:** Successful orders match NestJS invariants; replay/conflict/failure/concurrency cases never create duplicate stock deltas or partial writes.
- **Observed:** Authenticated fixed-COD checkout is implemented with recipient/coupon/tip/slot/schedule/wallet support. `cargo fmt --check`, clippy, and 12/12 unit tests pass. Final optimized binary passes all 13 prior read comparisons, a direct NestJS COD response comparison, and all 12 sandbox checks including rollback and concurrent replay. Release is 3,251,200 B. Only a staging load/failure evaluation is proposed; production cutover remains blocked.
- **Decision:** kept (transactional correctness proven in a disposable sandbox)
