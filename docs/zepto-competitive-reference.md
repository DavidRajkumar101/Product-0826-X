# Zepto — Competitive UI Reference (reverse-engineered)

**Date:** 2026-12-10
**Target:** `com.zeptoconsumerapp` v26.12.1 (Zepto "Groceries in minutes")
**Source artifact:** `C:\Users\aks\Downloads\Zepto_+Groceries+in+minutes_26.12.1_APKPure.xapk`
**Purpose:** Competitive reference for the **nego** customer-storefront redesign. Observations only — no Zepto code, images, or assets were copied.

---

## 1. Method & scope

- Opened the `.xapk` (a ZIP bundle) with REA (`open_binary` → `inspect_artifact`).
- XAPK `sha256 = 6ed5f291034e0f17e0eaf5ae985aab8a19dba12171a80faf23a74f9cb41075fc`.
- Extracted the base APK and located `assets/index.android.bundle` (15,932,464 bytes).
- The bundle is **Hermes bytecode** (magic `C1 03 19 1F`), not plain JS — so analysis is
  **string-level only** (string table constants), not decompiled source. No code was
  executed.

## 2. Package structure

The XAPK is a split-APK bundle:

| Entry | Size |
|---|---|
| `com.zeptoconsumerapp.apk` (base) | 38.0 MB |
| `config.arm64_v8a.apk` (native libs) | 20.5 MB |
| `config.xxhdpi.apk` (density assets) | 89 KB |
| `icon.png` | 6.8 KB |
| `manifest.json` | 2 KB |

## 3. UI findings

### 3.1 Color palette

Zepto's app is **dark-themed**. Most frequent hex constants in the bytecode:

| Hex | Count | Role (inferred) |
|---|---|---|
| `#101418` | 318 | Primary dark background (near-black teal/gunmetal) |
| `#f9105e` | 5 | Brand magenta/pink accent (logo, primary CTA) |
| `#8b96a7` `#a9b0c2` `#586274` | — | Secondary / muted text on dark |
| `#2e3642` | — | Dark surface / card |
| `#eaedf1` `#f0f4f9` `#f5f5f5` | — | Light surfaces / dividers |
| `#42b347` | 2 | Green — price / savings |
| `#ed2724` `#e57373` `#ba0805` | — | Red — discount / offer / error |
| `#f9d310` `#ffe852` `#ffef61` | — | Yellow — highlight / deal accent |
| `#1681f3` `#2196f3` | 2 | Blue — link / info |
| `#e2d9e9` | 2 | Light purple tint |
| `#ffffff##` (various alpha) | — | White overlays at 8/10/20/40/60% alpha |

**Takeaway:** Zepto = dark base + one loud magenta accent + yellow/green for
money/deals. High-contrast, single-brand-accent discipline.

### 3.2 Animation / interaction stack

| Library / primitive | Occurrences | What it means |
|---|---|---|
| `reanimated` (`react-native-reanimated`) | 1264 | Primary animation engine |
| `withTiming` | 232 | Timing animations (entrances, progress) |
| `withSpring` | 112 | Spring animations (buttons, steppers, bars) |
| `lottie` | 313 | Lottie vector animations (loading, celebratory) |
| `shimmer` | 123 | Shimmer skeleton loaders |
| `Skeleton` | 121 | Skeleton placeholder components |
| `react-native-gesture-handler` | 1 | Swipe / gesture interactions |
| `react-navigation` | 4 | Navigation stack |

**Takeaway:** the "quick-commerce feel" comes from Reanimated **spring/timing**
micro-interactions + Lottie + shimmer skeletons. The web equivalent is
**Framer Motion** (`spring`/`tween`) + CSS shimmer.

### 3.3 Screen / information architecture (IA)

Relative string frequency gives the app's shape:

- **Storefront:** `Home` (150), `Search` (411), `Category` (130) / `Categories` (66), `Product` (1053) / `ProductDetail` (52)
- **Purchase:** `Cart` (612), `Checkout` (62), `Payment` (335)
- **Account/money:** `Account` (20) / `Profile` (70), `Wallet` (113), `Orders` (31) / `OrderHistory` (14), `Subscription` (30) / `Membership` (6) / `ZeptoPass` (2)
- **Growth/marketing:** `Referral` (113), `Offers` (67), `Coupons` (46), `Notifications` (17)
- **UI primitives:** `Carousel` (394), `Banner` (152), `Brand` (57), `Shop` (73), `Quantity` (56), `AddToCart` (17), `Price` (250), `MRP` (8), `Discount` (55)

**Takeaway:** heavy use of **carousels/banners**, a **category tree** (`Categories →
Category`), product cards with **MRP strikethrough + discount** pricing, and a
prominent **cart/checkout** path with a wallet + membership layer.

## 4. The website (`zepto.com`)

`https://www.zepto.com/` returns an **AWS WAF bot-challenge page** (no app content
is served to non-browser clients). The marketing site is JS-rendered behind WAF;
the app itself is the authoritative UI source (section 3). No site assets were
captured.

## 5. Implications for nego

**Decision (2026-12-10):** the nego storefront will **match Zepto's look** — dark
theme, magenta accent, and the same layout patterns — while keeping nego's own
name/logo and original code (no Zepto assets are copied).

**Adopt (Zepto's palette + structure):**
- **Theme**: dark base `#101418`, cards `#2e3642`, text `#eaedf1` / muted
  `#8b96a7`, magenta accent `#f9105e`, green `#42b347` (price/savings), yellow
  `#f9d310` (deals), red `#ed2724` (discounts).
- **Layout**: location + search header, category tile rail, banner carousel,
  horizontal product carousels, product cards with MRP strikethrough +
  discount %, a 5-tab bottom nav (Home / Categories / Cart / Search / Account).
- **Interactions**: morphing add-to-cart → −/+ stepper (spring), shimmer
  skeletons, springy micro-interactions, bottom cart bar with count pulse.
- **Images**: real product photos (see `seed.ts`).

**Kept as nego's own:**
- Brand name/logo "nego" (magenta-recolored mark, not Zepto's logo/trademark).
- The product differentiator: customer-driven price discovery / bidding.

**Boundary:** the look-and-feel is reproduced with original code and the shared
color palette (hex values are not copyrightable); no Zepto logo, name, copy, or
proprietary images are used.

## 6. Limitations

- Hermes bytecode was analyzed at **string-constant level only**; no decompilation,
  no runtime observation. Colors/IA/libraries are inferred from string frequency.
- Counts are relative indicators, not exact usage counts.
- No Zepto code or assets were copied; this is a reference document only.
