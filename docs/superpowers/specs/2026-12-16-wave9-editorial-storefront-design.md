# Wave 9 — Fresh editorial storefront (design)

Date: 2026-12-16 · Branch: `release/wave-9-editorial-storefront` (from Wave 8 `aa76741`)
Direction approved by user: **A — Fresh editorial storefront** ("Go ahead" on 2026-12-16).

## Intent & why

Wave 8 made the storefront reliable, responsive and visually rich. The next meaningful gain is
**merchandising and content hierarchy**, not more glow, parallax or animation. Home should feel
like a curated neighbourhood grocery shop: real products to browse, useful price-led collections,
distinctive local shops, and clear actions. This wave reuses existing catalog data, routes and
self-hosted images; it does not introduce another visual framework or backend feature.

## Goals

1. Make categories and the hero feel editorial and product-led rather than decorative.
2. Add useful curated rails without extra API requests or changing shopping behavior.
3. Give nearby shops recognizable identities and make delivery information easier to scan.
4. Warm the light theme and add personality to empty states while preserving Wave 8's mobile,
   contrast, touch-target, motion-timing and launch-location behavior.

## Non-goals / anti-goals

- No new API endpoints, migrations, dependencies, checkout/cart changes or route rewrites.
- No personalized "Buy it again" rail yet; it needs order-history/product mapping and is separate.
- No shop-cover backend work. Discovery has no photo field; use deterministic branded shop art.
- No heavier glow, parallax, autoplay additions, dense card stacking or full-screen motion.
- No changes to money, stock, offers, orders, GPS, authentication, notifications or Android API config.

## Approaches

- **Chosen A — Fresh editorial storefront:** photo-led categories, offer hero, curated rails,
  branded shop art and warm light surfaces. Attractive while remaining useful and fast.
- **B — Quieter premium minimalism:** mostly spacing/type changes. Rejected as too small a gain.
- **C — Playful quick-commerce:** louder colors, illustrations and animated promotions. Rejected
  because it risks clutter and fights the clean Wave 6–8 base.

## Design

### 1. Photo-led categories + offer-driven hero

- `categoryArt(name)` maps existing category names to existing `/products/*.jpg` assets. Each
  category tile shows one product photograph with a theme-safe tinted overlay, while the current
  label and arrow remain readable. Images are decorative (`alt=""`, `aria-hidden`).
- Preserve the current category click behavior and six tone families. If a name has no mapping,
  retain the existing gradient/glyph presentation; no broken image URL is allowed.
- Hero slide 2 becomes a concrete **"Breakfast under ₹65"** offer: Amul Taaza ₹26 + six Farm Eggs
  ₹38 = **₹64**. CTA targets `#breakfast`; photos and chips use those real items/prices. Its stat
  is `₹64`, label `milk + 6 eggs`. Slides 1 and 3 retain their existing purpose and routes.
- Hero controls, timing, collage, dots and mobile behavior remain unchanged.

### 2. Curated rails from one catalog response

- `ProductRail` becomes a presentational, configurable component. `Home` fetches
  `/catalog/products?limit=24` once on mount/pull-refresh and passes the same `ProductHit[] | null`
  plus optional error to Fresh picks, Breakfast essentials and Under ₹50.
- `ProductRail` props: `id`, `eyebrow`, `title`, `actionLabel`, `actionTo`, `products`, `error?`,
  and optional `filter(product)`. Fresh picks keeps the current copy and unfiltered list.
- Breakfast uses a pure name matcher covering milk/bread/eggs/banana/tea/coffee/butter/curd/paneer.
  Under ₹50 uses `best_price_paise !== null && best_price_paise < 5000` (₹50 exactly is excluded).
- A curated section returns null only when its loaded filter has zero matches. Loading skeletons,
  rail sizing and the existing bid URL/action stay identical. Fresh picks displays the shared error;
  curated sections do not duplicate it.
- Product prices become more scannable (stronger price, quieter pack text, unchanged Bid button).

### 3. Distinctive nearby-shop cards

- `shopTone(shop.id)` deterministically selects one of six branded gradients from the shop id.
  A decorative `.shop-card-accent` adds a short colored identity band/pattern; no network image is
  requested and the layout never depends on an external asset.
- Existing avatar/name/rating/area/distance remain. Prep time gets stronger visual priority;
  delivery fee/product count stay secondary. Open/closed remains a badge, and Browse shop becomes
  a clear pill action. Rider cards keep their existing appearance and do not get shop accents.

### 4. Warm light theme + polished empty states

- Light theme `--bg` becomes a warm off-white and `--bg-tint` a complementary warm tint. Dark
  tokens remain unchanged. Contrast must remain ≥4.5:1 in both themes.
- Empty states keep their existing icon/title/hint API. Add a contained decorative illustration
  backdrop and a soft glyph medallion; no remote illustration dependency and no new animation.
- Existing motion, reduced-motion, 44 px hit areas and 320/390/412/768 px constraints remain.

## Files / boundaries

- New pure helpers: `apps/web/src/lib/curated-content.ts` (`categoryArt`, `isBreakfast`,
  `isUnder50`, `shopTone`).
- Modify: `Home.tsx`, `ProductRail.tsx`, `BannerCarousel.tsx`, `styles.css`, light token block.
- Tests: `apps/web/src/lib/__tests__/curated-content.test.ts` plus existing web suites.
- No server file changes. Android only receives the synced production web bundle.

## Verification

- New helper tests: known category/fallback art, breakfast inclusion/exclusion, price boundaries,
  deterministic shop tone. Existing web/domain/API suites and full `npm run verify` stay green.
- Local + public route/layout audits at 320/390/412/768 px in both themes: zero non-scroller
  clipped elements, ≥44 px targets, real images load, curated rails appear once with correct items.
- Live Lighthouse color-contrast + target-size pass; launch GPS and OTP login regression checks.
- CF deploy, `cap sync android`, debug APK build/signature/digest, GitHub release, WAVES/HANDOFF/SIM.
- Screenshots are not posted in the chat; verification uses numeric DOM/network evidence.
