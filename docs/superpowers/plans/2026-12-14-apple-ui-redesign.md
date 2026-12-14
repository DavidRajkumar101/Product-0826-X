# Apple-style UI redesign (Wave 6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans (native execution in this session) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make `@nego/web` (and the Capacitor APK that shares it) feel like a professional Apple app in both light and dark themes — system typography, hairlines, translucent materials, one brand accent, spring motion, SVG icons — with zero behavior changes.

**Architecture:** Restructure the single design-token layer (`apps/web/src/styles.css`) into `:root` + `:root[data-theme="light"]` + `:root[data-theme="dark"]`; add a tiny theme manager (`lib/theme.tsx`) that sets `data-theme` on `<html>` pre-paint via an inline boot script in `index.html`; add `components/Icon.tsx` (stroke SVG set) and sweep emoji out of chrome/actions; restyle shared chrome in `AppShell.tsx` (topbar, tab bar, cart FAB); migrate the three per-component CSS files and hardcoded colors to tokens; verify by build + browser passes, then deploy Workers + APK release.

**Tech Stack:** React 19 + Vite 5 + react-router 7 + framer-motion 15 + leaflet; plain CSS (no Tailwind); no new runtime dependencies (hand-rolled SVG icons). Deploy: `npx wrangler deploy --config wrangler.jsonc` (assets `./apps/web/dist`).

**Spec:** `docs/superpowers/specs/2026-12-14-apple-ui-redesign-design.md` (approved 2026-12-14)

## Global Constraints

- 390 px viewport must work; every touch target ≥ 44 px; `:focus-visible` outline stays; text contrast ≥ 4.5:1 in both themes.
- No behavior/route/socket/cart changes — CSS + icon markup only. Business rules untouched (API not in scope).
- No new npm dependencies. Keep Inter as the non-Apple font fallback; remove the Playfair Display link (wordmark becomes system-font semibold in a pink rounded square).
- Theme default = `prefers-color-scheme`; manual override persisted in `localStorage("nego-theme")` as `"auto" | "light" | "dark"`; applied pre-paint; `meta[name=theme-color]` and iOS status bar updated on change.
- Existing CSS class names stay stable so pages don't churn; only token values + a few chrome class internals change.
- Branch: `release/wave-6-apple-ui`. Commit frequently. Web deploy needs `VITE_API_BASE=https://michigan-jerry-lace-beatles.trycloudflare.com` at build time.

## Review Focus

- Light theme must not break dark-only-styled components: Leaflet tiles/popups/controls, tracking-map overlays, chat bubbles, payment sheet — each gets a light variant via tokens.
- Emoji sweep must not leave broken layout where an emoji was sized as text (`.glyph`, `.product-thumb`, `.nav-icon`) — icon components must size via `width/height`, not font-size.
- FOUC: theme must apply before first paint (inline script in `index.html` `<head>`).
- Contrast in both themes for `--ink-2`/`--muted` text on `--surface`.
- 44 px targets on bottom-nav items and icon buttons at 390 px width.

---

### Task 1: Theme plumbing (boot script, theme manager, provider)

**Files:**
- Modify: `apps/web/index.html`
- Create: `apps/web/src/lib/theme.tsx`
- Modify: `apps/web/src/main.tsx`

**Interfaces:** `theme.tsx` exports `ThemeProvider`, `useTheme() -> { theme: "auto"|"light"|"dark", resolved: "light"|"dark", setTheme(t) }`; applies `document.documentElement.dataset.theme = resolved` + `color-scheme` style + updates `meta[name=theme-color]` (`#ffffff` light / `#000000` dark) and `meta[name=apple-mobile-web-app-status-bar-style]`.

- [ ] **Step 1:** Edit `index.html`: remove Playfair from the Google Fonts link (keep Inter 400..800), set `theme-color` to `#000000`, add inline `<script>` in `<head>` that reads `localStorage["nego-theme"]` (default: matchMedia `prefers-color-scheme`) and sets `document.documentElement.dataset.theme` + `style.colorScheme` before CSS loads.
- [ ] **Step 2:** Create `lib/theme.tsx` with `ThemeProvider` (state, matchMedia listener for `auto`, localStorage persistence, meta updates) and `useTheme` hook.
- [ ] **Step 3:** Mount `<ThemeProvider>` in `main.tsx` around `<App />`.
- [ ] **Step 4: Verify:** `npm run build -w @nego/web` passes; `data-theme` set in devtools when loading.
- [ ] **Step 5: Commit** — `feat(web): theme plumbing — data-theme boot script + ThemeProvider`

### Task 2: Icon component + chrome icon sweep in AppShell

**Files:**
- Create: `apps/web/src/components/Icon.tsx`
- Modify: `apps/web/src/components/AppShell.tsx`

