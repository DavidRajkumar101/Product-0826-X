import { AnimatePresence, MotionConfig } from "framer-motion";
import type { ReactNode } from "react";
import { SPRING } from "./SpringTransition";

interface SharedLayoutProps {
  children: ReactNode;
  /** Transition config for layout animations */
  transition?: typeof SPRING;
}

/**
 * SharedLayout - Provides shared layout animation context for shared element transitions.
 * Wrap your app or page with this to enable `layoutId` animations between routes.
 * 
 * Usage:
 * ```tsx
 * // In AppShell or root layout
 * <SharedLayout>
 *   <Routes>...</Routes>
 * </SharedLayout>
 * 
 * // In list item
 * <motion.div layoutId={`shop-hero-${shop.id}`}><img ... /></motion.div>
 * 
 * // In detail page
 * <motion.div layoutId={`shop-hero-${shop.id}`}><img ... /></motion.div>
 * ```
 */
export function SharedLayout({ children, transition = SPRING }: SharedLayoutProps) {
  return (
    <MotionConfig transition={transition}>
      <AnimatePresence mode="wait">
        {children}
      </AnimatePresence>
    </MotionConfig>
  );
}

/**
 * SharedLayoutGroup - For cases where you need multiple AnimatePresence contexts
 * (e.g., nested routes with different transition needs)
 */
interface SharedLayoutGroupProps {
  children: ReactNode;
  transition?: typeof SPRING;
  /** Unique key to force remount */
  key?: string;
}

export function SharedLayoutGroup({ children, transition = SPRING, key }: SharedLayoutGroupProps) {
  return (
    <MotionConfig transition={transition} key={key}>
      <AnimatePresence mode="wait">
        {children}
      </AnimatePresence>
    </MotionConfig>
  );
}