# Wave 9 Fresh Editorial Storefront Implementation Plan

> **For agentic workers:** implement task-by-task in this session (native execution, as Wave 8). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Home feel like a curated editorial grocery storefront without changing backend or checkout behavior.

**Architecture:** Reuse the current catalog endpoint and self-hosted images. Fetch products once in `Home`, pass them to configurable presentational rails, and add pure mapping/filter helpers, deterministic shop art and additive theme CSS.

**Tech Stack:** React 19 + TypeScript, Vite 5, Framer Motion, Vitest 2, Playwright numeric layout checks, Cloudflare Workers static assets, Capacitor Android.

**Spec:** `docs/superpowers/specs/2026-12-16-wave9-editorial-storefront-design.md`

## Global Constraints

- No new API endpoints, migrations, dependencies, checkout/cart changes or route rewrites.
- No shop-cover backend or personalized-history work. No glow/parallax/autoplay additions.
- Preserve Wave 8: 320/390/412/768 px fit, ≥44 px targets, ≥4.5:1 contrast, reduced motion,
  Framer seconds, launch GPS, image watchdog and 29 same-origin images.
- One `/catalog/products?limit=24` request per Home mount/refresh, shared by all three rails.
- Screenshots are not posted in the chat; use numeric DOM/network evidence.

## Review Focus

- Unknown category → existing gradient/glyph fallback; never a broken photo URL.
- `null` price → excluded from Under ₹50; ₹49.99 included, ₹50.00 excluded.
- Loaded empty curated filter → section omitted, not a blank rail or duplicate error.
- Long shop/product names and longer Home → no horizontal overflow at 320 px.
- Warm light surfaces → text contrast stays ≥4.5:1; repeated catalog response → exactly one request.

---

### Task 1: Pure editorial helpers + failing tests

**Files:**
- Create: `apps/web/src/lib/curated-content.ts`
- Test: `apps/web/src/lib/__tests__/curated-content.test.ts`

**Interfaces:**
- Produces: `categoryArt(name: string): string | null`, `isBreakfast(product: {name:string}): boolean`, `isUnder50(product: {best_price_paise:number|null}): boolean`, `shopTone(id: string): number` (0–5).

- [ ] **Step 1: Write failing tests.** Assert tomato/milk mappings and unknown-category null; Farm Eggs/Milk Bread/Nescafe included, atta/onion excluded; null/negative/5000 excluded and 0/4999 included; shop tone is deterministic and within 0–5.
- [ ] **Step 2: Run** `npm run test:web -- src/lib/__tests__/curated-content.test.ts`; confirm module-not-found failure.
- [ ] **Step 3: Implement the pure helpers** using existing `/products/*.jpg` paths only. Breakfast name matching covers milk/bread/egg/banana/tea/coffee/butter/curd/paneer case-insensitively.
- [ ] **Step 4: Rerun the focused test** and require all new assertions green.
- [ ] **Step 5: Commit** `feat(editorial): add category art and curated rail helpers`.

### Task 2: Shared-data configurable `ProductRail`

**Files:**
- Modify: `apps/web/src/components/ProductRail.tsx`
- Modify: `apps/web/src/pages/Home.tsx`

**Interfaces:**
- Export `ProductHit` and `ProductRailProps` from `ProductRail.tsx`.
- Props: `id`, `eyebrow`, `title`, `actionLabel`, `actionTo`, `products: ProductHit[] | null`, `error?: string | null`, `filter?: (product: ProductHit) => boolean`, `hideOnError?: boolean`.
- `ProductRail` passes `layoutScope={`${id}:`}` into `ProductCard` so duplicate products in concurrent rails never share Framer `layoutId` values. Shared errors are passed to every rail; `hideOnError` omits curated rails while Fresh shows the only error.
- Home owns `railProducts`/`railError`, loaded once with `/catalog/products?limit=24` on mount and `refreshKey`.