**Interfaces:** `Icon({ name, size?, className? })` with `name` from a union of ~28 keys: `home, search, cart, bids, orders, user, receipt, scooter, chart, back, star, pin, plus, minus, x, check, chevronRight, lock, bell, wallet, chat, camera, mic, play, pause, refresh, trash, pencil, eye, eyeOff, logout, sun, moon, shield, headset`. Stroke 1.8, round caps, `fill="none" stroke="currentColor"`, `viewBox="0 0 24 24"`, sized via `width/height`.

- [ ] **Step 1:** Create `Icon.tsx` with the path map (hand-drawn SF-symbol-like paths; verified visually later).
- [ ] **Step 2:** In `AppShell.tsx`, replace emoji in `NavItem` icons, the account icon-btn, and the location pin with `<Icon>`; add a sun/moon theme-toggle icon button in the topbar cycling auto→light→dark (uses `useTheme`); keep cart FAB markup but its emoji gets an Icon.
- [ ] **Step 3: Verify:** `npm run typecheck -w @nego/web` + build pass; icons render (browser check in Task 8).
- [ ] **Step 4: Commit** — `feat(web): SVG icon set + AppShell chrome icons + theme toggle`

### Task 3: styles.css — token layer + chrome restyle

**Files:**
- Modify: `apps/web/src/styles.css` (major)
- Modify: `apps/web/src/components/AmbientBackground.tsx`

- [ ] **Step 1:** Replace the `:root` block with shared tokens + `[data-theme="dark"]` + `[data-theme="light"]` variants: dark = `--bg:#000000; --bg-grouped:#000; --surface:#1c1c1e; --surface-soft:#2c2c2e; --ink:#fff; --ink-2:#aeaeb2; --muted:#8e8e93; --line:rgba(255,255,255,0.12)`; light = `--bg:#f2f2f7; --surface:#ffffff; --ink:#000; --ink-2:#3c3c43; --muted:#6e6e73; --line:rgba(0,0,0,0.08)`; `--brand:#f9105e` both (light uses `#e00d52` for contrast); `--font: -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", system-ui, sans-serif`; remove `--display`, `--brand-glow`, `--shadow-color`, `--shadow-accent` usages (replace with neutral shadows); `--radius:18px`; `--spring: cubic-bezier(0.22,1,0.36,1)`; `color-scheme` per theme.
- [ ] **Step 2:** Base: body background = `var(--bg)` (no radial gradients); remove `.bg-blob`/`.blob` (make `AmbientBackground` render `null`, keep the component to avoid import churn) — or a single ultra-subtle static tint in dark only.
- [ ] **Step 3:** Chrome: `.topbar` = `background: color-mix(in srgb, var(--bg) 72%, transparent); backdrop-filter: blur(20px) saturate(1.4); border-bottom: 1px solid var(--line); box-shadow: none`. `.bottom-nav` = iOS tab bar: `background: color-mix(...80%)`, `border-top: 1px solid var(--line)` (drop outer border/side radius → full-width bar `left:0; right:0; transform:none; border-radius: 0` with safe-area padding; or keep floating pill but neutral) — decide: full-width tab bar with hairline top, items `min-height:44px`, active = `color: var(--brand)` (no gradient bg). `.btn` = capsule (`border-radius:999px`), primary = `--brand` solid white text, no glow; `:active` scale 0.97; `.secondary` = `color-mix(in srgb, var(--ink) 8%, transparent)` fill with `--ink` text; `.icon-btn` 44×44, radius 12, hairline border, no glow. `.brand-mark` = pink rounded square with white semibold "n" (system font). Remove `.topbar` box-shadow.
- [ ] **Step 4:** `.page` transition uses `--spring`; `::selection` = brand soft; `:focus-visible` outline = `--brand`.
- [ ] **Step 5: Verify:** `npm run build -w @nego/web` passes; visual check via browser (Task 8).
- [ ] **Step 6: Commit** — `feat(web): Apple-style token layer (light+dark) + chrome restyle`

### Task 4: styles.css — components restyle (cards, hero, sections, forms, lists, maps, checkout, auth)

**Files:**
- Modify: `apps/web/src/styles.css` (rest of the file, lines ~110–1222)

- [ ] **Step 1:** Cards/panels/lists (`premium-card`, `panel`, `shop-card`, `list-card`, `offer-card`, `product-card`, `rail-card`, `kpi`) → `background: var(--surface); border: 1px solid var(--line)` (hairline; drop gradient borders/`::before` masks); radius 18; shadow = `0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -12px rgba(0,0,0,0.12)` (dark: deeper black shadow); hover = translateY(-2px) only, no glow.
- [ ] **Step 2:** Hero (`.hero`, `.premium-hero`) → solid `--brand` background, white text, remove noise/orb/radial `::after` glows, keep dots/count; `.hero-callout` → `rgba(0,0,0,0.18)` fill.
- [ ] **Step 3:** Sections/chips/badges → eyebrow uses `--brand`; chips = pill, active = brand solid; badges = soft tinted (`color-mix(in srgb, var(--brand) 12%, transparent)` etc.).
- [ ] **Step 4:** Forms (`.field`, `.search`) → grouped inset: `background: var(--surface)`, hairline border, radius 12, focus ring `0 0 0 4px color-mix(in srgb, var(--brand) 18%, transparent)`.
- [ ] **Step 5:** Timeline, qty stepper, summary, code-card, empty states, toast, skeleton, auth card, floating cart, buy-modes, category tiles, trust strip, shop hero → all recolored to tokens, glows/gradients removed; `.cart-fab` → capsule pill with brand bg.
- [ ] **Step 6:** Maps: `.tracking-map-shell` and leaflet overrides — in dark keep the invert filter; in light add `[data-theme="light"] .leaflet-tile-pane { filter: saturate(0.9) brightness(1.02) }` (no invert), popups/controls/overlays use tokens (`--surface`, `--ink`, `--line`).
- [ ] **Step 7: Verify:** build passes; browser visual pass both themes.
- [ ] **Step 8: Commit** — `feat(web): restyle cards/hero/forms/lists/maps/checkout to Apple tokens`

