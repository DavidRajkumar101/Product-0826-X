import { motion, HTMLMotionProps } from "framer-motion";
import type { ReactNode } from "react";
import { useReducedMotion } from "./Haptics";

/**
 * Spring transition configurations matching Wave 6/7 design tokens.
 * Respects `prefers-reduced-motion` for accessibility.
 */
export const SPRING = { type: "spring", stiffness: 340, damping: 26 } as const;
export const SPRING_QUICK = { type: "spring", stiffness: 420, damping: 28 } as const;
export const SPRING_GENTLE = { type: "spring", stiffness: 280, damping: 30 } as const;

/**
 * Hook to detect user's reduced motion preference.
 * Returns true if user prefers reduced motion.
 */
export function useReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  return mediaQuery.matches;
}

/**
 * SpringTransition - A wrapper that applies spring transitions to children
 * while respecting reduced motion preferences.
 * 
 * Usage:
 * ```tsx
 * <SpringTransition>
 *   <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} />
 * </SpringTransition>
 * ```
 */
export function SpringTransition({
  children,
  reducedMotionProps,
  ...props
}: HTMLMotionProps<"div"> & {
  children: ReactNode;
  /** Additional props to apply when reduced motion is enabled */
  reducedMotionProps?: HTMLMotionProps<"div">;
}) {
  const prefersReduced = useReducedMotion();
  
  if (prefersReduced && reducedMotionProps) {
    return <motion.div {...reducedMotionProps}>{children}</motion.div>;
  }
  
  return (
    <motion.div
      {...props}
      transition={SPRING}
      initial={props.initial ?? { opacity: 0, y: 20 }}
      animate={props.animate ?? { opacity: 1, y: 0 }}
      exit={props.exit ?? { opacity: 0, y: -20 }}
    >
      {children}
    </motion.div>
  );
}

/**
 * QuickSpringTransition - Uses SPRING_QUICK for faster, snappier animations
 */
export function QuickSpringTransition({
  children,
  reducedMotionProps,
  ...props
}: HTMLMotionProps<"div"> & {
  children: ReactNode;
  reducedMotionProps?: HTMLMotionProps<"div">;
}) {
  const prefersReduced = useReducedMotion();
  
  if (prefersReduced && reducedMotionProps) {
    return <motion.div {...reducedMotionProps}>{children}</motion.div>;
  }
  
  return (
    <motion.div
      {...props}
      transition={SPRING_QUICK}
      initial={props.initial ?? { opacity: 0, scale: 0.95 }}
      animate={props.animate ?? { opacity: 1, scale: 1 }}
      exit={props.exit ?? { opacity: 0, scale: 0.95 }}
    >
      {children}
    </motion.div>
  );
}

/**
 * GentleSpringTransition - Uses SPRING_GENTLE for subtle, calm animations
 */
export function GentleSpringTransition({
  children,
  reducedMotionProps,
  ...props
}: HTMLMotionProps<"div"> & {
  children: ReactNode;
  reducedMotionProps?: HTMLMotionProps<"div">;
}) {
  const prefersReduced = useReducedMotion();
  
  if (prefersReduced && reducedMotionProps) {
    return <motion.div {...reducedMotionProps}>{children}</motion.div>;
  }
  
  return (
    <motion.div
      {...props}
      transition={SPRING_GENTLE}
      initial={props.initial ?? { opacity: 0 }}
      animate={props.animate ?? { opacity: 1 }}
      exit={props.exit ?? { opacity: 0 }}
    >
      {children}
    </motion.div>
  );
}