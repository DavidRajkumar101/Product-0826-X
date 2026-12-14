# Wave 7 — World's Best Design for nego (Phased)

**Status:** Design phase — awaiting approval
**Branch:** `release/wave-7-worlds-best` (to be created from `release/wave-6-apple-ui`)
**Depends on:** Wave 6 tokens (dual themes, SVG icons, system typography, spring curve `cubic-bezier(0.22,1,0.36,1)`)

---

## Intent & Why

nego is a **hyperlocal, three-sided marketplace** (customers, merchants, riders) with **customer-driven price discovery**. The product's soul is trust: customers name their price, shops respond, riders deliver with live tracking and rotating codes. "World's best" means every interaction reinforces that trust while feeling effortless and delightful.

Wave 6 gave us the visual foundation (tokens, icons, themes). Wave 7 layers **behavioral excellence** on top — in three shippable phases.

---

## Goals

| Goal | Metric |
|------|--------|
| **Trust clarity** | Zero ambiguous states: every offer, tracking pin, review, handoff is self-explanatory |
| **Perceived speed** | <100ms perceived latency via anticipatory loading + spring transitions |
| **Delight without distraction** | Motion serves meaning; haptics confirm key actions; no gratuitous animation |
| **Intelligence that disappears** | Predictive search, auto-pin, smart reorder — users never configure, it just works |
| **Accessibility by default** | 44px targets, 4.5:1 contrast, screen-reader labels, reduced-motion respect, haptic fallbacks |

---

## Non-Goals

- No new backend APIs (all intelligence is client-side or uses existing endpoints)
- No token changes (Wave 6 tokens are final)
- No route/behavior changes — only presentation + interaction layer
- No new npm dependencies (framer-motion, react-native-haptic-feedback polyfill only; `@capacitor/push-notifications` + `@capacitor/local-notifications` already in Capacitor deps)

---

## Anti-Goals

