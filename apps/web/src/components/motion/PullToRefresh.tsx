import { useRef, useState, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { ReactNode } from "react";
import { SPRING_QUICK } from "./SpringTransition";
import { useReducedMotion } from "./Haptics";
import { Icon } from "../Icon";
import { haptic } from "./Haptics";

interface PullToRefreshProps {
  /** Async function called when refresh is triggered */
  onRefresh: () => Promise<void>;
  /** Content to render */
  children: ReactNode;
  /** Pull distance threshold to trigger refresh (px) */
  threshold?: number;
  /** Maximum pull distance (px) */
  maxPull?: number;
  /** Refresh indicator color */
  color?: string;
  /** Whether pull-to-refresh is enabled */
  enabled?: boolean;
  /** Callback when pull starts */
  onPullStart?: () => void;
  /** Callback when pull ends (refresh triggered or cancelled) */
  onPullEnd?: (triggered: boolean) => void;
}

/**
 * PullToRefresh - Custom pull-to-refresh with brand pulse animation.
 * Wraps scrollable content and triggers refresh when pulled past threshold.
 * 
 * Usage:
 * ```tsx
 * <PullToRefresh onRefresh={fetchData}>
 *   <div style={{ height: "100%", overflowY: "auto" }}>
 *     {content}
 *   </div>
 * </PullToRefresh>
 * ```
 */
export function PullToRefresh({
  onRefresh,
  children,
  threshold = 80,
  maxPull = 120,
  color = "var(--brand)",
  enabled = true,
  onPullStart,
  onPullEnd,
}: PullToRefreshProps) {
  const prefersReduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPulling, setIsPulling] = useState(false);
  const startYRef = useRef<number | null>(null);
  const refreshTriggeredRef = useRef(false);
  
  const getScrollTop = useCallback(() => {
    const el = containerRef.current;
    if (el && el.scrollTop > 0) return el.scrollTop;
    return window.scrollY || document.documentElement.scrollTop || 0;
  }, []);

  const handleTouchStart = useCallback((event: React.TouchEvent) => {
    if (!enabled || isRefreshing || prefersReduced) return;

    if (getScrollTop() > 0) return; // Only trigger at top
    
    startYRef.current = event.touches[0].clientY;
    setIsPulling(true);
    refreshTriggeredRef.current = false;
    onPullStart?.();
  }, [enabled, isRefreshing, prefersReduced, onPullStart, getScrollTop]);
  
  const handleTouchMove = useCallback((event: React.TouchEvent) => {
    if (!isPulling || startYRef.current === null) return;
    
    const currentY = event.touches[0].clientY;
    const distance = Math.max(0, currentY - startYRef.current);
    const clampedDistance = Math.min(distance, maxPull);
    
    setPullDistance(clampedDistance);
    
    // Trigger haptic at threshold
    if (!refreshTriggeredRef.current && clampedDistance >= threshold) {
      refreshTriggeredRef.current = true;
      haptic("light");
    }
  }, [isPulling, maxPull, threshold]);
  
  const handleTouchEnd = useCallback(async () => {
    if (!isPulling) return;
    
    const triggered = pullDistance >= threshold && !isRefreshing;
    setIsPulling(false);
    startYRef.current = null;
    
    if (triggered) {
      setIsRefreshing(true);
      try {
        await onRefresh();
      } finally {
        setIsRefreshing(false);
      }
    }
    
    setPullDistance(0);
    onPullEnd?.(triggered);
  }, [isPulling, pullDistance, threshold, isRefreshing, onRefresh, onPullEnd]);
  
  // Also handle mouse events for desktop testing
  const handleMouseDown = useCallback((event: React.MouseEvent) => {
    if (!enabled || isRefreshing || prefersReduced) return;

    if (getScrollTop() > 0) return;

    event.preventDefault();
    startYRef.current = event.clientY;
    setIsPulling(true);
    refreshTriggeredRef.current = false;
    onPullStart?.();
  }, [enabled, isRefreshing, prefersReduced, onPullStart, getScrollTop]);
  
  const handleMouseMove = useCallback((event: React.MouseEvent) => {
    if (!isPulling || startYRef.current === null) return;
    
    const distance = Math.max(0, event.clientY - startYRef.current);
    const clampedDistance = Math.min(distance, maxPull);
    
    setPullDistance(clampedDistance);
    
    if (!refreshTriggeredRef.current && clampedDistance >= threshold) {
      refreshTriggeredRef.current = true;
      haptic("light");
    }
  }, [isPulling, maxPull, threshold]);
  
  const handleMouseUp = useCallback(() => {
    if (!isPulling) return;
    
    const triggered = pullDistance >= threshold && !isRefreshing;
    setIsPulling(false);
    startYRef.current = null;
    
    if (triggered) {
      setIsRefreshing(true);
      onRefresh().finally(() => setIsRefreshing(false));
    }
    
    setPullDistance(0);
    onPullEnd?.(triggered);
  }, [isPulling, pullDistance, threshold, onRefresh, onPullEnd]);
  
  const progress = Math.min(pullDistance / threshold, 1);
  const indicatorHeight = Math.min(pullDistance, threshold);
  
  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      style={{ position: "relative", overflow: "hidden" }}
    >
      {/* Pull indicator */}
      <AnimatePresence>
        {(pullDistance > 0 || isRefreshing) && (
          <motion.div
            key="indicator"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: indicatorHeight, opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={SPRING_QUICK}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
              paddingBottom: 12,
              pointerEvents: "none",
              zIndex: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 40,
                height: 40,
                borderRadius: "50%",
                background: color,
                color: "#fff",
                transform: `rotate(${progress * 180}deg)`,
              }}
            >
              {isRefreshing ? (
                <motion.svg
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                  width={20}
                  height={20}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                >
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </motion.svg>
              ) : (
                <Icon name="chevronRight" size={20} />
              )}
            </div>
            
            {/* Progress ring */}
            <motion.div
              style={{
                position: "absolute",
                bottom: 0,
                left: "50%",
                transform: "translateX(-50%)",
                width: 60,
                height: 60,
                borderRadius: "50%",
                border: `2px solid ${color}`,
                opacity: 0.2 * progress,
                transformOrigin: "center",
                scale: progress,
              }}
              animate={{ scale: progress, opacity: 0.2 * progress }}
              transition={SPRING_QUICK}
            />
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* Content */}
      <div
        style={{
          transform: isPulling && !isRefreshing ? `translateY(${pullDistance}px)` : undefined,
          transition: isRefreshing ? "transform 0.3s ease-out" : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * PullToRefreshScrollView - Convenience wrapper with built-in scroll container
 */
interface PullToRefreshScrollViewProps extends Omit<PullToRefreshProps, "children"> {
  children: ReactNode;
  style?: React.CSSProperties;
  className?: string;
}

export function PullToRefreshScrollView({
  onRefresh,
  children,
  threshold = 80,
  maxPull = 120,
  color = "var(--brand)",
  enabled = true,
  onPullStart,
  onPullEnd,
  style,
  className,
}: PullToRefreshScrollViewProps) {
  return (
    <PullToRefresh
      onRefresh={onRefresh}
      threshold={threshold}
      maxPull={maxPull}
      color={color}
      enabled={enabled}
      onPullStart={onPullStart}
      onPullEnd={onPullEnd}
    >
      <div
        style={{
          height: "100%",
          overflowY: "auto",
          WebkitOverflowScrolling: "touch",
          ...style,
        }}
        className={className}
      >
        {children}
      </div>
    </PullToRefresh>
  );
}