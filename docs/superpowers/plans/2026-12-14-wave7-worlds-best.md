# Wave 7 — World's Best Design Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Layer world-class trust clarity, delight motion, notification system, and intelligence UX on top of Wave 6 token foundation — in 4 shippable phases.

**Architecture:** Phased client-side only (no backend changes). New React components in `components/motion/`, `components/notifications/`, enhanced existing pages. All motion respects `prefers-reduced-motion`. Icons added to existing `Icon.tsx`. CSS additions append to `styles.css` Wave 7 section.

**Tech Stack:** React 18, Vite, framer-motion (existing), Capacitor (Android), `@capacitor/push-notifications`, `@capacitor/local-notifications` (existing deps), Socket.IO client (existing).

**Spec:** `docs/superpowers/specs/2026-12-14-wave7-worlds-best-design.md`

---

## Global Constraints

- Viewport: 390×844 minimum (mobile-first)
- Touch targets: ≥44px (enforced by Wave 6)
- Contrast: ≥4.5:1 both themes (enforced by Wave 6)
- Motion: Spring `cubic-bezier(0.22,1,0.36,1)`; respect `prefers-reduced-motion`
- Themes: Light (`#f2f2f7`) / Dark (`#000`) via `data-theme`
- Icons: SVG set from `components/Icon.tsx` (~32 + 14 new)
- Stack: React 18 + Vite + framer-motion + Capacitor Android
- No new npm dependencies
- No backend API changes
- No route/behavior changes

---

## Review Focus

| Input / Failure Mode | Expected Behavior | Pinned to Task |
|----------------------|-------------------|----------------|
| `prefers-reduced-motion: reduce` | All spring/keyframe animations disabled; instant state changes | Task 1.1, 2.1, 2.2 |
| Low-end Android (4GB RAM) | 60fps on all transitions; no jank on list stagger | Task 2.1, 2.3 |
| Push permission denied (iOS/Android) | In-app notifications still work; deep-link to OS settings; re-engagement banner after 3 missed critical | Task 2.5.3 |
| Socket reconnection after background | Missed events replayed via `lastEventId` sync; no duplicate toasts | Task 2.5.4 |
| Notification template missing param | TypeScript compile error (typed templates) | Task 2.5.2 |

---

## Phase 1 — Trust Polish (Tasks 1.1–1.5)

### Task 1.1: Motion Primitives Library

**Files:**
- Create: `apps/web/src/components/motion/SpringTransition.tsx`
- Create: `apps/web/src/components/motion/StaggeredList.tsx`
- Create: `apps/web/src/components/motion/SkeletonFade.tsx`
- Create: `apps/web/src/components/motion/SharedLayout.tsx`
- Create: `apps/web/src/components/motion/Pulse.tsx`
- Create: `apps/web/src/components/motion/MorphSheet.tsx`
- Create: `apps/web/src/components/motion/PullToRefresh.tsx`
- Create: `apps/web/src/components/motion/Haptics.ts`
- Create: `apps/web/src/components/motion/index.ts`
- Modify: `apps/web/src/styles.css` (append Wave 7 motion utilities)
- Test: `apps/web/src/components/motion/__tests__/motion-primitives.test.tsx`

**Interfaces:**
- Consumes: Wave 6 tokens (`--spring`, `--brand`, `--surface`, etc.), `Icon` component
- Produces: Re-exported motion primitives for all later tasks

**SpringTransition:**
```tsx
// SpringTransition.tsx
export const SPRING = { type: "spring", stiffness: 340, damping: 26 } as const;
export const SPRING_QUICK = { type: "spring", stiffness: 420, damping: 28 } as const;
export function useReducedMotion(): boolean;
export function SpringTransition({ children, ...props }: { children: ReactNode; }): JSX.Element;
```

**StaggeredList:**
```tsx
// StaggeredList.tsx
interface StaggeredListProps { children: ReactNode; staggerMs?: number; }
export function StaggeredList({ children, staggerMs = 40 }: StaggeredListProps): JSX.Element;
```

**SkeletonFade:**
```tsx
// SkeletonFade.tsx
interface SkeletonFadeProps { skeleton: ReactNode; content: ReactNode; }
export function SkeletonFade({ skeleton, content }: SkeletonFadeProps): JSX.Element;
```

**SharedLayout:**
```tsx
// SharedLayout.tsx
export function SharedLayout({ children }: { children: ReactNode }): JSX.Element;
```

**Pulse:**
```tsx
// Pulse.tsx
interface PulseProps { size?: number; color?: string; duration?: number; }
export function Pulse({ size = 12, color, duration = 2000 }: PulseProps): JSX.Element;
```

**MorphSheet:**
```tsx
// MorphSheet.tsx
interface MorphSheetProps { isOpen: boolean; onClose: () => void; children: ReactNode; fabRef: React.RefObject<HTMLButtonElement>; }
export function MorphSheet({ isOpen, onClose, children, fabRef }: MorphSheetProps): JSX.Element;
```

**PullToRefresh:**
```tsx
// PullToRefresh.tsx
interface PullToRefreshProps { onRefresh: () => Promise<void>; children: ReactNode; threshold?: number; }
export function PullToRefresh({ onRefresh, children, threshold = 80 }: PullToRefreshProps): JSX.Element;
```

**Haptics:**
```ts
// Haptics.ts
export type HapticPattern = "light" | "medium" | "heavy" | "success" | "warning" | "error" | "selection";
export async function haptic(pattern: HapticPattern): Promise<void>;
export function useHaptics(): { trigger: (pattern: HapticPattern) => void };
```

- [ ] **Step 1: Write failing tests**

```tsx
// motion-primitives.test.tsx
import { render, screen, fireEvent } from "@testing-library/react";
import { SpringTransition, StaggeredList, SkeletonFade, Pulse, Haptics } from "../motion";

test("SpringTransition renders children", () => {
  render(<SpringTransition><div data-testid="child">x</div></SpringTransition>);
  expect(screen.getByTestId("child")).toBeInTheDocument();
});

test("StaggeredList applies stagger delay to children", () => {
  render(<StaggeredList><div>1</div><div>2</div></StaggeredList>);
  // Check style attribute contains transition-delay
});

test("SkeletonFade shows skeleton then content", async () => {
  render(<SkeletonFade skeleton={<div data-testid="skel">loading</div>} content={<div data-testid="content">done</div>} />);
  expect(screen.getByTestId("skel")).toBeInTheDocument();
  // advance timers, check content appears
});

test("Pulse renders with correct SVG structure", () => {
  render(<Pulse size={10} color="#f9105e" />);
  const svg = screen.getByRole("img");
  expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
});

test("haptic triggers navigator.vibrate on web", async () => {
  const vibrate = vi.spyOn(navigator, "vibrate");
  await Haptics.haptic("light");
  expect(vibrate).toHaveBeenCalledWith(expect.arrayContaining([expect.any(Number)]));
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test apps/web/src/components/motion/__tests__/motion-primitives.test.tsx
```

- [ ] **Step 3: Implement all motion primitives**

