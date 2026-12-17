# Wave 11 Launch Polish Implementation Plan

> **For agentic workers:** implement task-by-task natively in this session. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete the code-actionable customer polish and reproducible quality gates, then deploy web/Android while leaving only explicit external blockers open.

**Architecture:** Extend the existing typed dictionaries and customer components, derive ticket labels from UUIDs, keep one active cart with a persisted basket map, and lazily load Home/Socket.IO. No backend/schema/checkout redesign is required.

**Tech Stack:** React 19, TypeScript, Vitest, Playwright (development-only), Vite 5, Cloudflare Workers, Capacitor 6.

**Spec:** `docs/superpowers/specs/2026-12-17-wave11-launch-polish-design.md`

## Global Constraints

- English remains default/fallback; unknown keys return the key and missing translations use English.
- No backend, migration, checkout-body, money, stock, status, product/shop/address-name, or wallet behavior changes.
- One active shop per checkout; other baskets are local saved state only.
- Keep 320/390/412/768 px layouts, ≥44 px targets, launch GPS and Wave 8–10 behavior.
- New copy is marked for native-language review; external provider/domain/device work cannot be marked complete.

## Review Focus

- Switching A→B→A restores the correct shop, quantities, stock caps and totals; clearing B leaves A intact (Task 3 tests).
- Existing `nego.cart` data migrates without losing the active basket or duplicating it in `nego.cartsByShop` (Task 3 tests).
- Ticket copy uses the full UUID-derived label consistently in Help/admin and never changes route IDs (Task 2 tests).
- Dynamic Socket.IO still subscribes once, ignores stale cleanup, and closes only the current token socket (Task 4 tests).
- Long Tamil controls and saved-basket rows pass the same 288-combination settled collision audit locally and publicly (Tasks 1 and 5).

---

### Task 1: Complete customer translations and permanent UI audit

**Files:**
- Modify: `apps/web/src/lib/i18n.tsx`
- Modify: customer-owned files in `apps/web/src/pages/{Search,Shop,Bids,Help}.tsx`
- Modify: customer children in `apps/web/src/components/`, including ProfileEditor, AddressBook, notifications, OrderMap, OrderChat, PaymentPanel and OrderFeedback
- Modify: `apps/web/src/lib/__tests__/i18n.test.tsx`
- Create: `apps/web/scripts/audit-customer-ui.mjs`
- Modify: `apps/web/package.json` and root lockfile for development-only Playwright

**Interfaces:** existing `useI18n()`, `useLocalizedStatus()`, `formatMoney`, `formatDateTime`, and `formatRelativeTime`; script accepts a base URL argument and defaults to `http://127.0.0.1:4174`.

- [ ] **Step 1:** Add a dictionary-completeness test asserting every English key has a non-empty Hindi and Tamil value, plus focused tests for newly mapped dynamic values. Run the focused test and record any missing-key failures.
- [ ] **Step 2:** Localize remaining customer-visible labels, controls, validation and customer-owned order children. Preserve stored values, backend errors without stable mappings, and merchant/rider/admin-only files.
- [ ] **Step 3:** Move the settled 12-view overlap audit into `apps/web/scripts/audit-customer-ui.mjs`, with real cart/bid/order/ticket states, text-collision/clipping/raw-key/page-error/wallet assertions and a documented `audit:ui` command.
- [ ] **Step 4:** Run `npm run test:web` and the local 288-check audit; fix all findings, then commit `feat(i18n): complete customer coverage and layout audit`.

### Task 2: Visible support-ticket references

**Files:**
- Create: `apps/web/src/lib/ticket.ts` and `apps/web/src/lib/__tests__/ticket.test.ts`
- Create: `apps/web/src/components/TicketReference.tsx`
- Modify: `apps/web/src/pages/Help.tsx`, `apps/web/src/components/SupportInbox.tsx`, `apps/web/src/lib/i18n.tsx`, `apps/web/src/styles.css`

**Interfaces:** `ticketReference(id: string): string` returns `SUP-` plus the first eight normalized hexadecimal characters (uppercase); `TicketReference({ id })` displays/copies that label. Full UUIDs remain in API calls and component keys.

