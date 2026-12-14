import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode, RefObject } from "react";
import { SPRING } from "./SpringTransition";
import { useReducedMotion } from "./SpringTransition";

interface MorphSheetProps {
  /** Whether the sheet is open */
  isOpen: boolean;
  /** Called when sheet should close */
  onClose: () => void;
  /** Sheet content */
  children: ReactNode;
  /** Ref to the FAB element for morph origin */
  fabRef: RefObject<HTMLButtonElement | null>;
  /** Sheet background color */
  background?: string;
  /** Whether to show drag handle */
  showHandle?: boolean;
  /** Snap points for sheet height (0-1) */
  snapPoints?: number[];
  /** Callback when snap point changes */
  onSnapChange?: (point: number) => void;
}

/**
 * MorphSheet - FAB morphs into bottom sheet with spring animation.
 * Measures FAB position and animates from there to full sheet.
 * 
 * Usage:
 * ```tsx
 * const fabRef = useRef<HTMLButtonElement>(null);
 * const [open, setOpen] = useState(false);
 * 
 * return (
 *   <>
 *     <button ref={fabRef} onClick={() => setOpen(true)}>FAB</button>
 *     <MorphSheet isOpen={open} onClose={() => setOpen(false)} fabRef={fabRef}>
 *       <SheetContent />
 *     </MorphSheet>
 *   </>
 * );
 * ```
 */
export function MorphSheet({
  isOpen,
  onClose,
  children,
  fabRef,
  background = "var(--surface)",
  showHandle = true,
  snapPoints = [0.5, 1],
  onSnapChange,
}: MorphSheetProps) {
  const prefersReduced = useReducedMotion();
  const sheetRef = useRef<HTMLDivElement>(null);
  const [fabRect, setFabRect] = useState<DOMRect | null>(null);
  const [dragY, setDragY] = useState(0);
  const [currentSnap, setCurrentSnap] = useState(1);
  
  // Measure FAB position when opening
  useEffect(() => {
    if (isOpen && fabRef.current) {
      const rect = fabRef.current.getBoundingClientRect();
      setFabRect(rect);
    }
  }, [isOpen, fabRef]);
  
  // Calculate sheet height based on snap point
  const getSheetHeight = (snap: number) => {
    const viewportHeight = window.innerHeight;
    const maxHeight = viewportHeight * 0.9;
    return Math.min(maxHeight, viewportHeight * snap);
  };
  
  const handleDrag = (event: React.TouchEvent | React.MouseEvent) => {
    if (prefersReduced) return;
    
    const clientY = "touches" in event ? event.touches[0].clientY : event.clientY;
    const startY = clientY - dragY;
    
    const moveHandler = (e: TouchEvent | MouseEvent) => {
      const y = ("touches" in e ? e.touches[0].clientY : e.clientY) - startY;
      setDragY(Math.max(0, y));
    };
    
    const upHandler = () => {
      document.removeEventListener("touchmove", moveHandler);
      document.removeEventListener("mousemove", moveHandler);
      document.removeEventListener("touchend", upHandler);
      document.removeEventListener("mouseup", upHandler);
      
      // Snap to nearest point
      const viewportHeight = window.innerHeight;
      const dragPercent = dragY / viewportHeight;
      const closestSnap = snapPoints.reduce((prev, curr) => 
        Math.abs(curr - dragPercent) < Math.abs(prev - dragPercent) ? curr : prev
      );
      
      if (closestSnap < 0.3) {
        onClose();
      } else {
        setCurrentSnap(closestSnap);
        onSnapChange?.(closestSnap);
      }
      setDragY(0);
    };
    
    document.addEventListener("touchmove", moveHandler, { passive: true });
    document.addEventListener("mousemove", moveHandler);
    document.addEventListener("touchend", upHandler);
    document.addEventListener("mouseup", upHandler);
  };
  
  if (!isOpen && prefersReduced) return null;
  
  const sheetHeight = getSheetHeight(currentSnap);
  const startY = fabRect ? fabRect.top + fabRect.height / 2 : window.innerHeight;
  const startX = fabRect ? fabRect.left + fabRect.width / 2 : window.innerWidth / 2;
  const startWidth = fabRect ? fabRect.width : 56;
  const startHeight = fabRect ? fabRect.height : 56;
  const startBorderRadius = fabRect ? 28 : 28;
  
  const sheetStyle = prefersReduced ? {} : {
    transform: `translate3d(${window.innerWidth / 2 - startX}px, ${startY - sheetHeight}px, 0) scaleX(${startWidth / window.innerWidth}) scaleY(${startHeight / sheetHeight})`,
    borderRadius: `${startBorderRadius}px ${startBorderRadius}px 0 0`,
    width: startWidth,
    height: startHeight,
    maxWidth: "none",
    left: 0,
    right: "auto",
  };
  
  const targetStyle = {
    transform: "none",
    borderRadius: "20px 20px 0 0",
    width: "100%",
    height: sheetHeight,
    maxWidth: "none",
    left: 0,
    right: 0,
  };
  
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={sheetRef}
          style={{
            position: "fixed",
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 100,
            background,
            boxShadow: "var(--shadow-lg)",
            overflow: "hidden",
            touchAction: "none",
          }}
          initial={prefersReduced ? undefined : sheetStyle}
          animate={prefersReduced ? targetStyle : { ...targetStyle, y: dragY }}
          exit={prefersReduced ? undefined : { ...sheetStyle, opacity: 0 }}
          transition={prefersReduced ? { duration: 150 } : SPRING}
          onDrag={handleDrag}
          drag="y"
          dragConstraints={{ top: sheetHeight * 0.1, bottom: sheetHeight }}
          dragElastic={0.2}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.4 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 200 }}
            style={{
              position: "fixed",
              inset: 0,
              background: "var(--bg)",
              zIndex: -1,
            }}
            onClick={onClose}
          />
          
          {/* Drag handle */}
          {showHandle && (
            <motion.div
              style={{
                width: 40,
                height: 4,
                borderRadius: 2,
                background: "var(--line)",
                margin: "12px auto 8px",
                cursor: "grab",
              }}
              onMouseDown={handleDrag}
              onTouchStart={handleDrag}
            />
          )}
          
          {/* Content */}
          <div style={{ padding: "0 16px 24px", overflowY: "auto", maxHeight: sheetHeight - 60 }}>
            {children}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * SimpleSheet - Simpler bottom sheet without FAB morph (for non-FAB triggers)
 */