Create each file with signatures above. Key implementation details:
- `SpringTransition`: wraps `motion.div` with `SPRING` transition, checks `useReducedMotion()` via `matchMedia`
- `StaggeredList`: maps children, wraps each in `motion.div` with `initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={{delay: index*staggerMs, ...SPRING}}`
- `SkeletonFade`: `AnimatePresence mode="wait"` with skeleton `exit={{opacity:0}}` and content `initial={{opacity:0}} animate={{opacity:1}}`
- `SharedLayout`: `MotionConfig` with `transition={SPRING}` + `AnimatePresence mode="wait"`
- `Pulse`: `motion.div` with `animate={{scale: [1,1.15,1]}} transition={{duration, repeat: Infinity}}`
- `MorphSheet`: `AnimatePresence` + `motion.div` measuring FAB position via `fabRef.current.getBoundingClientRect()`, animates `height`, `borderRadius`, `width`
- `PullToRefresh`: `onScroll` handler tracking `scrollY`, shows indicator when pulled > threshold, triggers `onRefresh` on release
- `Haptics`: Capacitor `Haptics.impact({style})` / `notification({type})` with web fallback `navigator.vibrate(patterns[pattern])`

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test apps/web/src/components/motion/__tests__/motion-primitives.test.tsx
```

- [ ] **Step 5: Add Wave 7 motion CSS to styles.css**

Append to `apps/web/src/styles.css`:
```css
/* Wave 7 — Motion utilities */
@media (prefers-reduced-motion: reduce) {
  .motion-safe { animation: none !important; transition: none !important; }
}
.skeleton-shimmer { background: linear-gradient(90deg, var(--surface-rare) 25%, var(--surface) 37%, var(--surface-rare) 63%); background-size: 400% 100%; animation: shimmer 1.4s ease-in-out infinite; }
@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
.pull-refresh-indicator { display: flex; align-items: center; justify-content: center; height: 60px; color: var(--brand); }
.morph-sheet { position: fixed; left: 0; right: 0; bottom: 0; z-index: 100; background: var(--surface); border-radius: 20px 20px 0 0; box-shadow: var(--shadow-lg); }
```

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/motion apps/web/src/styles.css
git commit -m "feat(motion): motion primitives library (SpringTransition, StaggeredList, SkeletonFade, SharedLayout, Pulse, MorphSheet, PullToRefresh, Haptics)"
```

---

### Task 1.2: Offer Cards — Price Discovery Transparency

**Files:**
- Modify: `apps/web/src/pages/Bids.tsx` (offer list + counter-offer sheet)
- Modify: `apps/web/src/components/OrderMap.tsx` (tracking pulse pin)
- Modify: `apps/web/src/components/Icon.tsx` (add `pulse`, `sparkle`, `checkCircle`)
- Test: `apps/web/src/pages/__tests__/Bids.motion.test.tsx`

**Interfaces:**
- Consumes: `SpringTransition`, `StaggeredList`, `Pulse`, `Haptics`, `MorphSheet`, `Icon`
- Produces: Enhanced offer cards with spring entrance, responding pulse, counter-offer morph sheet, selection haptic

- [ ] **Step 1: Write failing tests**

```tsx
// Bids.motion.test.tsx
test("Offer cards enter with staggered spring animation", () => {
  render(<BidsPage offers={mockOffers} />);
  const cards = screen.getAllByTestId("offer-card");
  expect(cards).toHaveLength(mockOffers.length);
  // Check each has motion props with increasing delay
});

test("Counter-offer button opens MorphSheet with spring", async () => {
  render(<BidsPage offers={mockOffers} />);
  fireEvent.click(screen.getByText("Counter"));
  await waitFor(() => expect(screen.getByTestId("counter-sheet")).toBeInTheDocument());
  // Check morph animation props
});

test("Offer selection triggers medium haptic", async () => {
  const haptic = vi.spyOn(Haptics, "haptic");
  render(<BidsPage offers={mockOffers} />);
  fireEvent.click(screen.getByTestId("select-offer-0"));
  await waitFor(() => expect(haptic).toHaveBeenCalledWith("medium"));
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement offer card enhancements**

In `Bids.tsx`:
- Wrap offer list in `<StaggeredList staggerMs={40}>`
- Each offer card: `<motion.article layout initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} transition={SPRING} whileHover={{y:-2}} whileTap={{scale:0.97}}>`
- "Responding" state: `<Pulse size={8} color="var(--brand)" />` badge
- Counter-offer button → opens `<MorphSheet>` with counter form
- Select button: `onClick={() => { haptic("medium"); selectOffer(id); }}`
- Selection confirmation: brand pulse ring `animate={{boxShadow: ["0 0 0 0 var(--brand)", "0 0 0 12px transparent"]}}`

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Add new icons to Icon.tsx**

Add `pulse`, `sparkle`, `checkCircle` to `PATHS` and `FILLED` set.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/pages/Bids.tsx apps/web/src/components/Icon.tsx apps/web/src/components/OrderMap.tsx
git commit -m "feat(bids): offer cards with spring entrance, responding pulse, counter-offer morph, selection haptic"
```

---

### Task 1.3: Live Tracking — Predictive ETA + Handoff Confidence

**Files:**
- Modify: `apps/web/src/components/OrderMap.tsx` (pulsing pin, ETA range, state chips)
- Modify: `apps/web/src/pages/Orders.tsx` (delivery code reveal)
- Modify: `apps/web/src/components/Icon.tsx` (add `mapPin`, `zap`)
- Test: `apps/web/src/components/__tests__/OrderMap.motion.test.tsx`

**Interfaces:**
- Consumes: `Pulse`, `SpringTransition`, `Haptics`, `Icon`
- Produces: Enhanced tracking with pulsing pin, predictive ETA bar, state transitions, delivery code reveal

- [ ] **Step 1: Write failing tests**

```tsx
test("Rider pin pulses continuously with brand color", () => {
  render(<OrderMap rider={mockRider} />);
  const pin = screen.getByTestId("rider-pin");
  expect(pin).toHaveAttribute("data-pulsing", "true");
});

test("ETA shows range with confidence bar", () => {
  render(<OrderMap etaMinutes={12} etaRange={{min:10,max:15}} />);
  expect(screen.getByText("10–15 min")).toBeInTheDocument();
  expect(screen.getByTestId("eta-confidence-bar")).toBeInTheDocument();
});

test("Delivery code reveal triggers light haptic + brand glow", async () => {
  const haptic = vi.spyOn(Haptics, "haptic");
  render(<OrderDetail order={mockDeliveredOrder} />);
  fireEvent.click(screen.getByTestId("reveal-code"));
  await waitFor(() => expect(haptic).toHaveBeenCalledWith("light"));
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement tracking enhancements**

In `OrderMap.tsx`:
- Rider pin: `<Pulse size={10} color="var(--brand)" duration={2000} />` inside marker
- ETA: `motion.div` width spring from 0 to percentage based on `etaRange`
- State chips: `motion.span` with `layout` + `whileHover={{scale:1.05}}` + `animate={{background: stateColor}}`
- Delivery code: 6 `motion.span` digits with `layoutId="code-{i}"`, reveal animation `initial={{opacity:0,scale:0.8}} animate={{opacity:1,scale:1}} transition={{delay:i*30}}`, `onClick={() => { haptic("light"); copyToClipboard(code); toast("Code copied"); }}`

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/OrderMap.tsx apps/web/src/pages/Orders.tsx apps/web/src/components/Icon.tsx
git commit -m "feat(tracking): pulsing rider pin, predictive ETA range, delivery code reveal with haptic"
```

---

### Task 1.4: Verified Reviews — Trust Badges That Mean Something

**Files:**
- Modify: `apps/web/src/components/OrderFeedback.tsx` (review cards, verified badge, photo expand)
- Modify: `apps/web/src/components/Icon.tsx` (add `checkCircle` - already added)
- Test: `apps/web/src/components/__tests__/OrderFeedback.motion.test.tsx`

**Interfaces:**
- Consumes: `SpringTransition`, `StaggeredList`, `SharedLayout`, `Icon`, `Haptics`
- Produces: Review cards with stagger entrance, verified badge spring-in, shared-element photo expand