- [ ] **Step 1:** Write failing tests for deterministic formatting, UUID punctuation, empty input, and copy success/failure feedback.
- [ ] **Step 2:** Implement the helper and accessible 44 px `TicketReference`, using Clipboard API with a graceful error state.
- [ ] **Step 3:** Render references beside customer ticket subjects/conversations and admin inbox tickets without changing selected IDs or API routes. Localize customer copy; admin text remains English.
- [ ] **Step 4:** Run focused tests, web build and a live Help conversation check; commit `feat(support): add copyable ticket references`.

### Task 3: Saved-per-shop carts and clear switching

**Files:**
- Modify: `apps/web/src/lib/cart.tsx`
- Create: `apps/web/src/lib/__tests__/cart.test.tsx` and `apps/web/src/components/SavedBaskets.tsx`
- Modify: `apps/web/src/components/AppShell.tsx`, `apps/web/src/pages/Cart.tsx`, `apps/web/src/components/CartSheetContent.tsx`, `apps/web/src/lib/i18n.tsx`, `apps/web/src/styles.css`

**Interfaces:** cart adds `savedBaskets: StoredCart[]`, `resumeBasket(shopId: string)`, `switchInfo: { fromShopName: string; toShopName: string } | null`, and `clearSwitchInfo()`. `add`, `setQuantity`, and `clear` affect only the active shop.

- [ ] **Step 1:** Write failing provider tests for legacy migration, A→B preservation, B→A resume, independent quantities/totals, stock caps, clear-active-only, and reload persistence.
- [ ] **Step 2:** Implement backward-compatible `nego.cart` plus `nego.cartsByShop` storage and the new cart API without changing checkout bodies or server rules.
- [ ] **Step 3:** Add a translated switch notice and 44 px saved-basket resume controls to Cart/CartSheet; explain that checkout remains one shop at a time.
- [ ] **Step 4:** Run focused tests and real A→B→A browser checks at 320/390/412/768 px, then commit `feat(cart): save and resume shop baskets`.

### Task 4: Reduce initial JavaScript without changing realtime behavior

**Files:**
- Modify: `apps/web/src/App.tsx`, `apps/web/src/lib/socket.ts`
- Test: `apps/web/src/lib/__tests__/socket.test.ts` or an existing socket-focused suite

**Interfaces:** Home becomes a lazy route; Socket.IO is type-only at module load and dynamically imported on first subscription. Public `closeSocket()` remains synchronous.

- [ ] **Step 1:** Record the current entry bundle, then write failing tests for dynamic subscription, duplicate-token reuse, cleanup, and token replacement.
- [ ] **Step 2:** Implement lazy Home and race-safe dynamic Socket.IO loading with one socket per token and listener cleanup.
- [ ] **Step 3:** Run tests and production build; verify separate Home/Socket chunks and reduce the initial entry below 600 kB minified without hiding payload in another eager route.
- [ ] **Step 4:** Verify live OTP/login, order updates and map/order rendering, then commit `perf(web): lazy load home and realtime client`.

### Task 5: External readiness, full verification and release

**Files:**
- Create: `docs/PRODUCTION_READINESS.md`
- Modify: `docs/OPEN_ITEMS.md`, `docs/WAVES.md`, `docs/HANDOFF.md`, this plan, `.opencode/harness-memory/SIM.md`

- [ ] **Step 1:** Document owner steps for stable API domain, Twilio/Razorpay/R2 credentials, native-language review and physical-handset GPS; do not mark them complete.
- [ ] **Step 2:** Run domain/API/web tests, `npm run typecheck`, `npm run verify`, Astryx built audit, SIM validation and all unit/browser regressions.
- [ ] **Step 3:** Production-build with the healthy tunnel and run 288 local + 288 public settled customer-view checks plus Lighthouse contrast/target-size in both themes.
- [ ] **Step 4:** Deploy Workers, sync/build/sign APK, publish `v1.0.0-wave11-launch-polish`, and verify remote asset size/digest via GitHub API.
- [ ] **Step 5:** Record exact deployment/bundle/APK evidence and remaining external blockers; commit and push the release branch.