### Task 5: Component CSS files + hardcoded color sweep

**Files:**
- Modify: `apps/web/src/components/chat.css`, `payment.css`, `feedback.css`
- Modify: `apps/web/src/styles.css` (remaining hardcoded hex/rgba), any `style={{...}}` hex in `pages/*.tsx` / `components/*.tsx` (grep `#` hex in tsx)

- [ ] **Step 1:** Convert chat/payment/feedback CSS to tokens (bubbles, sheets, moderation cards) with light+dark correctness.
- [ ] **Step 2:** Grep `#[0-9a-fA-F]{3,8}` in `apps/web/src/**/*.tsx` — replace inline hardcoded colors with token `var(--…)` or add tokens.
- [ ] **Step 3: Verify:** build + typecheck; grep shows no remaining hardcoded hex in tsx (except allowlisted SVG data URIs).
- [ ] **Step 4: Commit** — `feat(web): migrate component CSS + inline colors to theme tokens`

### Task 6: Emoji sweep (pages + components)

**Files:** Modify the ~37 files using emoji (list from grep), except `Empty` glyph props (may stay emoji).

- [ ] **Step 1:** Replace chrome/action emoji with `<Icon name=…>` sized 20–24: nav (done in Task 2), back links (← → `back`), star ratings (`star`), metric icons, qty +/− (`plus`/`minus`), close (`x`), check, chevrons, lock, bell, wallet, chat, camera, mic, play/pause, refresh, trash, pencil, eye, logout, pin.
- [ ] **Step 2:** Where emoji was a decorative product/category glyph (`.product-thumb` fallback, `.category-glyph`), keep emoji but ensure container sizing is fixed (48px grid) so layout doesn't shift when replaced later.
- [ ] **Step 3: Verify:** typecheck + build; grep count of chrome emoji reduced to only `Empty` glyphs; browser pass.
- [ ] **Step 4: Commit** — `feat(web): replace UI chrome emoji with SVG icons`

### Task 7: Account page theme control

**Files:**
- Modify: `apps/web/src/pages/Auth.tsx` (Account component)

- [ ] **Step 1:** Add an iOS-style segmented control (Auto / Light / Dark) in Account using `useTheme`, styled via a new `.segmented` class in styles.css.
- [ ] **Step 2: Verify:** build; toggle works and persists (localStorage), meta theme-color updates.
- [ ] **Step 3: Commit** — `feat(web): appearance segmented control on Account`

### Task 8: Visual verification + deploy + release

**Files:**
- Modify: `docs/WAVES.md`, `docs/HANDOFF.md`

- [ ] **Step 1:** `npm run typecheck` (root) and `npm run build -w @nego/web` with `VITE_API_BASE=https://michigan-jerry-lace-beatles.trycloudflare.com` — both clean.
- [ ] **Step 2:** Browser pass (in-app browser): 390×844 and 1280×800, light + dark, roles customer/merchant/rider/admin: Home, Search, Shop, Cart, Bids, Order detail + tracking map, Merchant, Rider, Admin, Login, Account. Screenshot each theme; fix any contrast/layout breakage found (contrast ≥ 4.5:1, targets ≥ 44 px at 390 px).
- [ ] **Step 3:** `npx wrangler deploy --config wrangler.jsonc`; confirm new asset hash live on `https://nego-web.nego-market.workers.dev`.
- [ ] **Step 4:** APK: `npx cap sync android`, assemble release APK, publish GitHub release `v1.0.0-wave6-apple-ui` (reuse the wave publisher script pattern from `C:\Users\aks\AppData\Local\Temp\opencode\nego-publish-wave5.cjs`), verify digest.
- [ ] **Step 5:** `npm run verify` (API e2e smoke — should be unaffected).
- [ ] **Step 6:** Update `docs/WAVES.md` (wave 6 entry: target → solution → verification) and `docs/HANDOFF.md`; commit all; push `release/wave-6-apple-ui`.
- [ ] **Step 7: Final report** to founder with before/after summary + release links.