- [ ] **Step 1: Write failing tests**

```tsx
test("Review cards enter with stagger", () => {
  render(<OrderFeedback reviews={mockReviews} />);
  const cards = screen.getAllByTestId("review-card");
  // Check stagger delays
});

test("Verified badge springs in after card", () => {
  render(<OrderFeedback reviews={[{...mockReview, verified: true}]} />);
  const badge = screen.getByTestId("verified-badge");
  // Check animation props
});

test("Review photo expands with shared layout transition", async () => {
  render(<OrderFeedback reviews={mockReviewsWithPhotos} />);
  fireEvent.click(screen.getByTestId("review-photo-0"));
  await waitFor(() => expect(screen.getByTestId("photo-expanded")).toBeInTheDocument());
  // Check layoutId shared
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement review enhancements**

In `OrderFeedback.tsx`:
- Wrap reviews in `<StaggeredList>`
- Review card: `<motion.article layout initial={{opacity:0,y:20}} animate={{opacity:1,y:0}}>`
- Verified badge: `<motion.span layoutId="verified-{id}" initial={{scale:0}} animate={{scale:1}} transition={{delay:0.2, ...SPRING}}>`
- Photo: `<motion.img layoutId="review-photo-{id}" whileHover={{scale:1.05}} onClick={() => openPhoto(id)}>`
- Expanded modal: `AnimatePresence` + `motion.div` with same `layoutId`

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/OrderFeedback.tsx apps/web/src/components/Icon.tsx
git commit -m "feat(feedback): review cards with stagger, verified badge spring-in, shared-element photo expand"
```

---

### Task 1.5: Coachmarks System (Trust Polish Add-on)

**Files:**
- Create: `apps/web/src/components/Coachmark.tsx`
- Create: `apps/web/src/components/CoachmarkProvider.tsx`
- Modify: `apps/web/src/components/AppShell.tsx` (wrap with provider)
- Modify: `apps/web/src/pages/Bids.tsx` (coachmark targets)
- Modify: `apps/web/src/components/OrderMap.tsx` (coachmark targets)
- Modify: `apps/web/src/pages/Orders.tsx` (coachmark targets)
- Modify: `apps/web/src/pages/Search.tsx` (coachmark targets)
- Modify: `apps/web/src/pages/Auth.tsx` (Account → Reset coachmarks button)
- Test: `apps/web/src/components/__tests__/Coachmark.test.tsx`

**Interfaces:**
- Consumes: `SpringTransition`, `Pulse`, `Icon`, `localStorage`
- Produces: `useCoachmark(featureKey)`, `<CoachmarkTarget featureKey={...}>`, global provider

- [ ] **Step 1: Write failing tests**

```tsx
test("Coachmark shows once per featureKey", () => {
  render(<CoachmarkProvider><TestComponent /></CoachmarkProvider>);
  // First render shows coachmark
  // Re-render same component: coachmark hidden
  // localStorage cleared: coachmark shows again
});

test("Coachmark spotlight highlights target element", () => {
  render(<CoachmarkProvider><div><button data-coachmark="counter">Counter</button></div></CoachmarkProvider>);
  const spotlight = screen.getByTestId("coachmark-spotlight");
  expect(spotlight).toHaveStyle({ /* position matches target */ });
});

test("Dismiss sets localStorage and calls onDismiss", () => {
  const onDismiss = vi.fn();
  render(<CoachmarkProvider><TestComponent onDismiss={onDismiss} /></CoachmarkProvider>);
  fireEvent.click(screen.getByText("Got it"));
  expect(onDismiss).toHaveBeenCalled();
  expect(localStorage.getItem("coachmark-counter")).toBe("dismissed");
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement Coachmark system**

`CoachmarkProvider`: Context + `useCoachmark` hook returning `{ show: boolean; dismiss: () => void; reset: () => void }`
`CoachmarkTarget`: Wrapper that measures target ref, renders spotlight overlay (Pulse ring + tooltip)
Targets: `counter-offer`, `map-recenter`, `delivery-code`, `trending-search`

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Add "Reset coachmarks" to Account page**

In `Auth.tsx` Account section: button calling `resetAllCoachmarks()`

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/Coachmark.tsx apps/web/src/components/CoachmarkProvider.tsx apps/web/src/components/AppShell.tsx apps/web/src/pages/Bids.tsx apps/web/src/components/OrderMap.tsx apps/web/src/pages/Orders.tsx apps/web/src/pages/Search.tsx apps/web/src/pages/Auth.tsx
git commit -m "feat(coachmarks): contextual coachmark system for trust features (counter, map, code, search)"
```

---

## Phase 2 — Delight Motion Layer (Tasks 2.1–2.6)

### Task 2.1: Shared Element Transitions

**Files:**
- Modify: `apps/web/src/pages/Home.tsx` (shop card → shop detail)
- Modify: `apps/web/src/pages/Shop.tsx` (shared layout ID)
- Modify: `apps/web/src/pages/Orders.tsx` (order card → order detail)
- Modify: `apps/web/src/pages/Bids.tsx` (offer card → counter sheet)
- Modify: `apps/web/src/components/SharedLayout.tsx` (already created)
- Test: `apps/web/src/pages/__tests__/shared-transitions.test.tsx`

**Interfaces:**
- Consumes: `SharedLayout`, `SpringTransition`, `layoutId` from framer-motion
- Produces: Seamless shared-element transitions between list and detail

- [ ] **Step 1: Write failing tests**

```tsx
test("Shop card hero image shares layoutId with Shop detail", () => {
  render(<SharedLayout><HomePage /><ShopPage /></SharedLayout>);
  fireEvent.click(screen.getByTestId("shop-card-0"));
  await waitFor(() => expect(screen.getByTestId("shop-detail-hero")).toBeInTheDocument());
  // Check layoutId matches
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement shared transitions**

Add `layoutId` to:
- Home: shop card image `layoutId="shop-hero-{id}"`, name `layoutId="shop-name-{id}"`, rating `layoutId="shop-rating-{id}"`
- Shop: hero `layoutId="shop-hero-{id}"`, name `layoutId="shop-name-{id}"`, rating `layoutId="shop-rating-{id}"`
- Orders: order card status chip `layoutId="order-status-{id}"`, shop avatar `layoutId="order-avatar-{id}"`
- Order detail: same layoutIds
- Wrap page transitions in `<SharedLayout>` (already in AppShell)

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/pages/Home.tsx apps/web/src/pages/Shop.tsx apps/web/src/pages/Orders.tsx apps/web/src/pages/Bids.tsx
git commit -m "feat(motion): shared element transitions (shop, product, order, offer)"
```

---

### Task 2.2: FAB → Bottom Sheet Morph

**Files:**
- Modify: `apps/web/src/components/AppShell.tsx` (cart FAB + MorphSheet)
- Test: `apps/web/src/components/__tests__/AppShell.morph.test.tsx`

**Interfaces:**
- Consumes: `MorphSheet`, `Haptics`, `Icon`, `useCart`
- Produces: Cart FAB morphs to bottom sheet on tap

- [ ] **Step 1: Write failing tests**

