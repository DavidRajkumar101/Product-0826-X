/**
 * Motion Primitives - Wave 7
 * Re-exports all motion components and utilities.
 */

// Spring transitions
export {
  SPRING,
  SPRING_QUICK,
  SPRING_GENTLE,
  SpringTransition,
  QuickSpringTransition,
  GentleSpringTransition,
} from "./SpringTransition";
export { useReducedMotion } from "./Haptics";

// Staggered lists
export {
  StaggeredList,
  StaggeredStack,
  StaggeredGrid,
} from "./StaggeredList";

// Skeleton cross-fade
export {
  SkeletonFade,
  SkeletonFadeIn,
  SkeletonFadeOut,
} from "./SkeletonFade";

// Shared layout animations
export {
  SharedLayout,
  SharedLayoutGroup,
} from "./SharedLayout";

// Pulse animations
export {
  Pulse,
  PulseDot,
  BrandPulse,
} from "./Pulse";

// Morph sheet (FAB → bottom sheet)
export {
  MorphSheet,
  SimpleSheet,
} from "./MorphSheet";

// Pull-to-refresh
export {
  PullToRefresh,
  PullToRefreshScrollView,
} from "./PullToRefresh";

// Haptics
export {
  initHaptics,
  haptic,
  useHaptics,
  useHapticOnMount,
  useHapticPress,
  useHapticChange,
  Haptics,
  isHapticsSupported,
} from "./Haptics";
export type { HapticPattern } from "./Haptics";