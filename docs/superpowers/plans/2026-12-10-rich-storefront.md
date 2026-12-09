# Rich Customer Storefront Implementation Plan

> **For agentic workers:** Implement task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make the customer storefront (Home → Shop → Cart → Bids) **look like Zepto** — dark theme, magenta accent, category tiles, banner/product carousels, real product photos, morphing add-to-cart, shimmer skeletons, and a persistent animated cart bar.

**Architecture:** Real product image URLs are added to the seed and stored in the existing `products.image_url` column (the API already returns it). The frontend is re-themed to Zepto's palette (dark `#101418`, magenta `#f9105e`) and renders images through one shared `ProductImage` component (lazy-load + shimmer + emoji fallback). Animations use `framer-motion`.

**Tech Stack:** React 19, Vite, TypeScript, `framer-motion`, existing `socket.io-client`/`react-router-dom`. No backend logic changes beyond the seed.

**Spec:** Approved in conversation on 2026-12-10. Requirements: match Zepto's look (dark + magenta theme and layout), real product images (hotlinked, emoji fallback), rich animated UI for the customer storefront only, Framer Motion. Non-goals: merchant/rider/admin consoles, offline image bundling, backend changes. Boundary: original code and nego's own brand name; no Zepto logo/copy/assets copied.

## Global Constraints

- Customer storefront only: `Home.tsx`, `Shop.tsx`, `Cart.tsx`, `Bids.tsx`, `styles.css`, `AppShell.tsx` (bottom nav), and shared components. Do not change merchant/rider/admin pages.
- Re-theme to Zepto's palette: `--bg #101418`, `--surface #2e3642`, `--ink #eaedf1`, `--muted #8b96a7`, `--brand #f9105e`, `--accent #f9d310`, `--ok #42b347`, `--danger #ed2724`. Keep the nego name/logo.
- Money stays integer paise; no backend API shape changes.
- All builds must pass `npm run build -w @nego/web` (strict TS).
- No new runtime deps except `framer-motion`.
- Emoji glyph must remain the fallback for any image that fails to load.

## Review Focus

1. **Broken image URL** — an image that 404s must fall back to the emoji glyph, not a broken `<img>` or blank box. → Task 2's `onError` path; verified in Task 3–5 browser checks.
2. **Rapid add-to-cart taps** — tapping `+` quickly must keep the quantity and animation correct (no skipped counts). → Task 4's stepper; verified in browser.
3. **Empty cart** — with zero items the bottom bar must hide/animate away, not flash. → Task 5; verified in browser.
4. **Shop without images** — products with `image_url = null` must still render the emoji. → Task 2 fallback; covered by existing seeded rows before re-seed.
5. **Slow network** — images must show a shimmer, not a layout jump, while loading. → Task 2's fixed-aspect skeleton; verified in browser.

---

### Task 0: Re-theme to Zepto's dark + magenta palette

**Files:**
- Modify: `apps/web/src/styles.css` (replace the `:root` tokens and dark-surfaces), `apps/web/src/components/AppShell.tsx` (header + bottom nav), `apps/web/index.html` (theme-color meta)

**Interfaces:**
- Produces: the shared CSS design tokens used by every storefront component.

- [ ] **Step 1: Replace `:root` tokens with the Zepto palette**

`--bg #101418`, `--surface #1b211d`, `--surface-soft #2e3642`, `--ink #eaedf1`, `--ink-2 #a9b0c2`, `--muted #8b96a7`, `--line #2e3642`, `--brand #f9105e`, `--brand-soft rgba(249,16,94,0.14)`, `--accent #f9d310`, `--ok #42b347`, `--danger #ed2724`, `--shadow` (softer, dark-friendly). Update the body background gradients to dark. Recolor the brand mark and any green/amber usages.

- [ ] **Step 2: Header + bottom nav in Zepto style**

Magenta brand mark on dark; 5-tab bottom nav (Home / Categories / Cart / Search / Account) with the active tab tinted magenta and a cart count badge. Keep the location chip.

- [ ] **Step 3: Build to verify tokens apply**

Run: `npm run build -w @nego/web` → success.

- [ ] **Step 4: Commit** `feat: re-theme storefront to Zepto dark/magenta`

### Task 1: Real product image URLs in the seed

**Files:**
- Modify: `services/api/src/scripts/seed.ts` (the `PRODUCTS` array and the product `INSERT`)

**Interfaces:**
- Produces: each seeded product has an `image_url` (text) column set to a real photo URL. The `ProductSeed` type gains `image?: string`.

- [ ] **Step 1: Add an `image` field to every product in `PRODUCTS`**

Real branded/recognisable photo URLs (hotlinked from Indian grocery CDNs) for all 37 products. Verify each URL loads (HTTP 200) while writing them; leave a product without `image` only if no working URL is found (it stays on the emoji fallback).

- [ ] **Step 2: Write `image_url` in the product `INSERT`**

Change `INSERT INTO products (name, brand, unit, pack_size, category_id)` to also include `image_url`, and pass `product.image ?? null`.

- [ ] **Step 3: Re-seed and verify**