```tsx
test("Cart FAB tap opens MorphSheet with spring animation", async () => {
  render(<AppShell />);
  fireEvent.click(screen.getByTestId("cart-fab"));
  await waitFor(() => expect(screen.getByTestId("cart-sheet")).toBeInTheDocument());
  // Check morph animation props
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement FAB morph**

In `AppShell.tsx`:
- `const fabRef = useRef<HTMLButtonElement>(null);`
- `<button ref={fabRef} data-testid="cart-fab" onClick={() => setCartSheetOpen(true)}>...`
- `<MorphSheet isOpen={cartSheetOpen} onClose={() => setCartSheetOpen(false)} fabRef={fabRef}><CartSheetContent /></MorphSheet>`
- `CartSheetContent`: full cart UI (reuses existing Cart page components)

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/AppShell.tsx
git commit -m "feat(cart): FAB morphs to bottom sheet with spring animation"
```

---

### Task 2.3: Pull-to-Refresh with Brand Pulse

**Files:**
- Modify: `apps/web/src/pages/Home.tsx` (wrap in PullToRefresh)
- Modify: `apps/web/src/pages/Shop.tsx` (wrap in PullToRefresh)
- Modify: `apps/web/src/pages/Orders.tsx` (wrap in PullToRefresh)
- Modify: `apps/web/src/pages/Bids.tsx` (wrap in PullToRefresh)
- Modify: `apps/web/src/pages/Search.tsx` (wrap in PullToRefresh)
- Test: `apps/web/src/components/motion/__tests__/PullToRefresh.test.tsx`

**Interfaces:**
- Consumes: `PullToRefresh`, `Haptics`, `SpringTransition`
- Produces: Pull-to-refresh on all list pages

- [ ] **Step 1: Write failing tests**

```tsx
test("PullToRefresh triggers onRefresh when pulled past threshold", async () => {
  const onRefresh = vi.fn().mockResolvedValue(undefined);
  render(<PullToRefresh onRefresh={onRefresh}><div style={{height: 1000}}>Content</div></PullToRefresh>);
  // Simulate drag down 100px, release
  await waitFor(() => expect(onRefresh).toHaveBeenCalled());
});

test("Release triggers light haptic", async () => {
  const haptic = vi.spyOn(Haptics, "haptic");
  // ... same as above
  await waitFor(() => expect(haptic).toHaveBeenCalledWith("light"));
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement pull-to-refresh**

Wrap each page's scrollable content in `<PullToRefresh onRefresh={refreshData}>` where `refreshData` calls the page's data fetching functions.

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/pages/Home.tsx apps/web/src/pages/Shop.tsx apps/web/src/pages/Orders.tsx apps/web/src/pages/Bids.tsx apps/web/src/pages/Search.tsx
git commit -m "feat(pull-to-refresh): brand pulse pull-to-refresh on all list pages"
```

---

### Task 2.4: Staggered List Entrances (Global)

**Files:**
- Modify: `apps/web/src/components/ProductRail.tsx` (use StaggeredList)
- Modify: `apps/web/src/components/FavoritesStrip.tsx` (use StaggeredList)
- Modify: `apps/web/src/pages/Home.tsx` (shops list, riders list)
- Modify: `apps/web/src/pages/Search.tsx` (results)
- Modify: `apps/web/src/pages/Orders.tsx` (orders list)
- Modify: `apps/web/src/pages/Bids.tsx` (offers list - already in 1.2)
- Modify: `apps/web/src/components/OrderFeedback.tsx` (reviews - already in 1.4)
- Modify: `apps/web/src/pages/Merchant.tsx` (requests, orders)
- Modify: `apps/web/src/pages/Rider.tsx` (runs)
- Test: `apps/web/src/components/__tests__/staggered-lists.test.tsx`

**Interfaces:**
- Consumes: `StaggeredList`, `SpringTransition`
- Produces: All lists enter with 40ms stagger spring

- [ ] **Step 1: Write failing tests**

```tsx
test("ProductRail items have increasing transition-delay", () => {
  render(<ProductRail products={mockProducts} />);
  const items = screen.getAllByTestId("product-card");
  // Check style transition-delay increases by 40ms
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement staggered lists**

Replace manual `.map()` with `<StaggeredList staggerMs={40}>` wrapper around list items.

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/ProductRail.tsx apps/web/src/components/FavoritesStrip.tsx apps/web/src/pages/Home.tsx apps/web/src/pages/Search.tsx apps/web/src/pages/Orders.tsx apps/web/src/pages/Merchant.tsx apps/web/src/pages/Rider.tsx
git commit -m "feat(lists): global staggered spring entrances (40ms stagger)"
```

---

### Task 2.5: Skeleton → Content Cross-Fade (Global)

**Files:**
- Modify: `apps/web/src/components/Skeleton.tsx` (already exists, enhance)
- Modify: `apps/web/src/components/ProductRail.tsx` (use SkeletonFade)
- Modify: `apps/web/src/components/FavoritesStrip.tsx` (use SkeletonFade)
- Modify: `apps/web/src/pages/Home.tsx` (shops, riders)
- Modify: `apps/web/src/pages/Shop.tsx` (listings)
- Modify: `apps/web/src/pages/Search.tsx` (results)
- Modify: `apps/web/src/pages/Orders.tsx` (orders)
- Modify: `apps/web/src/pages/Bids.tsx` (offers)
- Modify: `apps/web/src/pages/Merchant.tsx` (requests, orders)
- Modify: `apps/web/src/pages/Rider.tsx` (runs)
- Test: `apps/web/src/components/motion/__tests__/SkeletonFade.test.tsx`

**Interfaces:**
- Consumes: `SkeletonFade`, `Skeleton`
- Produces: All skeleton loading states cross-fade to content

- [ ] **Step 1: Write failing tests**

```tsx
test("SkeletonFade cross-fades skeleton to content", async () => {
  render(<SkeletonFade skeleton={<Skeleton height={100} />} content={<div data-testid="content">Loaded</div>} />);
  expect(screen.getByTestId("skeleton")).toBeInTheDocument();
  // Advance timer
  await waitFor(() => expect(screen.getByTestId("content")).toBeInTheDocument());
  // Check skeleton exited with opacity animation
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement cross-fade**

Wrap each async list section:
```tsx
<SkeletonFade skeleton={<Skeleton height={200} />} content={<ProductList products={products} />} />
```

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/Skeleton.tsx apps/web/src/components/ProductRail.tsx apps/web/src/components/FavoritesStrip.tsx apps/web/src/pages/Home.tsx apps/web/src/pages/Shop.tsx apps/web/src/pages/Search.tsx apps/web/src/pages/Orders.tsx apps/web/src/pages/Bids.tsx apps/web/src/pages/Merchant.tsx apps/web/src/pages/Rider.tsx
git commit -m "feat(skeleton): global skeleton→content cross-fade (200ms ease-out)"
```

---

### Task 2.6: Haptic Feedback Integration

**Files:**
- Modify: `apps/web/src/components/motion/Haptics.ts` (already created, verify)
- Modify: `apps/web/src/pages/Bids.tsx` (selection, counter, reveal)
- Modify: `apps/web/src/components/OrderMap.tsx` (code reveal, state change)
- Modify: `apps/web/src/components/OrderFeedback.tsx` (review actions)
- Modify: `apps/web/src/components/AppShell.tsx` (pull-to-refresh)
- Modify: `apps/web/src/components/Toast.tsx` (error/success toasts)
- Test: `apps/web/src/components/motion/__tests__/Haptics.integration.test.tsx`

**Interfaces:**
- Consumes: `Haptics` hook, Capacitor plugins
- Produces: Haptic triggers on all key actions

- [ ] **Step 1: Write failing tests**