- **Don't** animate things that don't communicate state (no floating orbs, no parallax for parallax's sake)
- **Don't** add onboarding that users skip — coachmarks must be contextual and dismissible
- **Don't** make "smart" features opaque — every prediction shows its reasoning inline

---

## Constraints

| Constraint | Value |
|------------|-------|
| Viewport | 390×844 minimum (mobile-first) |
| Touch targets | ≥44px (already enforced) |
| Contrast | ≥4.5:1 both themes (already enforced) |
| Motion | Spring `cubic-bezier(0.22,1,0.36,1)`; respect `prefers-reduced-motion` |
| Themes | Light (`#f2f2f7`) / Dark (`#000`) via `data-theme` |
| Icons | SVG set from `components/Icon.tsx` (~32 icons) |
| Stack | React 18 + Vite + framer-motion (existing) + Capacitor Android |

---

## Approaches Considered

| Approach | Why Rejected |
|----------|--------------|
| **Single big bang** | Too much surface area; hard to verify; one regression blocks everything |
| **Motion-only** | Pretty but hollow — trust features need clarity first |
| **Intelligence-only** | Predictive features without motion feel janky; need spring transitions to mask latency |
| **✅ Phased (chosen)** | Each phase ships independently, verifiable, builds on previous; Wave 6 tokens stable throughout |

---

## Phase 1 — Trust Polish (Weeks 1–2)

**Theme:** *Every core differentiator is self-explanatory.*

### 1.1 Offer Cards — Price Discovery Transparency
- **Current:** Static offer list with price, distance, rating, ETA
- **Target:** Springy card entrance (staggered 40ms), live "responding" pulse while offer window open, clear "your target vs. shop price" diff badge, counter-offer animation (slide up from bottom), selection lock with brand pulse + haptic
- **Motion:** `AnimatePresence` for enter/exit, `whileHover` lift, `whileTap` scale(0.97), counter-offer sheet `motion.div` with `initial={{y: 100, opacity: 0}} animate={{y: 0, opacity: 1}} transition={{type: "spring", stiffness: 340, damping: 26}}`

### 1.2 Live Tracking — Predictive ETA + Handoff Confidence
- **Current:** Map with rider pin, static ETA
- **Target:** Pulsing rider pin (brand color, 2s cycle), predictive ETA range ("12–15 min" with confidence bar), "Arriving at shop" → "Picked up" → "Arriving at you" state chips with spring transitions, delivery code reveal with brand glow + haptic on tap
- **Motion:** Pin `animate={{scale: [1, 1.15, 1]}} transition={{duration: 2, repeat: Infinity}}`, ETA bar `motion.div` width spring, state chips `layout` + `transition={{type: "spring"}}`

### 1.3 Verified Reviews — Trust Badges That Mean Something
- **Current:** Star rating + "verified" text
- **Target:** Review card entrance stagger, "Verified purchase" badge with check icon spring-in, photo thumbnail expand on tap (shared element transition), merchant reply slide-down
- **Motion:** `layoutId="review-{id}"` for photo expand, badge `initial={{scale: 0}} animate={{scale: 1}} transition={{delay: 0.2, type: "spring"}}`

### 1.4 Delivery Code Handoff — Zero Ambiguity
- **Current:** Code displayed in card
- **Target:** Large mono-digit code (6× `motion.span` with `layout`), "Tap to reveal" → brand glow + haptic, "Code matches" green check on rider confirm, auto-copy to clipboard with toast
- **Motion:** Digit `whileHover={{scale: 1.05}}`, reveal `animate={{opacity: [0,1], scale: [0.8,1]}}`

---

## Phase 2 — Delight Motion Layer (Weeks 2–3)

**Theme:** *A cohesive motion language that makes the app feel alive.*

### 2.1 Shared Element Transitions
- **Shop card → Shop detail:** Hero image + name + rating `layoutId` shared
- **Product rail → Product detail:** Thumbnail + name `layoutId` shared
- **Order card → Order detail:** Status chip + shop avatar `layoutId` shared
- **Implementation:** `framer-motion` `layoutId` + `AnimatePresence` mode="wait"

### 2.2 FAB → Bottom Sheet Morph
- **Cart FAB** expands to full-width bottom sheet on tap (not new route)
- **Motion:** `motion.div` with `initial={{height: 56, borderRadius: 28}} animate={{height: "auto", borderRadius: 20}} transition={{type: "spring", duration: 0.4}}`, content `initial={{opacity: 0, y: 20}} animate={{opacity: 1, y: 0}} transition={{delay: 0.15}}`

### 2.3 Pull-to-Refresh with Brand Pulse
- **Custom refresh indicator:** Brand logo stretches vertically, releases with spring bounce
- **Implementation:** `onScroll` handler + `motion.div` indicator, `drag` constraints

### 2.4 Staggered List Entrances (Global)
- **All lists** (shops, products, orders, bids, reviews): `initial={{opacity: 0, y: 20}} animate={{opacity: 1, y: 0}} transition={{delay: index * 0.04, type: "spring", stiffness: 340, damping: 26}}`
- **Respects `prefers-reduced-motion`** → instant `opacity: 1`

### 2.5 Skeleton → Content Cross-Fade
- **Every skeleton** cross-fades to content: `AnimatePresence mode="wait"` with `exit={{opacity: 0}}` on skeleton, `initial={{opacity: 0}} animate={{opacity: 1}}` on content
- **Duration:** 200ms ease-out

### 2.6 Haptic Feedback (Capacitor + Web Polyfill)
| Action | Pattern |
|--------|---------|
| Offer selection | `medium` (selection confirmation) |
| Delivery code reveal | `light` (delicate interaction) |
| Order state transition | `success` (completion) |
| Pull-to-refresh release | `light` (release feedback) |
| Error toast | `error` (warning) |
| **Web fallback** | `navigator.vibrate([ms])` polyfill in `lib/haptics.ts` |

---

## Phase 2.5 — Notification System (Week 2–3, parallel with Phase 2)

**Theme:** *Right message, right role, right moment — never noisy, never missed.*

### 2.5.1 Notification Architecture (Existing + New)

**Backend (already implemented in Wave 4):**
- `POST/DELETE/GET /push/tokens` — device token registry (Expo for native, Web Push for PWA)
- `POST /notifications/send` (admin) — server-side dispatch via Expo + Web Push
- Socket.IO `notification` event — real-time in-app delivery
- Events already wired: `order.confirmed`, `pod.uploaded`, `rider.assigned`, `order.status.changed`

**New Client-Side Layer:**

```
components/notifications/
├── NotificationCenter.tsx      # In-app bell + list (all roles)
├── ToastStack.tsx              # Global toast portal (top-right)
├── Banner.tsx                  # Persistent top banner (critical only)
├── useNotifications.ts         # Hook: register, listen, mark read, preferences
├── NotificationPreferences.tsx # Account → Notifications screen
└── templates/                  # Role-specific message templates
    ├── customer.ts
    ├── merchant.ts
    ├── rider.ts
    └── admin.ts
```

### 2.5.2 Role-Specific Notification Matrix

| Event | Customer | Merchant | Rider | Admin | Channel |
|-------|----------|----------|-------|-------|---------|
| **Order placed** | ✅ "Order received" | ✅ "New order" | — | — | Push + In-app |
| **Bid received** | ✅ "Shop responded" | — | — | — | Push + In-app |
| **Offer selected** | ✅ "Shop confirmed" | ✅ "You won" | ✅ "Pickup assigned" | — | Push + In-app + Socket |
| **Rider assigned** | ✅ "Rider on the way" | ✅ "Rider assigned" | ✅ "New pickup" | — | Push + In-app + Socket |
| **Picked up** | ✅ "Picked up" | ✅ "Picked up" | — | — | In-app + Socket |
| **Out for delivery** | ✅ "Arriving soon" | ✅ "Out for delivery" | — | — | Push + In-app |
| **Delivery code ready** | ✅ "Your code: 1234" | ✅ "Code ready" | ✅ "Verify code" | — | Push (critical) + In-app |
| **Delivered** | ✅ "Delivered + rate" | ✅ "Completed" | ✅ "Drop done" | — | Push + In-app |
| **Refund issued** | ✅ "Refund: ₹xxx" | ✅ "Refund processed" | — | ✅ | Push + In-app |
| **Review received** | — | ✅ "New review" | ✅ "New rating" | — | In-app |
| **KYC status change** | — | ✅ "Shop approved/rejected" | ✅ "Rider approved/rejected" | — | Push + In-app |
| **Payout sent** | — | ✅ "₹xxx deposited" | ✅ "₹xxx deposited" | — | Push + In-app |
| **System maintenance** | ✅ | ✅ | ✅ | ✅ | Banner (scheduled) |
| **Promo/offer** | ✅ (opt-in) | — | — | — | In-app only |

**Critical vs Informational:**
- **Critical** (push + banner + in-app + haptic): Delivery code, rider assigned, order confirmed, payout
- **Informational** (in-app only, batched): Review, promo, maintenance, KYC status

### 2.5.3 In-App Notification Center

- **Bell icon** in topbar (all roles) with unread count badge (brand color pulse)
- **List view:** Grouped by date, swipe-to-dismiss, "Mark all read", deep-link to relevant page
- **Empty state:** Illustrated, role-specific ("No order updates yet — place a bid to see activity")
- **Persistence:** 30 days local + server sync on app open

### 2.5.4 Toast Stack (Global)

- **Portal** at root (`AppShell`), max 3 visible, auto-dismiss 4s (critical: 8s)
- **Types:** `success` (green), `info` (brand), `warning` (amber), `error` (red), `critical` (brand pulse + haptic)
- **Motion:** Slide-in from top, spring exit, stack offset

### 2.5.5 Persistent Banner (Topbar Below)

- **Only for:** Scheduled maintenance, critical platform issues, forced app update
- **Dismissible** (stored in localStorage), links to Help/Changelog

### 2.5.6 Notification Preferences (Account → Notifications)

| Preference | Customer | Merchant | Rider | Default |
|------------|----------|----------|-------|---------|
| Push: Order updates | ✅ | ✅ | ✅ | ON |
| Push: Promotions | ✅ | — | — | OFF |
| In-app: All | ✅ | ✅ | ✅ | ON |
| Email fallback | ✅ | ✅ | ✅ | OFF |
| Quiet hours (22:00–08:00) | ✅ | ✅ | ✅ | ON |
| Sound | ✅ | ✅ | ✅ | ON |
| Haptic | ✅ | ✅ | ✅ | ON |

**Implementation:** `localStorage` + sync to `/notifications/preferences` (new endpoint, reuses auth)

### 2.5.7 Permission Flow (First Launch + Settings)

1. **First launch:** Coachmark explains "Enable notifications for delivery codes & rider updates"
2. **Permission request:** Native prompt (Capacitor) or Web Push subscription
3. **Fallback:** In-app only if denied; deep-link to OS settings from Account screen
4. **Re-engagement:** "You're missing delivery codes — enable notifications" banner after 3 missed critical events

---

## Phase 3 — Intelligence UX (Weeks 3–4)

**Theme:** *Predictive features that feel like mind-reading but stay transparent.*

### 3.1 Smart Search
- **Recent searches** (localStorage, max 8) + **Trending in your area** (from `/catalog/products?trending=true&lat&lng`) + **Category chips** (dynamic from `/catalog/categories`)
- **Inline autocomplete** with debounced 150ms, shows product + shop + price
- **Motion:** Dropdown `AnimatePresence` spring, result items staggered

### 3.2 Auto-Detected Delivery Pin
- **On address add:** Reverse-geocode current GPS → suggest pin + landmark
- **On checkout:** Auto-select nearest saved address (by haversine)
- **Map composer:** "Use current location" button with GPS accuracy ring animation

### 3.3 One-Tap Reorder with Slot Suggestion
- **Reorder button** on completed orders: pre-fills cart, suggests delivery slot based on history + shop current availability
- **Smart default:** "Same time as last order" chip + "Earliest available" chip

### 3.4 Merchant Auto-Slots from Demand
- **Insights tab:** "Suggested slots" card — analyzes last 14 days order density, proposes 2-hour windows with expected volume
- **One-tap accept** → creates slots via existing `POST /merchant/shop/slots`

### 3.5 Rider Heatmap Pre-Shift
- **Rider home:** "Where to wait" heatmap (canvas overlay on map) — green/yellow/red zones from last 7 days pickup density
- **Tap zone** → sets "preferred area" for auto-online

### 3.6 Admin Anomaly Flags
- **Ops dashboard:** Auto-detected flags (stuck orders >30min, rider offline >10min on active job, refund rate spike, KYC backlog >24h)
- **Each flag** → deep link to relevant page with context

---

## Technical Architecture

### Motion Primitives (new `components/motion/`)

```
components/motion/
├── SpringTransition.tsx    # Shared spring config + reduced-motion guard
├── StaggeredList.tsx       # Wrapper for staggered children
├── SkeletonFade.tsx        # Cross-fade skeleton → content
├── SharedLayout.tsx        # LayoutId provider + AnimatePresence
├── Pulse.tsx               # Reusable pulsing animation (pin, badge)
├── MorphSheet.tsx          # FAB → bottom sheet morph
├── PullToRefresh.tsx       # Custom refresh indicator
└── Haptics.ts              # Capacitor/web polyfill + patterns
```

### Notification Primitives (new `components/notifications/`)

```
components/notifications/
├── NotificationCenter.tsx      # In-app bell + list (all roles)
├── ToastStack.tsx              # Global toast portal (top-right)
├── Banner.tsx                  # Persistent top banner (critical only)
├── useNotifications.ts         # Hook: register, listen, mark read, preferences
├── NotificationPreferences.tsx # Account → Notifications screen
├── templates/
│   ├── customer.ts             # Customer message templates
│   ├── merchant.ts             # Merchant message templates
│   ├── rider.ts                # Rider message templates
│   └── admin.ts                # Admin message templates
└── PermissionGate.tsx          # First-launch permission coachmark
```

### Icon Additions (to `Icon.tsx`)
- `pulse`, `sparkle`, `mapPin`, `checkCircle`, `clock`, `zap`, `trending`, `heatmap`, `flag`, `magic`, `bell`, `bellSlash`, `banner`, `settings`

### CSS Additions (to `styles.css` — Wave 7 section)
```css
/* Motion utilities */
@media (prefers-reduced-motion: reduce) {
  .motion-safe { animation: none !important; transition: none !important; }
}
.skeleton-shimmer { background: linear-gradient(90deg, var(--surface-rare) 25%, var(--surface) 37%, var(--surface-rare) 63%); background-size: 400% 100%; animation: shimmer 1.4s ease-in-out infinite; }
@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
```

### Coachmarks System (Phase 1.5 — Trust Polish add-on)
- `components/Coachmark.tsx` — singleton, localStorage-gated, per-feature key
- Targets: Offer counter button, Tracking map recenter, Delivery code reveal, Search trending chip
- Motion: Spotlight ring `animate={{scale: [1, 1.3, 1]}}`, tooltip slide-up

---

## Verification Checklist (per phase)

| Phase | Manual | Automated |
|-------|--------|-----------|
| 1 Trust | All 4 roles, light/dark, 390px + desktop; offer flow, tracking, reviews, handoff | `npm run verify` + new motion tests (framer-motion snapshots) |
| 2 Delight | Shared transitions, FAB morph, pull-refresh, haptics on device | Motion snapshot tests + haptic pattern unit tests |
| 2.5 Notifications | Permission flow, bell + list, toast stack, banner, preferences sync, quiet hours | Push token register test, template render test, preference persist test, Socket event handler test |
| 3 Intelligence | Search autocomplete, auto-pin, reorder, heatmap, flags | Search debounce test, haversine auto-pin test, slot suggestion logic test |

---

## Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Motion jank on low-end Android | `prefers-reduced-motion` guard; `will-change` only on animating props; test on 4GB RAM device |
| Shared layout thrash | `layoutId` only on stable keys; `AnimatePresence mode="wait"` prevents double-render |
| Haptic inconsistency (web vs native) | Polyfill maps patterns to `navigator.vibrate` arrays; test both |
| Intelligence false positives | Every prediction shows reasoning ("Based on your last 3 orders…"); user can dismiss |
| Coachmark fatigue | One per feature, localStorage-gated, "Don't show again" + global "Reset coachmarks" in Account |
| Notification spam / opt-out | Critical-only push default; batched informational; quiet hours enforced server-side; one-tap unsubscribe in every push |
| Permission denial on iOS/Android | In-app fallback always works; deep-link to OS settings; re-engagement banner after 3 missed critical events |
| Socket reconnection missed events | Server-side acknowledgment + client replay on reconnect (`lastEventId` sync) |
| Template localization gaps | All templates in TypeScript with typed params; missing key = TypeScript error at build |

---

## Approval

**Review this design.** If approved, I'll create the implementation plan (`docs/superpowers/plans/2026-12-14-wave7-worlds-best.md`) with task breakdown for all three phases.