Run: `$env:DATABASE_URL="postgresql://nego:nego@localhost:5433/nego"; node services/api/dist/scripts/seed.js --reset`
Then: `psql -h localhost -p 5433 -U nego -d nego -c "select count(*) from products where image_url is not null;"` → expect 30+.

- [ ] **Step 4: Commit** `feat: add real product image URLs to seed`

### Task 2: `framer-motion` + shared `ProductImage` component

**Files:**
- Create: `apps/web/src/components/ProductImage.tsx`
- Modify: `apps/web/package.json` (dep `framer-motion`)

**Interfaces:**
- Produces: `ProductImage({ src, alt, emoji, size }: { src: string | null | undefined; alt: string; emoji: string; size?: number })` — renders a fixed-aspect square `<motion.img>` with a shimmer skeleton while loading, fade-in on load, and an emoji tile on error or null `src`.

- [ ] **Step 1: Install the dependency**

Run: `npm install framer-motion -w @nego/web`

- [ ] **Step 2: Implement `ProductImage`**

Lazy (`loading="lazy"`), `object-fit: cover`, fixed square aspect ratio (CSS), `useState` for `loading`/`error`, `AnimatePresence`/`motion` for the fade and the shimmer.

- [ ] **Step 3: Build to verify types**

Run: `npm run build -w @nego/web` → expect success.

- [ ] **Step 4: Commit** `feat: add ProductImage with lazy load + shimmer + fallback`

### Task 3: Home page — Zepto layout (search, category tiles, carousels, product rows)

**Files:**
- Modify: `apps/web/src/pages/Home.tsx`

- [ ] **Step 1: Prominent search bar under the header** (full-width, dark surface, magenta focus ring).

- [ ] **Step 2: Category tile rail** — colored icon+label tiles in a horizontal row, `motion` selection spring, active tile tinted magenta.

- [ ] **Step 3: Banner carousel** — a horizontally swipeable/auto-advancing promo strip (dark cards with magenta/yellow accents); replace the current hero, keep the "name your price" pitch as the first banner.

- [ ] **Step 4: Horizontal product carousels** per category — rows of product cards (image, name, weight, price + MRP strikethrough + discount %) with `ProductImage`; replace emoji glyphs.

- [ ] **Step 5: Nearby shops as a carousel** with shimmer skeletons while loading and staggered entrance animation.

- [ ] **Step 6: Build + browser verify** (layout matches the Zepto feel, images render, carousels scroll). Commit `feat: zepto-style home page`.

- [ ] **Step 4: Use shimmer skeletons** for the shop grid and search results (replace plain `Skeleton` where images/products load).

- [ ] **Step 5: Build + browser verify** (home loads, images render, no broken-image boxes, animations play). Commit `feat: rich animated home page`.

### Task 4: Shop page — morphing stepper + condensing header + images

**Files:**
- Modify: `apps/web/src/pages/Shop.tsx`

- [ ] **Step 1: Replace glyphs with `ProductImage`** in the product list.

- [ ] **Step 2: Morphing add-to-cart** — the "Add" button scales/turns into the `−/+` stepper with `layout` animation; quantity bump on change; rapid-tap correctness (functional state stays in `cart.tsx`).

- [ ] **Step 3: Sticky header that condenses on scroll** (smaller title/padding past a scroll threshold).

- [ ] **Step 4: Staggered entrance animation** for product rows.

- [ ] **Step 5: Build + browser verify** (add/remove items rapidly, image loading, header condense). Commit `feat: animated shop page with morphing stepper`.

### Task 5: Bottom cart bar + Cart page

**Files:**
- Modify: `apps/web/src/pages/Shop.tsx` (bottom bar), `apps/web/src/pages/Cart.tsx`, `apps/web/src/components/AppShell.tsx` (nav badge)

- [ ] **Step 1: Animated bottom cart bar** — slides up when the cart has items, hides when empty, total slides/pulses on change, bright "View Cart →" CTA.

- [ ] **Step 2: Cart page images** — `ProductImage` per line item; animate line add/remove with `AnimatePresence`.

- [ ] **Step 3: Nav cart badge pulse** on count change.

- [ ] **Step 4: Build + browser verify** (empty→add→cart flow animates). Commit `feat: animated cart bar and cart page`.

### Task 6: Bids page animations

**Files:**
- Modify: `apps/web/src/pages/Bids.tsx`

- [ ] **Step 1: Offer cards slide/stagger in** as they arrive (the realtime offer refresh already re-renders).

- [ ] **Step 2: "Best match" card glow** and countdown timer pulse as it approaches zero.

- [ ] **Step 3: Smooth tab/mode transitions** (BID ↔ QUOTE).

- [ ] **Step 4: Build + browser verify**. Commit `feat: animated bidding pages`.

### Task 7: Final polish, build, commit

**Files:**
- Modify: `apps/web/src/App.tsx` (route transition), `apps/web/src/styles.css` (small additions)

- [ ] **Step 1: Route-level page transition** (fade/slide on navigation via `AnimatePresence`).

- [ ] **Step 2: Rebuild web, rebuild API (no change but confirm), run full `npm run verify`** to ensure nothing regressed.

- [ ] **Step 3: Re-sync Android assets + rebuild APK** so the native build also gets the new UI (`npx cap sync android`).

- [ ] **Step 4: Commit** `feat: route transitions and final polish`.