```tsx
test("Offer selection triggers medium haptic", () => {
  const haptic = vi.spyOn(Haptics, "haptic");
  render(<BidsPage offers={mockOffers} />);
  fireEvent.click(screen.getByTestId("select-0"));
  expect(haptic).toHaveBeenCalledWith("medium");
});

test("Delivery code reveal triggers light haptic", () => {
  const haptic = vi.spyOn(Haptics, "haptic");
  render(<OrderDetail order={mockDelivered} />);
  fireEvent.click(screen.getByTestId("reveal-code"));
  expect(haptic).toHaveBeenCalledWith("light");
});

test("Error toast triggers error haptic", () => {
  const haptic = vi.spyOn(Haptics, "haptic");
  render(<Toast message="Something went wrong" />);
  expect(haptic).toHaveBeenCalledWith("error");
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Add haptic triggers**

Use `useHaptics()` hook in components, call `trigger("pattern")` on key actions.

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/motion/Haptics.ts apps/web/src/pages/Bids.tsx apps/web/src/components/OrderMap.tsx apps/web/src/components/OrderFeedback.tsx apps/web/src/components/AppShell.tsx apps/web/src/components/Toast.tsx
git commit -m "feat(haptics): haptic feedback on all key actions (selection, reveal, error, refresh)"
```

---

## Phase 2.5 — Notification System (Tasks 2.5.1–2.5.7)

### Task 2.5.1: Notification Primitives & Types

**Files:**
- Create: `apps/web/src/components/notifications/types.ts`
- Create: `apps/web/src/components/notifications/templates/customer.ts`
- Create: `apps/web/src/components/notifications/templates/merchant.ts`
- Create: `apps/web/src/components/notifications/templates/rider.ts`
- Create: `apps/web/src/components/notifications/templates/admin.ts`
- Create: `apps/web/src/components/notifications/index.ts`
- Test: `apps/web/src/components/notifications/__tests__/templates.test.ts`

**Interfaces:**
- Consumes: Wave 6 tokens, `Icon`, `rupees` formatter
- Produces: Typed notification templates per role, `Notification` interface

```ts
// types.ts
export type NotificationChannel = "push" | "socket" | "inapp" | "banner";
export type NotificationPriority = "critical" | "informational";
export type NotificationCategory = "order" | "bid" | "tracking" | "payment" | "review" | "kyc" | "payout" | "system" | "promo";

export interface NotificationTemplate {
  title: (params: Record<string, unknown>) => string;
  body: (params: Record<string, unknown>) => string;
  icon: IconName;
  priority: NotificationPriority;
  channels: NotificationChannel[];
  deepLink: (params: Record<string, unknown>) => string;
  haptic?: HapticPattern;
}

export interface Notification {
  id: string;
  userId: string;
  role: "CUSTOMER" | "MERCHANT" | "RIDER" | "ADMIN";
  category: NotificationCategory;
  templateKey: string;
  params: Record<string, unknown>;
  read: boolean;
  createdAt: string;
  channels: NotificationChannel[];
}
```

- [ ] **Step 1: Write failing tests**

```ts
test("Customer templates have correct priority and channels", () => {
  expect(customerTemplates.order_placed.priority).toBe("informational");
  expect(customerTemplates.order_placed.channels).toContain("push");
  expect(customerTemplates.order_placed.channels).toContain("inapp");
  expect(customerTemplates.delivery_code_ready.priority).toBe("critical");
  expect(customerTemplates.delivery_code_ready.channels).toContain("banner");
});

test("Template renders with params", () => {
  const rendered = customerTemplates.order_placed.body({ shopName: "Balaji Stores", total: 12500 });
  expect(rendered).toContain("Balaji Stores");
  expect(rendered).toContain("₹125");
});

test("All template keys typed — missing key = TS error", () => {
  // TypeScript compile check
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement typed templates**

Create 4 template files with ~14 events each, matching the role matrix in spec. Each template: `title`, `body`, `icon`, `priority`, `channels`, `deepLink`, `haptic`.

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/notifications/
git commit -m "feat(notifications): typed templates per role (customer, merchant, rider, admin)"
```

---

### Task 2.5.2: Push Token Registration & Socket Listener

**Files:**
- Create: `apps/web/src/lib/push.ts`
- Create: `apps/web/src/components/notifications/useNotifications.ts`
- Modify: `apps/web/src/components/AppShell.tsx` (initialize on auth)
- Modify: `apps/web/src/lib/auth.tsx` (expose push register)
- Test: `apps/web/src/lib/__tests__/push.test.ts`

**Interfaces:**
- Consumes: `@capacitor/push-notifications`, `api()`, `Socket.IO`, `localStorage`
- Produces: `useNotifications()` hook returning `{ register, unregister, onNotification, markRead, getPreferences, setPreferences }`

- [ ] **Step 1: Write failing tests**

```ts
test("registerPushToken calls API with token", async () => {
  const api = vi.fn().mockResolvedValue({});
  const { register } = useNotifications({ api });
  await register("test-token");
  expect(api).toHaveBeenCalledWith("/push/tokens", { method: "POST", body: { token: "test-token", platform: "web" } });
});

test("Socket notification event triggers in-app toast", () => {
  const { onNotification } = useNotifications();
  const toast = vi.fn();
  // Simulate socket event
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: "inapp" }));
});

test("Quiet hours respected for non-critical", () => {
  // Mock time 23:00, non-critical notification
  // Should not trigger push, only in-app
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement push registration & socket listener**

`push.ts`: Capacitor `PushNotifications.requestPermissions()`, `PushNotifications.register()`, `PushNotifications.addListener("registration", ...)`, `PushNotifications.addListener("pushNotificationReceived", ...)`

`useNotifications.ts`: 
- `register()`: gets token, calls `POST /push/tokens`, stores in localStorage
- Socket listener: `socket.on("notification", (n) => { showToast(n); addToCenter(n); })`
- Quiet hours: check `new Date().getHours()` before push for non-critical

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Initialize in AppShell**

In `AppShell.tsx`: `useEffect(() => { if (token) useNotifications().register(); }, [token])`

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/lib/push.ts apps/web/src/components/notifications/useNotifications.ts apps/web/src/components/AppShell.tsx apps/web/src/lib/auth.tsx
git commit -m "feat(notifications): push token registration, socket listener, quiet hours"
```

---

### Task 2.5.3: In-App Notification Center

**Files:**
- Create: `apps/web/src/components/notifications/NotificationCenter.tsx`
- Create: `apps/web/src/components/notifications/NotificationItem.tsx`
- Modify: `apps/web/src/components/AppShell.tsx` (bell icon + unread count)
- Modify: `apps/web/src/components/Icon.tsx` (add `bell`, `bellSlash`)
- Test: `apps/web/src/components/notifications/__tests__/NotificationCenter.test.tsx`

**Interfaces:**
- Consumes: `useNotifications`, `Icon`, `SpringTransition`, `StaggeredList`, `rupees`, `formatDate`
- Produces: Bell button (topbar), dropdown/list with grouped notifications, deep-links

- [ ] **Step 1: Write failing tests**

```tsx
test("Bell shows unread count badge", () => {
  render(<AppShell />);
  const badge = screen.getByTestId("notification-badge");
  expect(badge).toHaveTextContent("3");
});

test("NotificationCenter groups by date", () => {
  render(<NotificationCenter notifications={mockNotifications} />);
  expect(screen.getByText("Today")).toBeInTheDocument();
  expect(screen.getByText("Yesterday")).toBeInTheDocument();
});

test("Swipe dismiss removes from list and calls markRead", async () => {
  render(<NotificationCenter notifications={mockNotifications} />);
  fireEvent.swipeLeft(screen.getByTestId("notification-0"));
  await waitFor(() => expect(screen.queryByTestId("notification-0")).not.toBeInTheDocument());
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement NotificationCenter**

`NotificationCenter.tsx`: 
- Bell button: `<Icon name={unread > 0 ? "bell" : "bellSlash"} />` with `<Pulse />` badge
- Dropdown: `AnimatePresence` + `motion.div` with `StaggeredList`
- Items: `NotificationItem` with icon, title, body, time, deep-link button
- Empty state: role-specific illustration + message
- "Mark all read" button

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/notifications/NotificationCenter.tsx apps/web/src/components/notifications/NotificationItem.tsx apps/web/src/components/AppShell.tsx apps/web/src/components/Icon.tsx
git commit -m "feat(notifications): in-app notification center with bell, grouped list, deep-links"
```

