import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { ReactNode } from "react";
import { SPRING } from "./motion/SpringTransition";
import { Pulse } from "./motion/Pulse";
import { Icon } from "./Icon";

interface CoachmarkContextValue {
  show: (featureKey: string) => void;
  dismiss: (featureKey: string) => void;
  reset: (featureKey?: string) => void;
  isDismissed: (featureKey: string) => boolean;
}

const CoachmarkContext = React.createContext<CoachmarkContextValue | null>(null);

export function useCoachmark(featureKey: string) {
  const context = React.useContext(CoachmarkContext);
  if (!context) throw new Error("useCoachmark must be used within CoachmarkProvider");
  return {
    show: () => context.show(featureKey),
    dismiss: () => context.dismiss(featureKey),
    isDismissed: context.isDismissed,
  };
}

/** Reset all coachmarks (or one) so they show again on next visit. */
export function useResetCoachmarks() {
  const context = React.useContext(CoachmarkContext);
  if (!context) throw new Error("useResetCoachmarks must be used within CoachmarkProvider");
  return () => context.reset();
}

interface CoachmarkProviderProps {
  children: ReactNode;
}

export function CoachmarkProvider({ children }: CoachmarkProviderProps) {
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem("coachmarks-dismissed");
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });
  
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const targetRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  
  const show = (featureKey: string) => {
    if (!dismissedKeys.has(featureKey)) {
      setActiveKey(featureKey);
    }
  };
  
  const dismiss = (featureKey: string) => {
    setDismissedKeys((prev) => {
      const next = new Set(prev);
      next.add(featureKey);
      return next;
    });
    if (activeKey === featureKey) {
      setActiveKey(null);
    }
  };
  
  const reset = (featureKey?: string) => {
    if (featureKey) {
      setDismissedKeys((prev) => {
        const next = new Set(prev);
        next.delete(featureKey);
        return next;
      });
    } else {
      setDismissedKeys(new Set());
      localStorage.removeItem("coachmarks-dismissed");
    }
  };
  
  const isDismissed = (featureKey: string) => dismissedKeys.has(featureKey);
  
  // Listen for coachmark target registration events
  useEffect(() => {
    const handler = (event: CustomEvent) => {
      const { featureKey, element } = event.detail;
      if (element instanceof HTMLDivElement) {
        targetRefs.current.set(featureKey, element);
      }
    };
    window.addEventListener("coachmark-target-ready", handler as EventListener);
    return () => window.removeEventListener("coachmark-target-ready", handler as EventListener);
  }, []);
  
  useEffect(() => {
    try {
      localStorage.setItem("coachmarks-dismissed", JSON.stringify([...dismissedKeys]));
    } catch {}
  }, [dismissedKeys]);
  
  const value: CoachmarkContextValue = { show, dismiss, reset, isDismissed };
  
  return (
    <CoachmarkContext.Provider value={value}>
      {children}
      <AnimatePresence>
        {activeKey && (
          <CoachmarkOverlay
            key={activeKey}
            featureKey={activeKey}
            targetRef={targetRefs.current.get(activeKey)}
            onDismiss={() => dismiss(activeKey)}
          />
        )}
      </AnimatePresence>
    </CoachmarkContext.Provider>
  );
}

interface CoachmarkOverlayProps {
  featureKey: string;
  targetRef: HTMLDivElement | null | undefined;
  onDismiss: () => void;
}

function CoachmarkOverlay({ featureKey, targetRef, onDismiss }: CoachmarkOverlayProps) {
  const content = getCoachmarkContent(featureKey);
  const [spotlightRect, setSpotlightRect] = useState<DOMRect | null>(null);
  
  useEffect(() => {
    if (targetRef) {
      const rect = targetRef.getBoundingClientRect();
      setSpotlightRect(rect);
    }
  }, [targetRef]);
  
  if (!content || !spotlightRect) return null;
  
  return (
    <motion.div
      className="coachmark-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <motion.div
        className="coachmark-spotlight"
        style={{
          top: spotlightRect.top - 8,
          left: spotlightRect.left - 8,
          width: spotlightRect.width + 16,
          height: spotlightRect.height + 16,
        }}
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 340, damping: 26 }}
      >
        <Pulse size={Math.max(spotlightRect.width, spotlightRect.height) + 24} color="var(--brand)" rings={2} />
      </motion.div>
      <motion.div
        className="coachmark-tooltip"
        style={{
          top: spotlightRect.bottom + 16,
          left: Math.max(16, spotlightRect.left + spotlightRect.width / 2 - 140),
        }}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, type: "spring", stiffness: 340, damping: 26 }}
      >
        <div className="coachmark-tooltip-content">
          <div className="coachmark-tooltip-title">{content.title}</div>
          <div className="coachmark-tooltip-body">{content.body}</div>
          <div className="coachmark-tooltip-actions">
            <button className="btn secondary sm" onClick={onDismiss}>Got it</button>
            <button className="btn ghost sm" onClick={() => { onDismiss(); /* don't show again handled by dismiss */ }}>Don't show again</button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function getCoachmarkContent(featureKey: string): { title: string; body: string } | null {
  const content: Record<string, { title: string; body: string }> = {
    "counter-offer": {
      title: "Counter an offer",
      body: "Shops may counter your price. Tap to send a counter offer with your new total.",
    },
    "map-recenter": {
      title: "Recenter map",
      body: "Tap to center the map on the rider's current location.",
    },
    "delivery-code": {
      title: "Delivery code",
      body: "Tap the code to reveal it. Share with your rider for secure handoff.",
    },
    "trending-search": {
      title: "Trending searches",
      body: "Popular items in your area. Tap to add to your basket instantly.",
    },
  };
  return content[featureKey] ?? null;
}

interface CoachmarkTargetProps {
  featureKey: string;
  children: ReactNode;
}

export function CoachmarkTarget({ featureKey, children }: CoachmarkTargetProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { isDismissed } = useCoachmark(featureKey);
  const showOnMount = useRef(true);
  
  useEffect(() => {
    if (showOnMount.current && !isDismissed(featureKey)) {
      showOnMount.current = false;
    }
  }, [featureKey, isDismissed]);
  
  // Register the ref with the provider via custom event
  useEffect(() => {
    if (ref.current) {
      const event = new CustomEvent("coachmark-target-ready", { 
        detail: { featureKey, element: ref.current } 
      });
      window.dispatchEvent(event);
    }
  }, [featureKey]);
  
  return <div ref={ref}>{children}</div>;
}

// Need to import React
import React from "react";