interface SimpleSheetProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  snapPoints?: number[];
  showHandle?: boolean;
  background?: string;
}

export function SimpleSheet({
  isOpen,
  onClose,
  children,
  snapPoints = [0.5, 1],
  showHandle = true,
  background = "var(--surface)",
}: SimpleSheetProps) {
  const prefersReduced = useReducedMotion();
  const [currentSnap, setCurrentSnap] = useState(1);
  const [dragY, setDragY] = useState(0);
  
  const getSheetHeight = (snap: number) => window.innerHeight * snap * 0.9;
  const sheetHeight = getSheetHeight(currentSnap);
  
  const handleDrag = (event: React.TouchEvent | React.MouseEvent) => {
    if (prefersReduced) return;
    
    const clientY = "touches" in event ? event.touches[0].clientY : event.clientY;
    const startY = clientY - dragY;
    
    const moveHandler = (e: TouchEvent | MouseEvent) => {
      const y = ("touches" in e ? e.touches[0].clientY : e.clientY) - startY;
      setDragY(Math.max(0, y));
    };
    
    const upHandler = () => {
      document.removeEventListener("touchmove", moveHandler);
      document.removeEventListener("mousemove", moveHandler);
      document.removeEventListener("touchend", upHandler);
      document.removeEventListener("mouseup", upHandler);
      
      const viewportHeight = window.innerHeight;
      const dragPercent = dragY / viewportHeight;
      const closestSnap = snapPoints.reduce((prev, curr) => 
        Math.abs(curr - dragPercent) < Math.abs(prev - dragPercent) ? curr : prev
      );
      
      if (closestSnap < 0.3) {
        onClose();
      } else {
        setCurrentSnap(closestSnap);
      }
      setDragY(0);
    };
    
    document.addEventListener("touchmove", moveHandler, { passive: true });
    document.addEventListener("mousemove", moveHandler);
    document.addEventListener("touchend", upHandler);
    document.addEventListener("mouseup", upHandler);
  };
  
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          style={{
            position: "fixed",
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 100,
            background,
            borderRadius: "20px 20px 0 0",
            boxShadow: "var(--shadow-lg)",
            overflow: "hidden",
            touchAction: "none",
            height: sheetHeight,
          }}
          initial={{ y: sheetHeight }}
          animate={{ y: dragY }}
          exit={{ y: sheetHeight }}
          transition={SPRING}
          onDrag={handleDrag}
          drag="y"
          dragConstraints={{ top: 0, bottom: sheetHeight }}
          dragElastic={0.2}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.4 }}
            exit={{ opacity: 0 }}
            style={{
              position: "fixed",
              inset: 0,
              background: "var(--bg)",
              zIndex: -1,
            }}
            onClick={onClose}
          />
          
          {showHandle && (
            <motion.div
              style={{
                width: 40,
                height: 4,
                borderRadius: 2,
                background: "var(--line)",
                margin: "12px auto 8px",
                cursor: "grab",
              }}
              onMouseDown={handleDrag}
              onTouchStart={handleDrag}
            />
          )}
          
          <div style={{ padding: "0 16px 24px", overflowY: "auto", maxHeight: sheetHeight - 60 }}>
            {children}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}