---

### Task 2.5.4: Toast Stack & Persistent Banner

**Files:**
- Create: `apps/web/src/components/notifications/ToastStack.tsx`
- Create: `apps/web/src/components/notifications/Toast.tsx`
- Create: `apps/web/src/components/notifications/Banner.tsx`
- Modify: `apps/web/src/components/AppShell.tsx` (portals)
- Modify: `apps/web/src/components/Icon.tsx` (add `banner`, `settings`)
- Test: `apps/web/src/components/notifications/__tests__/ToastStack.test.tsx`

**Interfaces:**
- Consumes: `SpringTransition`, `Icon`, `Haptics`, `useNotifications`
- Produces: Global toast portal (max 3, auto-dismiss), persistent top banner

- [ ] **Step 1: Write failing tests**

```tsx
test("ToastStack shows max 3 toasts, oldest exits", () => {
  render(<ToastStack><ToastStackProvider /></ToastStack>);
  // Push 4 toasts
  expect(screen.getAllByRole("alert")).toHaveLength(3);
});

test("Critical toast shows longer, triggers haptic, has banner variant", () => {
  render(<ToastStack />);
  toastStack.show({ type: "critical", title: "Code ready", body: "1234" });
  expect(screen.getByText("Code ready")).toBeInTheDocument();
  // Check haptic called
  // Check banner appears at top
});

test("Banner is dismissible and persists dismissal", () => {
  render(<Banner message="Maintenance tomorrow" onDismiss={() => {}} />);
  fireEvent.click(screen.getByText("Dismiss"));
  expect(screen.queryByText("Maintenance tomorrow")).not.toBeInTheDocument();
  // Reload: banner stays dismissed
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement ToastStack & Banner**

`ToastStack.tsx`: Portal at root, `AnimatePresence` with slide-down/spring, stack offset `y: index * 80`, auto-dismiss timer (4s info, 8s critical)

`Banner.tsx`: Fixed top, below topbar, `motion.div` slide-down, dismiss stores in localStorage with date key

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/notifications/ToastStack.tsx apps/web/src/components/notifications/Toast.tsx apps/web/src/components/notifications/Banner.tsx apps/web/src/components/AppShell.tsx apps/web/src/components/Icon.tsx
git commit -m "feat(notifications): global toast stack + persistent banner"
```

---

### Task 2.5.5: Notification Preferences Screen

**Files:**
- Create: `apps/web/src/components/notifications/NotificationPreferences.tsx`
- Modify: `apps/web/src/pages/Auth.tsx` (Account → Notifications section)
- Modify: `apps/web/src/lib/api.ts` (add `notifications/preferences` endpoints)
- Test: `apps/web/src/components/notifications/__tests__/NotificationPreferences.test.tsx`

**Interfaces:**
- Consumes: `useNotifications`, `SpringTransition`, `Icon`, `api()`
- Produces: Account screen with 7 toggles per role, sync to server + localStorage

- [ ] **Step 1: Write failing tests**

```tsx
test("Preferences screen shows correct toggles per role", () => {
  render(<NotificationPreferences role="CUSTOMER" />);
  expect(screen.getByLabelText("Push: Order updates")).toBeChecked();
  expect(screen.getByLabelText("Push: Promotions")).not.toBeChecked();
  expect(screen.getByLabelText("Quiet hours")).toBeChecked();
});

test("Toggle syncs to localStorage and API", async () => {
  const api = vi.fn().mockResolvedValue({});
  render(<NotificationPreferences role="CUSTOMER" api={api} />);
  fireEvent.click(screen.getByLabelText("Push: Promotions"));
  await waitFor(() => expect(api).toHaveBeenCalledWith("/notifications/preferences", { method: "PATCH", body: expect.objectContaining({ promoPush: true }) }));
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement preferences screen**

Sectioned toggles: Push (order updates, promos), In-app (all), Email fallback, Quiet hours, Sound, Haptic
`useEffect` loads from localStorage + server, `onChange` debounced PATCH to `/notifications/preferences`

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Add to Account page**

In `Auth.tsx` Account section: `<NotificationPreferences role={user.role} />`

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/notifications/NotificationPreferences.tsx apps/web/src/pages/Auth.tsx apps/web/src/lib/api.ts
git commit -m "feat(notifications): preferences screen with 7 toggles per role, server sync"
```

---

### Task 2.5.6: Permission Flow & Re-engagement

**Files:**
- Create: `apps/web/src/components/notifications/PermissionGate.tsx`
- Modify: `apps/web/src/components/AppShell.tsx` (render on first launch)
- Modify: `apps/web/src/components/notifications/useNotifications.ts` (add `requestPermission`)
- Test: `apps/web/src/components/notifications/__tests__/PermissionGate.test.tsx`

**Interfaces:**
- Consumes: `useNotifications`, `Coachmark`, `SpringTransition`, `Icon`, `Capacitor PushNotifications`
- Produces: First-launch permission coachmark, OS settings deep-link, re-engagement banner

- [ ] **Step 1: Write failing tests**

```tsx
test("PermissionGate shows on first launch", () => {
  localStorage.clear();
  render(<PermissionGate />);
  expect(screen.getByText("Enable notifications")).toBeInTheDocument();
});

test("Allow calls Capacitor register", async () => {
  const register = vi.spyOn(PushNotifications, "register");
  render(<PermissionGate />);
  fireEvent.click(screen.getByText("Enable"));
  await waitFor(() => expect(register).toHaveBeenCalled());
});

test("Deny shows in-app fallback + OS settings link", () => {
  render(<PermissionGate />);
  fireEvent.click(screen.getByText("Not now"));
  expect(screen.getByText("You'll get updates in-app")).toBeInTheDocument();
  expect(screen.getByText("Open settings")).toHaveAttribute("href", expect.stringContaining("settings"));
});

test("Re-engagement banner after 3 missed critical", () => {
  // Mock 3 missed critical notifications
  render(<AppShell />);
  expect(screen.getByText("Missing delivery codes")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement PermissionGate**

`PermissionGate.tsx`: Checks `localStorage.getItem("notification-permission-asked")`, shows coachmark with "Enable" / "Not now"
`useNotifications.requestPermission()`: Calls Capacitor `requestPermissions()` + `register()`, handles deny gracefully
Re-engagement: Counter in localStorage incremented on missed critical push, banner at 3

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/notifications/PermissionGate.tsx apps/web/src/components/AppShell.tsx apps/web/src/components/notifications/useNotifications.ts
git commit -m "feat(notifications): permission flow coachmark, OS settings deep-link, re-engagement banner"
```

---

### Task 2.5.7: Server-Side Acknowledgment & Replay (Spec Alignment)

**Files:**
- Modify: `apps/web/src/components/notifications/useNotifications.ts` (add `lastEventId` sync)
- Modify: `services/api/src/modules/notifications/` (if backend changes needed — spec says no new APIs, so client-only)
- Test: `apps/web/src/components/notifications/__tests__/replay.test.ts`

