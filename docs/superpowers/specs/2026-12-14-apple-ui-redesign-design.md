# Design: Apple-style UI redesign (Wave 6) — `release/wave-6-apple-ui`

**Date:** 2026-12-14 · **Status:** awaiting approval · **Scope:** `@nego/web` (shared by the Capacitor APK)

## Intent and why

The founder asked for the UI to feel like a professional Apple app. Today's look
is a "neon dark market": `#0a0e12` background, dual pink/yellow accents with
glow shadows, animated gradient blobs, gradient card borders, Playfair Display
headings, and emoji icons. It reads premium-gamer, not Apple. Apple's language
is: system typography, hairline separators, translucent materials, one accent
color, restrained elevation, spring motion, and proper glyph icons.

## Decisions already made (by the founder, 2026-12-14)

1. **Light + dark themes together**, not dark-only.
2. **System-wide via tokens** — overhaul the shared token/primitive layer so
   all 12 pages and all 4 roles (customer / merchant / rider / admin) inherit
   the new look; not customer-pages-only.
3. **SVG icon set** instead of emoji for nav and actions (empty-state
   illustrations may keep emoji).

## Goals

- iOS-HIG feel in both themes: pure grouped-list layout, large titles, capsule
  buttons, blur material bars, hairlines (`rgba(128,128,128,0.25)`-ish),
  one brand accent (nego pink `#f9105e`; yellow demoted to semantic
  "savings"/warning only), system font stack with SF-first fallbacks.
- Theme follows `prefers-color-scheme` by default, with a manual
  light/dark/auto toggle persisted in localStorage and applied via
  `data-theme` on `<html>` **before first paint** (inline boot script in
  `index.html`, no flash).
- Keep every existing behavior: routes, socket, cart, maps, chat, payments.
- Keep the hard a11y constraints: 390 px viewport works, all touch targets
  ≥ 44 px, `:focus-visible` rings remain, contrast ≥ 4.5:1 for text in both
  themes.

## Non-goals

- No information-architecture or route changes; no new features; no backend
  changes; product imagery unchanged (still Unsplash until R2 lands).
- Not a pixel-perfect clone of any Apple app; "Apple-like professional" is the
  bar.

## Anti-goals (what would make this a failure)

- Glow shadows, animated blobs, gradient borders, or the serif display font
  remaining anywhere in chrome/UI text.
- Light theme breaking the dark-only-styled components (Leaflet map tiles and
  popups, chat bubbles, payment sheet, tracking overlays).
- Any reduction of touch-target size or contrast below the current baseline.

## Approaches considered

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| A. Apple-dark token overhaul only | Fastest, lowest risk, but dark-only | Rejected — founder wants light + dark |
| B. Token overhaul + dual themes (`data-theme`) | Both themes at once; dark-only components need light variants; ~2× visual QA | **Chosen** |
| C. Tone down the neon theme (keep pink/yellow/serif/glows) | Cheapest, but doesn't read as Apple | Rejected |

## How it gets built (what's left to the builder)

1. **Tokens** — restructure `apps/web/src/styles.css`: shared `:root` +
   `:root[data-theme="light"]` + `:root[data-theme="dark"]` (dark ≈ current
   palette but neutralized: `#000` bg, white ink, hairline lines, neutral
   shadows). New/renamed tokens: `--bg`, `--bg-grouped`, `--surface`, `--ink`,
   `--ink-2`, `--muted`, `--line`, `--brand`, semantic `--ok/--danger/--warn`,
   `--font` (system stack), `--radius`, `--spring: cubic-bezier(0.22,1,0.36,1)`.
   Existing class names stay so pages don't churn; only their values change.
2. **Theme plumbing** — new `apps/web/src/lib/theme.tsx` (context + toggle,
   localStorage `nego-theme`, `prefers-color-scheme` default, updates
   `meta[name=theme-color]` and iOS status bar); inline boot script in
   `index.html` to set `data-theme` pre-paint; drop the Playfair Google-font
   link (keep Inter as non-Apple fallback); toggle UI on the Account page
   (segmented Auto/Light/Dark) plus a sun/moon icon button in the topbar.
3. **Chrome** — `AppShell.tsx`: topbar becomes a translucent material bar
   with hairline bottom (keeps existing condensed-on-scroll behavior);
   bottom nav becomes an iOS tab bar (blur material, hairline top, active tab
   = brand-colored icon + label, no gradient pill); cart FAB becomes a
   capsule. `AmbientBackground.tsx` blobs removed; replaced by a very subtle
   static radial tint (or nothing in light mode).
4. **Icons** — new `apps/web/src/components/Icon.tsx`: ~28 stroke-style inline
   SVGs (SF-Symbols-like: 1.8 stroke, round caps) — home, search, cart,
   tag/handshake, box, person, receipt, scooter, chart, back, star, pin,
   plus, minus, x, check, chevron-right, lock, bell, wallet, chat, camera,
   mic, play, pause, refresh, trash, pencil, eye, eye-off, logout, sun,
   moon, shield, headset, scooter. Sweep the ~37 emoji usages across 37 files
   (`AppShell` nav first, then pages/components); emoji may remain inside
   `Empty` illustration glyphs only.
5. **Component CSS** — migrate the per-component stylesheets
   (`components/chat.css`, `payment.css`, `feedback.css`) and all hardcoded
   rgba/hex colors in `styles.css` to tokens so both themes work; Leaflet
   tile filter and popup colors get a light-mode variant (no inversion in
   light); tracking-map overlays switch via tokens.
6. **Motion** — replace `ease` transitions in shared components with the
   spring curve; framer-motion page transitions stay (already subtle).
7. **Hero/cards** — `.premium-hero`/`.hero` become a solid brand-color panel
   (white text, no noise/glow/orb); cards become grouped-inset style
   (`--bg-grouped` page background + `--surface` cards with 0.5 hairline +
   soft shadow, radius 16–20).

## Files touched (estimate)

`apps/web/index.html`, `apps/web/src/styles.css` (major rewrite),
`apps/web/src/lib/theme.tsx` (new), `apps/web/src/components/Icon.tsx` (new),
`apps/web/src/components/AppShell.tsx`, `apps/web/src/components/AmbientBackground.tsx`,
`apps/web/src/components/{chat,payment,feedback}.css`, all `pages/*.tsx` and
`components/*.tsx` for the emoji sweep and hardcoded-color fixes, Account page
for the theme toggle.

## Verification

- `npm run build -w @nego/web` (tsc + vite) clean; root `npm run typecheck`.
- Visual pass in the browser at 390×844 and desktop, both themes, all four
  roles: Home, Search, Shop, Cart, Bids, Orders, tracking map, Merchant,
  Rider, Admin, Auth, Help. Screenshots before/after.
- Deploy web to Cloudflare Workers (`wrangler deploy`); APK rebuild via the
  usual release flow (Capacitor shares this code) — release tag per wave
  convention; log in `docs/WAVES.md`.
- `npm run verify` (API e2e) unaffected but run anyway as a smoke check.

## Open questions for the builder (settle during implementation, noted here)

- Hero panel: solid brand pink vs. neutral surface with brand eyebrow text —
  builder's call, must not use gradients/glows.
- Whether the wordmark keeps the serif "n" in the icon only (no UI serif).
- Exact SVG path set may grow if a page needs an unmapped glyph.
