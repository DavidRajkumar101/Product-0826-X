import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { useReducedMotion } from "./Haptics";

interface PulseProps {
  /** Size of the pulse ring in pixels */
  size?: number;
  /** Color of the pulse (defaults to brand) */
  color?: string;
  /** Animation duration in ms */
  duration?: number;
  /** Number of rings */
  rings?: number;
  /** Maximum scale of pulse */
  maxScale?: number;
  /** Children to wrap (e.g., an icon or pin) */
  children?: ReactNode;
  /** Additional className */
  className?: string;
  /** Style overrides */
  style?: React.CSSProperties;
}

/**
 * Pulse - Pulsing ring animation for live indicators (rider pin, notification badge, etc.)
 * Respects prefers-reduced-motion.
 * 
 * Usage:
 * ```tsx
 * // As standalone pulsing dot
 * <Pulse size={10} color="#f9105e" />
 * 
 * // Wrapping a child (e.g., map pin)
 * <Pulse size={12} rings={2}>
 *   <Icon name="mapPin" size={20} />
 * </Pulse>
 * ```
 */
export function Pulse({
  size = 12,
  color = "var(--brand)",
  duration = 2000,
  rings = 1,
  maxScale = 1.5,
  children,
  className,
  style,
}: PulseProps) {
  const prefersReduced = useReducedMotion();
  
  if (prefersReduced) {
    return children ? (
      <div className={className} style={style}>{children}</div>
    ) : (
      <div
        className={className}
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          background: color,
          ...style,
        }}
      />
    );
  }
  
  const ringStyle = (index: number) => ({
    position: "absolute" as const,
    inset: 0,
    borderRadius: "50%",
    border: `2px solid ${color}`,
    opacity: 1 - index * 0.3,
    animation: `pulse-ring ${duration}ms ease-out ${index * (duration / rings)}ms infinite`,
  });
  
  return (
    <div
      className={className}
      style={{
        position: "relative",
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
      aria-hidden="true"
    >
      {Array.from({ length: rings }, (_, i) => (
        <motion.div
          key={i}
          style={ringStyle(i)}
          animate={{ scale: [1, maxScale], opacity: [0.6, 0] }}
          transition={{ duration: duration / 1000, repeat: Infinity, ease: "easeOut" }}
        />
      ))}
      {children && (
        <div style={{ position: "relative", zIndex: 1 }}>{children}</div>
      )}
    </div>
  );
}

/**
 * PulseDot - Simple pulsing dot (smaller, for badges/indicators)
 */
interface PulseDotProps {
  size?: number;
  color?: string;
  duration?: number;
  className?: string;
}

export function PulseDot({ size = 8, color = "var(--brand)", duration = 1500, className }: PulseDotProps) {
  const prefersReduced = useReducedMotion();
  
  if (prefersReduced) {
    return <div className={className} style={{ width: size, height: size, borderRadius: "50%", background: color }} />;
  }
  
  return (
    <motion.div
      className={className}
      style={{ width: size, height: size, borderRadius: "50%", background: color }}
      animate={{ scale: [1, 1.3, 1], opacity: [1, 0.5, 1] }}
      transition={{ duration: duration / 1000, repeat: Infinity, ease: "easeInOut" }}
      aria-hidden="true"
    />
  );
}

/**
 * BrandPulse - Brand-colored pulse with spring entrance
 */
interface BrandPulseProps {
  size?: number;
  intensity?: "subtle" | "normal" | "strong";
  className?: string;
  children?: ReactNode;
}

export function BrandPulse({ size = 12, intensity = "normal", className, children }: BrandPulseProps) {
  const configs = {
    subtle: { rings: 1, maxScale: 1.3, opacity: 0.4 },
    normal: { rings: 2, maxScale: 1.5, opacity: 0.6 },
    strong: { rings: 3, maxScale: 1.8, opacity: 0.8 },
  };
  
  const config = configs[intensity];
  
  return (
    <Pulse
      size={size}
      color="var(--brand)"
      rings={config.rings}
      maxScale={config.maxScale}
      className={className}
    >
      {children}
    </Pulse>
  );
}