**Interfaces:**
- Consumes: Socket.IO, `localStorage`
- Produces: Client-side event replay on reconnect

- [ ] **Step 1: Write failing tests**

```ts
test("On reconnect, client sends lastEventId, server replays missed", async () => {
  const socket = mockSocket();
  const { replay } = useNotifications();
  localStorage.setItem("lastEventId", "evt-123");
  await replay();
  expect(socket.emit).toHaveBeenCalledWith("sync", { lastEventId: "evt-123" });
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement replay logic**

On socket `connect`: if `lastEventId` in localStorage, emit `sync` with `lastEventId`
On `notification` event: update `lastEventId` in localStorage
Dedupe by `id` before showing toast/center

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/notifications/useNotifications.ts
git commit -m "feat(notifications): client-side event replay on reconnect with lastEventId sync"
```

---

## Phase 3 — Intelligence UX (Tasks 3.1–3.6)

### Task 3.1: Smart Search with Autocomplete

**Files:**
- Create: `apps/web/src/components/SearchAutocomplete.tsx`
- Modify: `apps/web/src/pages/Search.tsx` (integrate autocomplete)
- Modify: `apps/web/src/lib/api.ts` (add trending endpoint call)
- Test: `apps/web/src/components/__tests__/SearchAutocomplete.test.tsx`

**Interfaces:**
- Consumes: `SpringTransition`, `StaggeredList`, `Icon`, `api()`, `localStorage`
- Produces: Debounced autocomplete with recents + trending + categories

- [ ] **Step 1: Write failing tests**

```tsx
test("Autocomplete shows recents from localStorage", () => {
  localStorage.setItem("search-recents", JSON.stringify(["milk", "bread"]));
  render(<SearchAutocomplete query="m" />);
  expect(screen.getByText("milk")).toBeInTheDocument();
});

test("Debounced trending fetch after 150ms", async () => {
  const api = vi.fn().mockResolvedValue({ data: [{ name: "milk", shop: "Balaji" }] });
  render(<SearchAutocomplete query="mi" api={api} />);
  await waitFor(() => expect(api).toHaveBeenCalledWith("/catalog/products?trending=true&q=mi"));
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement smart search**

`SearchAutocomplete.tsx`: 
- `useDebounce(query, 150)`
- Recents from localStorage (max 8)
- Trending: `GET /catalog/products?trending=true&lat&lng&q={debouncedQuery}`
- Categories: `GET /catalog/categories` as chips
- Dropdown: `AnimatePresence` + `StaggeredList`

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/SearchAutocomplete.tsx apps/web/src/pages/Search.tsx apps/web/src/lib/api.ts
git commit -m "feat(search): smart autocomplete with recents, trending, categories"
```

---

### Task 3.2: Auto-Detected Delivery Pin

**Files:**
- Create: `apps/web/src/components/AutoPinComposer.tsx`
- Modify: `apps/web/src/components/AddressEditor.tsx` (add "Use current location" with GPS ring)
- Modify: `apps/web/src/pages/Cart.tsx` (auto-select nearest address on checkout)
- Test: `apps/web/src/components/__tests__/AutoPinComposer.test.tsx`

**Interfaces:**
- Consumes: `useLocation`, `Icon`, `Pulse`, `SpringTransition`, `Haptics`
- Produces: GPS accuracy ring animation, reverse-geocode suggestion, auto-select nearest address

- [ ] **Step 1: Write failing tests**

```tsx
test("AutoPinComposer shows GPS accuracy ring pulse", () => {
  render(<AutoPinComposer accuracy={15} />);
  expect(screen.getByTestId("gps-ring")).toHaveAttribute("data-pulsing", "true");
});

test("Auto-select nearest address on checkout", () => {
  const addresses = [{ id: "1", lat: 13.04, lng: 80.23 }, { id: "2", lat: 13.05, lng: 80.24 }];
  render(<CheckoutPage addresses={addresses} userLocation={{ lat: 13.041, lng: 80.235 }} />);
  expect(screen.getByTestId("selected-address")).toHaveAttribute("data-id", "1");
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement auto-pin**

`AutoPinComposer`: 
- GPS button with `<Pulse size={20} color="var(--brand)" />` ring showing accuracy
- On success: reverse-geocode via `nominatim.openstreetmap.org` or Google Maps API
- Suggested address pre-fills form

`Cart.tsx`: On mount, if `addresses.length > 0` and `userLocation`, compute haversine, pre-select nearest

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/AutoPinComposer.tsx apps/web/src/components/AddressEditor.tsx apps/web/src/pages/Cart.tsx
git commit -m "feat(delivery): auto-detected pin with GPS accuracy ring, auto-select nearest address"
```

---

### Task 3.3: One-Tap Reorder with Slot Suggestion

**Files:**
- Modify: `apps/web/src/pages/Orders.tsx` (reorder button enhancement)
- Modify: `apps/web/src/lib/api.ts` (add slot suggestion call)
- Test: `apps/web/src/pages/__tests__/Orders.reorder.test.tsx`

**Interfaces:**
- Consumes: `api()`, `SpringTransition`, `Icon`, `Haptics`
- Produces: Reorder pre-fills cart, suggests "Same time" + "Earliest" chips

- [ ] **Step 1: Write failing tests**

```tsx
test("Reorder suggests same-time and earliest slots", async () => {
  const api = vi.fn().mockResolvedValue({ data: { slots: [{ id: "1", label: "7-9 PM", available: true }] } });
  render(<OrderDetail order={mockCompletedOrder} api={api} />);
  fireEvent.click(screen.getByText("Reorder"));
  await waitFor(() => expect(screen.getByText("Same time as last order")).toBeInTheDocument());
  expect(screen.getByText("Earliest available")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement reorder with slot suggestion**

On reorder click: 
- Pre-fill cart from order lines
- Fetch shop's current slots + user's last delivery time
- Show chips: "Same time as last order (7-9 PM)" + "Earliest available (5-7 PM)"
- On chip select: set slot, navigate to cart

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/pages/Orders.tsx apps/web/src/lib/api.ts
git commit -m "feat(reorder): one-tap reorder with smart slot suggestions"
```

---

### Task 3.4: Merchant Auto-Slots from Demand

**Files:**
- Create: `apps/web/src/components/MerchantSlotSuggestions.tsx`
- Modify: `apps/web/src/pages/Merchant.tsx` (Insights tab)
- Test: `apps/web/src/components/__tests__/MerchantSlotSuggestions.test.tsx`

**Interfaces:**
- Consumes: `api()`, `SpringTransition`, `Icon`, `Haptics`, `formatDate`
- Produces: "Suggested slots" card with one-tap accept

- [ ] **Step 1: Write failing tests**

```tsx
test("Slot suggestions show 2-hour windows with expected volume", () => {
  render(<MerchantSlotSuggestions analytics={mockAnalytics} />);
  expect(screen.getByText("Suggested slots")).toBeInTheDocument();
  expect(screen.getByText("7-9 PM · ~12 orders")).toBeInTheDocument();
});

test("One-tap accept creates slots via API", async () => {
  const api = vi.fn().mockResolvedValue({});
  render(<MerchantSlotSuggestions analytics={mockAnalytics} api={api} />);
  fireEvent.click(screen.getByText("Add 7-9 PM"));
  await waitFor(() => expect(api).toHaveBeenCalledWith("/merchant/shop/slots", { method: "POST", body: expect.arrayContaining([expect.objectContaining({ label: "7-9 PM" })] }) }));
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement slot suggestions**

Analyze last 14 days orders by hour → find peak 2-hour windows → suggest top 3 with expected volume
"Add" button → `POST /merchant/shop/slots` with suggested slots

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/MerchantSlotSuggestions.tsx apps/web/src/pages/Merchant.tsx
git commit -m "feat(merchant): auto-slot suggestions from demand analytics"
```