- [ ] **Step 1: Move catalog fetching into Home** with cancellation and the existing `refreshKey`; keep search-product state separate.
- [ ] **Step 2: Make ProductRail presentational.** Keep current skeleton, bid URL, card markup and Fresh picks defaults in call sites. Render the error only when passed; apply optional filter and return null when a loaded filtered list is empty.
- [ ] **Step 3: Render three rails:** Fresh picks (unfiltered), `#breakfast` (`isBreakfast`), and `#under-50` (`isUnder50`). Pass the shared error only to Fresh picks.
- [ ] **Step 4: Run** `npm run test:web` and `npm run build -w @nego/web`.
- [ ] **Step 5: Commit** `feat(home): share one catalog response across curated rails`.

### Task 3: Photo-led category tiles + breakfast offer hero

**Files:**
- Modify: `apps/web/src/pages/Home.tsx`
- Modify: `apps/web/src/components/BannerCarousel.tsx`
- Modify: `apps/web/src/styles.css`

**Interfaces:**
- Consumes `categoryArt()` and existing assets. No new public behavior beyond `#breakfast` from Task 2.

- [ ] **Step 1: Add decorative category images only when `categoryArt` returns non-null.** Keep label, arrow, tones and `setActiveCategory`; unknown names retain current glyph/gradient.
- [ ] **Step 2: Change slide 2** to title `Breakfast under ₹65`, CTA `#breakfast`, milk+egg photos, `₹64` / `milk + 6 eggs` stat. Keep all other slides and carousel logic unchanged.
- [ ] **Step 3: Add theme-safe photo overlays and price hierarchy CSS** (stronger price, quieter pack). Do not change 44 px targets or mobile widths.
- [ ] **Step 4: Run** `npm run test:web` and production web build; verify each rendered category `img` returns 200.
- [ ] **Step 5: Commit** `feat(home): photo-led aisles and breakfast offer hero`.

### Task 4: Shop identity art + warm light surfaces + empty states

**Files:**
- Modify: `apps/web/src/pages/Home.tsx` (`ShopCard` only)
- Modify: `apps/web/src/styles.css`
- Modify: no `ui.tsx` markup (use existing `.empty`/`.glyph` hooks)

**Interfaces:**
- Consumes `shopTone(id): number`; renders `.shop-card-accent.shop-tone-N` only inside `ShopCard`, never rider cards.

- [ ] **Step 1: Add the accent band** before `.shop-card-top`, using a decorative initial/pattern with `aria-hidden`; keep existing avatar `layoutId` and name layout.
- [ ] **Step 2: Add six gradient tone pairs and scan-priority CSS** for prep time and Browse pill, preserving long-name truncation and 44 px actions.
- [ ] **Step 3: Warm only light `--bg`/`--bg-tint`** and add contained `.empty::before/after` + glyph medallion styling without extra animation.
- [ ] **Step 4: Run** `npm run test:web` and web build; check light/dark contrast and 320/390/412/768 px numeric layout.
- [ ] **Step 5: Commit** `feat(home): branded shop art, warm light theme and empty-state polish`.

### Task 5: Full verification, deploy, release and handoff

- [ ] **Step 1:** `npm test -w @nego/domain`, `npm run test:api`, `npm run test:web`, `npm run typecheck`, `npm run verify` — all green.
- [ ] **Step 2:** Local production browser audit: one `/catalog/products?limit=24` per mount, every Under ₹50 card price `<5000`, only breakfast-matching cards in `#breakfast`, no empty curated rail, 14+ real images, zero clipped non-scroller elements at all widths.
- [ ] **Step 3:** Production build with the current healthy `VITE_API_BASE`; deploy `npx wrangler deploy --config wrangler.jsonc` and record version/bundle.
- [ ] **Step 4:** Repeat public mobile/layout/image checks, OTP login, launch GPS and both-theme Lighthouse contrast/target-size checks.
- [ ] **Step 5:** `npx cap sync android`; `.\gradlew assembleDebug`; record size, SHA-256 and v1+v2 signature result.
- [ ] **Step 6:** Push branch and publish `v1.0.0-wave9-editorial-storefront`; verify uploaded APK size/digest through GitHub API.
- [ ] **Step 7:** Update `docs/WAVES.md`, `docs/HANDOFF.md`, plan checkboxes and SIM observed outcome; final commit + push. Physical handset checks remain documented if no device is attached.
