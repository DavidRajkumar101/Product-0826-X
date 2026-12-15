# Wave 8 — Rich storefront + image reliability (design)

Date: 2026-12-15 · Branch: `release/wave-8-rich-storefront` (from `release/wave-7-worlds-best`)
Direction chosen by user: **A — Rich storefront refresh**. Additional user-reported bugs folded in: **product images keep loading and never display**, and **the latest deployed version does not fit mobile screens**. The user also asked for a fresh-session recovery that preserves prior work, does not repeat the older session's mistakes, does not become blocked, and does not post screenshots in the chat.

## Intent & why

Wave 6 gave the app an Apple-clean token base; Wave 7 added motion and notifications.
What still reads "not best" is **art direction**: a flat saturated pink hero wall, no real
imagery, muddy category tiles, flat card depth, dead-gray skeleton slabs, and an awkward
nearby-shops header. Separately, seeded product photos are hotlinked to
`images.unsplash.com`; on networks where that CDN is slow/blocked the `<img>` never fires
`onLoad`/`onError`, so the shimmer stays forever. Rich visuals are the gap — not more animation.

## Goals

1. Product images load instantly and reliably everywhere (web, APK, slow networks).
2. Home looks like a premium storefront: layered hero with real product photography,
   art-directed category tiles, elevated cards, shaped skeletons.
3. Both themes keep ≥4.5:1 contrast; 320/390/412/768 px layouts stay clean; all motion
   respects `prefers-reduced-motion`; ≥44 px touch targets.
4. On app launch, the app automatically requests the customer's current location once,
   resolves its address through the existing flow, and leaves a clear retryable error when
   permission/GPS fails. Manual retry remains available; Strict Mode must not double-request.

## Non-goals / anti-goals

- No "Chennai vs India" copy change (explicitly deferred by user).
- No new npm dependencies, no new API endpoints, no route/behavior changes beyond image loading.
- No Wave 6 token renames/removals (additive CSS only). No parallax/mesh showpieces.
- No merchant photo-upload feature; money/state-machine logic untouched.

## Approach (chosen A; B light-refinement and C bold-showcase rejected by user)

### 1. Self-hosted product imagery (bug fix)

- One-off download script (Temp dir, not shipped): fetch every `IMAGE_BY_PRODUCT`
  Unsplash URL at `w=400&q=80` into `apps/web/public/products/<slug>.jpg`
  (slug = kebab-case product name). ~25 photos ≈ 1 MB, committed as static assets.
- `seed.ts`: `IMAGE_BY_PRODUCT` values become same-origin `/products/<slug>.jpg`.
- Migration `019_wave8_local_product_images.sql`: data-only
  `UPDATE products SET image_url = '/products/<slug>.jpg' WHERE name = '<name>'
  AND image_url LIKE 'https://images.unsplash.com/%'` per seeded product.
- `ProductImage.tsx` hardening:
  - 8 s watchdog timer → `failed` (icon fallback) so no shimmer can outlive a hung request.
  - If the cached image is already `complete` on mount, show it immediately (no flash).
  - Existing shimmer + spring fade + icon fallback retained; reduced-motion aware.
- Result: images served same-origin from Cloudflare Workers static assets and bundled
  inside the Android APK — no third-party dependency at render time.

### 2. Hero redesign (`BannerCarousel.tsx` + `styles.css`)

- Replace the flat saturated fill with a **layered composition**: deep per-slide tinted
  gradient (existing slide hues softened), two soft radial glows, existing grain retained.
- Right side: **product-photo collage** — 2–3 overlapping real self-hosted photos in
  slightly rotated rounded frames with frosted price chips (e.g. "₹26 · Amul Taaza").
  Photos come from part 1, so the hero also benefits from instant loading.
- Callout becomes a **frosted-glass card** (`backdrop-filter` blur, white/ink text at
  ≥4.5:1 — the yellow-on-pink eyebrow goes away).
- CTAs unchanged (routes identical); dots/counter unchanged; slide auto-advance unchanged.
- Light theme: pastel-tinted surfaces, dark ink, same collage.
- 390 px: collage collapses to a single compact photo card beside/below the copy;
  nothing overflows; tap targets stay ≥44 px.

