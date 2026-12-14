import { motion, HTMLMotionProps } from "framer-motion";
import type { ReactNode, ReactElement } from "react";
import { SPRING, useReducedMotion } from "./SpringTransition";

interface StaggeredListProps {
  children: ReactNode;
  /** Delay between each item in milliseconds */
  staggerMs?: number;
  /** Spring configuration to use */
  spring?: typeof SPRING;
  /** Container tag */
  as?: keyof HTMLMotionProps;
  /** Additional props passed to container */
  containerProps?: HTMLMotionProps<"div">;
}

/**
 * StaggeredList - Wraps children in motion.div with staggered entrance animations.
 * Each child gets an increasing transition-delay for a cascading effect.
 * 
 * Usage:
 * ```tsx
 * <StaggeredList staggerMs={40}>
 *   {items.map(item => <Item key={item.id} {...item} />)}
 * </StaggeredList>
 * ```
 */
export function StaggeredList({
  children,
  staggerMs = 40,
  spring = SPRING,
  as: Container = "div",
  containerProps,
}: StaggeredListProps) {
  const prefersReduced = useReducedMotion();
  const childArray = Array.isArray(children) ? children : [children];
  
  if (prefersReduced) {
    return <Container {...containerProps}>{children}</Container>;
  }
  
  return (
    <Container {...containerProps}>
      {childArray.map((child, index) => {
        if (!isValidElement(child)) return child;
        
        return (
          <motion.div
            key={child.key ?? index}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              ...spring,
              delay: index * staggerMs,
            } as const}
          >
            {child}
          </motion.div>
        );
      })}
    </Container>
  );
}

function isValidElement(child: ReactNode): child is ReactElement {
  return typeof child === "object" && child !== null && "props" in child;
}

/**
 * StaggeredStack - Vertical stack with staggered entrance (alias for common pattern)
 */
export function StaggeredStack({
  children,
  staggerMs = 40,
  spring = SPRING,
  gap = 12,
  ...props
}: StaggeredListProps & { gap?: number }) {
  return (
    <StaggeredList
      children={children}
      staggerMs={staggerMs}
      spring={spring}
      containerProps={{
        style: { display: "flex", flexDirection: "column", gap, ...props.style },
        ...props,
      }}
    />
  );
}

/**
 * StaggeredGrid - Grid layout with staggered entrance
 */
export function StaggeredGrid({
  children,
  staggerMs = 40,
  spring = SPRING,
  columns = 2,
  gap = 12,
  ...props
}: StaggeredListProps & { columns?: number; gap?: number }) {
  return (
    <StaggeredList
      children={children}
      staggerMs={staggerMs}
      spring={spring}
      containerProps={{
        style: {
          display: "grid",
          gridTemplateColumns: `repeat(${columns}, 1fr)`,
          gap,
          ...props.style,
        },
        ...props,
      }}
    />
  );
}