import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import { SPRING_GENTLE } from "./SpringTransition";

interface SkeletonFadeProps {
  /** Skeleton placeholder shown while loading */
  skeleton: ReactNode;
  /** Actual content to show when loaded */
  content: ReactNode;
  /** Whether content is ready (controls cross-fade) */
  isLoaded: boolean;
  /** Cross-fade duration in ms */
  duration?: number;
  /** Container props */
  containerProps?: React.HTMLAttributes<HTMLDivElement>;
}

/**
 * SkeletonFade - Cross-fades skeleton placeholder to content with smooth transition.
 * Uses AnimatePresence mode="wait" for seamless cross-fade.
 * 
 * Usage:
 * ```tsx
 * <SkeletonFade
 *   skeleton={<Skeleton height={200} />}
 *   content={<ProductList products={products} />}
 *   isLoaded={!!products}
 * />
 * ```
 */
export function SkeletonFade({
  skeleton,
  content,
  isLoaded,
  duration = 200,
  containerProps,
}: SkeletonFadeProps) {
  return (
    <div {...containerProps}>
      <AnimatePresence mode="wait">
        {!isLoaded && (
          <motion.div
            key="skeleton"
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: duration / 1000, ease: "easeOut" } }}
            style={{ position: "relative" }}
          >
            {skeleton}
          </motion.div>
        )}
        {isLoaded && (
          <motion.div
            key="content"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: duration / 1000, ease: "easeOut" } }}
            transition={{ duration: duration / 1000, ease: "easeOut" }}
            style={{ position: "relative" }}
          >
            {content}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * SkeletonFadeIn - Simpler version that just fades in content when loaded
 * (skeleton handled separately)
 */
interface SkeletonFadeInProps {
  children: ReactNode;
  isLoaded: boolean;
  duration?: number;
}

export function SkeletonFadeIn({ children, isLoaded, duration = 200 }: SkeletonFadeInProps) {
  if (!isLoaded) return null;
  
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: duration / 1000, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

/**
 * SkeletonFadeOut - Fades out content when unloading
 */
interface SkeletonFadeOutProps {
  children: ReactNode;
  isUnloading: boolean;
  onComplete?: () => void;
  duration?: number;
}

export function SkeletonFadeOut({ children, isUnloading, onComplete, duration = 200 }: SkeletonFadeOutProps) {
  return (
    <AnimatePresence onExitComplete={onComplete}>
      {!isUnloading && (
        <motion.div
          key="content"
          initial={false}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: duration / 1000, ease: "easeOut" } }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}