### 3. Category tiles (Home)

- Six theme-aware gradient tones with a frosted circular glyph badge (larger icon),
  name bottom-left, arrow chip top-right; hover lift retained (transform-only).
- Text/icon contrast verified per tone in both themes.

### 4. Card depth & grids

- Product/shop cards: 18 px radius, 1 px ring + soft two-layer elevation shadow,
  media `scale(1.04)` on hover (reduced-motion off), gradient monogram shop avatars.
- Buy-mode cards + trust strip adopt the same ring/elevation language; trust icons
  sit in tinted circles.

### 4b. Account page fixes (from user screenshot 2026-12-15)

- "Save & reload" currently renders as a broken pink circle with 3-line wrapped text →
  normal pill button laid out below/beside the input, single-line label, ≥44 px.
- Sign-out button uses an off-brand saturated red → token-driven `btn danger` styling
  consistent with the rest of the app.
- Connection card is developer-facing and confuses end users → collapsed behind an
  "Advanced · Connection" disclosure row (expanded by default only in dev builds);
  content and override behavior unchanged.

### 5. Skeletons & section headers

- Shaped skeletons: product-card skeleton (media block + two text lines) and shop-card
  skeleton replace gray slabs on Home, Search, Shop, ProductRail.
- Nearby-shops/riders header: address clamped to one truncated line (`text-overflow`),
  section title cannot wrap awkwardly.

### 6. Deployed mobile fit (user-requested recovery scope)

- Reproduce the deployed problem before changing it. At a 320 px viewport, the deployed
  `.page` is 292 px wide but its grid track and hero/cards render 772 px wide;
  `body { overflow-x:hidden }` clips them, so `document.scrollWidth === innerWidth` is
  not sufficient evidence of a fitting page.
- Fix the component/grid ownership: `.page` uses `minmax(0,1fr)` and direct children may
  shrink with `min-width:0`. Horizontal product/chip rails scroll inside their own boxes;
  they must not size the whole page from their min-content width.
- Audit Home, Search, Cart, Bids, Orders, Account and Login at 320, 390, 412 and 768 px.
  Visible non-scroller content must remain inside the viewport; intentional rail children
  are excluded only when their containing rail itself fits.
- Preserve the image watchdog, same-origin images, corrected Framer seconds conversions,
  shaped skeletons and Account disclosure while fixing layout. No global `overflow-x` patch
  is accepted as the sole fix.
- Verify the same rules locally and after deployment. Browser evidence is numeric DOM/layout
  data; screenshots are not posted in the chat.

### 7. Automatic current location on launch (user-requested)

- `LocationProvider` invokes the existing `useMyLocation()` flow once on mount. Web uses the
  browser Geolocation API; Android uses the existing Capacitor permission request and 15 s
  one-shot native timeout. No second location service or continuous watcher is introduced.
- A ref-backed in-flight guard makes the callback stable: React Strict Mode, locating-state
  rerenders and repeated taps cannot create duplicate requests. After completion, manual
  retry works normally.
- On success, show exact coordinates immediately and then the reverse-geocoded address; on
  address-service failure, retain the exact coordinates as today. On permission/GPS failure,
  preserve the last valid location and show the existing actionable retry message.
- The persisted location remains the initial fallback only while automatic detection is
  pending; it must not be presented as a fresh GPS fix. No continuous background tracking,
  schema, API or role-flow changes are included.

## Verification

- `npm test -w @nego/domain`, `npm run test:api`, `npm run verify` — all green.
- `npm run build -w @nego/web` (+ API build for the migration) clean.
- Every `/products/*.jpg` returns 200 on the deployed Workers site; browser pass shows
  real photos in hero, Fresh picks, Search, Shop — light + dark.
- Numeric mobile-layout evidence at 320/390/412/768 px before and after deployment; no
  visible non-scroller content outside the viewport. Screenshots may be captured for local
  diagnosis if needed, but they are not posted in the chat.
- CF deploy; `cap sync android` + debug APK; GitHub release
  `v1.0.0-wave8-rich-storefront`; `docs/WAVES.md` + `docs/HANDOFF.md` updated.
