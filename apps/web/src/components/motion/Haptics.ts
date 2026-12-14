import { useCallback, useEffect, useRef } from "react";

/**
 * Haptic feedback patterns for different interaction types.
 * Maps to Capacitor Haptics on native, navigator.vibrate on web.
 */

export type HapticPattern = 
  | "light"      // Light tap (button press, toggle)
  | "medium"     // Medium tap (selection, confirmation)
  | "heavy"      // Heavy tap (destructive action, error)
  | "success"    // Success notification (order confirmed, payment)
  | "warning"    // Warning (low stock, retry)
  | "error"      // Error (failed action, validation)
  | "selection"; // Selection change (picker, tab switch)

// Capacitor Haptics impact styles
type ImpactStyle = "light" | "medium" | "heavy";
// Capacitor Haptics notification types
type NotificationType = "success" | "warning" | "error";

const VIBRATE_PATTERNS: Record<HapticPattern, number[]> = {
  light: [10],
  medium: [20],
  heavy: [40],
  success: [15, 50, 15],      // Double tap
  warning: [30, 30, 30],      // Triple tap
  error: [50, 100, 50],       // Long-short-long
  selection: [5],             // Barely perceptible
};

let capacitorHaptics: {
  impact: (options: { style: ImpactStyle }) => Promise<void>;
  notification: (options: { type: NotificationType }) => Promise<void>;
  vibrate: (options: { duration: number }) => Promise<void>;
} | null = null;

let capacitorAvailable = false;

/**
 * Initialize Capacitor Haptics if available.
 * Call once at app startup.
 */
export async function initHaptics(): Promise<void> {
  if (typeof window === "undefined") return;
  
  try {
    // Dynamic import to avoid SSR issues
    const mod = await import("@capacitor/haptics").catch(() => null);
    if (mod?.Haptics) {
      capacitorHaptics = mod.Haptics;
      capacitorAvailable = true;
    }
  } catch {
    capacitorAvailable = false;
  }
}

/**
 * Trigger haptic feedback for a given pattern.
 * Automatically uses Capacitor on native, navigator.vibrate on web.
 */
export async function haptic(pattern: HapticPattern): Promise<void> {
  if (typeof window === "undefined") return;
  
  if (capacitorAvailable && capacitorHaptics) {
    try {
      switch (pattern) {
        case "light":
        case "medium":
        case "heavy":
          await capacitorHaptics.impact({ style: pattern });
          return;
        case "success":
        case "warning":
        case "error":
          await capacitorHaptics.notification({ type: pattern });
          return;
        case "selection":
          await capacitorHaptics.impact({ style: "light" });
          return;
      }
    } catch {
      // Fall through to web fallback
    }
  }
  
  // Web fallback using Vibration API
  if ("vibrate" in navigator) {
    const vibratePattern = VIBRATE_PATTERNS[pattern];
    navigator.vibrate(vibratePattern);
  }
}

/**
 * React hook for easy haptic triggering in components.
 * Returns a trigger function.
 */
export function useHaptics(): { trigger: (pattern: HapticPattern) => void } {
  const trigger = useCallback((pattern: HapticPattern) => {
    haptic(pattern);
  }, []);
  
  return { trigger };
}

/**
 * Hook that triggers haptic on mount with optional cleanup.
 */
export function useHapticOnMount(pattern: HapticPattern, deps: unknown[] = []): void {
  useEffect(() => {
    haptic(pattern);
  }, deps);
}

/**
 * Hook for haptic feedback on specific events.
 * Usage:
 * ```tsx
 * const { onPress } = useHapticPress("medium");
 * <button onPress={onPress}>Press me</button>
 * ```
 */
export function useHapticPress(pattern: HapticPattern = "medium") {
  const trigger = useHaptics();
  
  const onPress = useCallback(() => {
    trigger.trigger(pattern);
  }, [trigger, pattern]);
  
  const onPressIn = useCallback(() => {
    // Optional: light haptic on press down
    trigger.trigger("light");
  }, [trigger]);
  
  return { onPress, onPressIn };
}

/**
 * Hook for haptic on value change (sliders, pickers).
 */
export function useHapticChange(pattern: HapticPattern = "selection") {
  const trigger = useHaptics();
  const lastValueRef = useRef<unknown>(null);
  
  const onChange = useCallback((value: unknown) => {
    if (lastValueRef.current !== value) {
      trigger.trigger(pattern);
      lastValueRef.current = value;
    }
  }, [trigger, pattern]);
  
  return { onChange };
}

/**
 * Predefined haptic triggers for common nego actions.
 */
export const Haptics = {
  /** Offer selection, counter-offer submit */
  offerSelect: () => haptic("medium"),
  /** Delivery code reveal */
  codeReveal: () => haptic("light"),
  /** Order state transition (confirmed, picked up, delivered) */
  orderTransition: () => haptic("success"),
  /** Error toast, failed action */
  error: () => haptic("error"),
  /** Warning (low stock, retry) */
  warning: () => haptic("warning"),
  /** Pull-to-refresh release */
  refreshRelease: () => haptic("light"),
  /** Tab/segment switch */
  segmentSwitch: () => haptic("selection"),
  /** Toggle switch */
  toggle: () => haptic("light"),
  /** Delete/destructive */
  destructive: () => haptic("heavy"),
};

/**
 * Check if haptics are supported on current platform.
 */
export function isHapticsSupported(): boolean {
  if (typeof window === "undefined") return false;
  return capacitorAvailable || "vibrate" in navigator;
}