---

### Task 3.5: Rider Heatmap Pre-Shift

**Files:**
- Create: `apps/web/src/components/RiderHeatmap.tsx`
- Modify: `apps/web/src/pages/Rider.tsx` (home page)
- Test: `apps/web/src/components/__tests__/RiderHeatmap.test.tsx`

**Interfaces:**
- Consumes: `Leaflet` (existing), `SpringTransition`, `Icon`, `api()`
- Produces: Canvas heatmap overlay on map, tap to set preferred area

- [ ] **Step 1: Write failing tests**

```tsx
test("Heatmap renders green/yellow/red zones from pickup density", () => {
  render(<RiderHeatmap pickups={mockPickups} />);
  const canvas = screen.getByTestId("heatmap-canvas");
  expect(canvas).toBeInTheDocument();
  // Check canvas has been drawn to
});

test("Tap zone sets preferred area", async () => {
  const api = vi.fn().mockResolvedValue({});
  render(<RiderHeatmap pickups={mockPickups} api={api} />);
  fireEvent.click(screen.getByTestId("heatmap-canvas"), { clientX: 100, clientY: 100 });
  await waitFor(() => expect(api).toHaveBeenCalledWith("/rider/preferred-area", { method: "POST", body: expect.objectContaining({ lat: expect.any(Number), lng: expect.any(Number) }) }));
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement heatmap**

Canvas overlay on Leaflet map:
- Aggregate pickups into 200m grid cells
- Color by count: green (<5), yellow (5-15), red (>15)
- Click handler → reverse geocode → `POST /rider/preferred-area`
- Preferred area used for auto-online positioning

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/RiderHeatmap.tsx apps/web/src/pages/Rider.tsx
git commit -m "feat(rider): pre-shift heatmap with tap-to-set preferred area"
```

---

### Task 3.6: Admin Anomaly Flags

**Files:**
- Create: `apps/web/src/components/AdminAnomalyFlags.tsx`
- Modify: `apps/web/src/pages/Admin.tsx` (Ops dashboard)
- Test: `apps/web/src/components/__tests__/AdminAnomalyFlags.test.tsx`

**Interfaces:**
- Consumes: `api()`, `SpringTransition`, `Icon`, `Haptics`, `formatRelativeTime`
- Produces: Auto-detected flags with deep-links

- [ ] **Step 1: Write failing tests**

```tsx
test("Flags show stuck orders, offline riders, refund spikes, KYC backlog", () => {
  render(<AdminAnomalyFlags anomalies={mockAnomalies} />);
  expect(screen.getByText("3 orders stuck >30min")).toBeInTheDocument();
  expect(screen.getByText("2 riders offline on active job")).toBeInTheDocument();
  expect(screen.getByText("Refund rate spike: 12% → 28%")).toBeInTheDocument();
  expect(screen.getByText("KYC backlog: 14 >24h")).toBeInTheDocument();
});

test("Flag click deep-links to relevant page", () => {
  render(<AdminAnomalyFlags anomalies={mockAnomalies} />);
  fireEvent.click(screen.getByText("3 orders stuck >30min"));
  // Check navigation to /admin?tab=orders&filter=stuck
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement anomaly flags**

Compute on client from existing admin analytics endpoints:
- Stuck orders: `/admin/orders?status=OUT_FOR_DELIVERY` + `updatedAt > 30min ago`
- Offline riders: `/admin/riders?online=false` + has active job
- Refund spike: compare last 7 days vs previous 7 days
- KYC backlog: `/admin/kyc/queue?status=PENDING&olderThan=24h`

Each flag: `motion.div` with `whileHover={{scale:1.02}}`, icon, deep-link button

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/AdminAnomalyFlags.tsx apps/web/src/pages/Admin.tsx
git commit -m "feat(admin): anomaly flags (stuck orders, offline riders, refund spike, KYC backlog)"
```

---

## Final Verification

### Task 4.1: Full Wave 7 Verification

**Files:**
- All modified files
- Test: `npm run verify`, `npm test -w @nego/domain`, `npm run test:api`

**Verification Steps:**

- [ ] **Step 1: Run full test suite**

```bash
npm test -w @nego/domain
npm run test:api
npm test apps/web/src/components/motion/__tests__
npm test apps/web/src/components/notifications/__tests__
npm test apps/web/src/pages/__tests__
```

- [ ] **Step 2: Run VERIFY**

```bash
npm run verify
```
Expected: **VERIFY OK** (all existing + new checks)

- [ ] **Step 3: Typecheck**

```bash
npm run typecheck
```

- [ ] **Step 4: Build web**

```bash
VITE_API_BASE=https://michigan-jerry-lace-beatles.trycloudflare.com npm run build -w @nego/web
```

- [ ] **Step 5: Visual pass (390×844 + desktop, light+dark, all 4 roles)**

Pages to verify:
- Home (shops, riders, categories)
- Search (autocomplete, results)
- Shop (listings, floating cart)
- Cart (FAB morph, checkout)
- Bids (offer cards, counter sheet, selection)
- Orders (tracking, delivery code, reorder)
- Account (theme, notifications, coachmarks reset)
- Merchant (requests, orders, insights, slots)
- Rider (runs, heatmap)
- Admin (ops, flags)

- [ ] **Step 6: Deploy to Workers**

```bash
npx wrangler deploy --config wrangler.jsonc
```

- [ ] **Step 7: Build APK**

```bash
cd apps/web && npx cap sync android && cd android && ./gradlew assembleRelease
```

- [ ] **Step 8: GitHub Release**

```bash
git push origin release/wave-7-worlds-best
node C:\Users\aks\AppData\Local\Temp\opencode\nego-publish-wave7.cjs <commit-sha>
```

- [ ] **Step 9: Update docs**

```bash
git add docs/WAVES.md docs/HANDOFF.md
git commit -m "docs: wave 7 shipped — WAVES.md + HANDOFF.md updated"
git push origin release/wave-7-worlds-best
```

- [ ] **Step 10: Final commit**

```bash
git commit -m "chore: wave 7 complete — world's best design shipped"
```

---

## Execution Order

```
Phase 1 (Trust Polish)
├── 1.1 Motion Primitives
├── 1.2 Offer Cards
├── 1.3 Live Tracking
├── 1.4 Verified Reviews
└── 1.5 Coachmarks

Phase 2 (Delight Motion)
├── 2.1 Shared Transitions
├── 2.2 FAB Morph
├── 2.3 Pull-to-Refresh
├── 2.4 Staggered Lists
├── 2.5 Skeleton Cross-Fade
└── 2.6 Haptics

Phase 2.5 (Notifications)
├── 2.5.1 Templates & Types
├── 2.5.2 Push + Socket
├── 2.5.3 Notification Center
├── 2.5.4 Toast + Banner
├── 2.5.5 Preferences
├── 2.5.6 Permission Flow
└── 2.5.7 Replay

Phase 3 (Intelligence)
├── 3.1 Smart Search
├── 3.2 Auto Pin
├── 3.3 Smart Reorder
├── 3.4 Merchant Slots
├── 3.5 Rider Heatmap
└── 3.6 Admin Flags

Final Verification
└── 4.1 Full Suite
```

---

**Plan complete.** Ready for execution via subagent-driven or native approach.