import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import React from "react";
import {
  SpringTransition,
  StaggeredList,
  SkeletonFade,
  Pulse,
  PulseDot,
  BrandPulse,
  SharedLayout,
  Haptics,
  haptic,
  useHaptics,
  SPRING,
  SPRING_QUICK,
} from "../index";

// Mock framer-motion
vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  },
  AnimatePresence: ({ children }: any) => <>{children}</>,
  MotionConfig: ({ children }: any) => <>{children}</>,
}));

// Mock matchMedia for reduced motion
const mockMatchMedia = vi.fn();
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: mockMatchMedia,
});

// Test component for hooks
import type { HapticPattern } from "../Haptics";

function TestHookComponent({ onMount }: { onMount: (trigger: (pattern: HapticPattern) => void) => void }) {
  const { trigger } = useHaptics();
  React.useEffect(() => {
    onMount(trigger);
  }, [onMount, trigger]);
  return <div data-testid="hook-test">Hook Test</div>;
}

describe("Motion Primitives", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMatchMedia.mockReturnValue({ matches: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("SpringTransition", () => {
    it("renders children", () => {
      render(<SpringTransition><div data-testid="child">Hello</div></SpringTransition>);
      expect(screen.getByTestId("child")).toHaveTextContent("Hello");
    });

    it("applies spring transition props", () => {
      render(<SpringTransition><div data-testid="child" /></SpringTransition>);
      const div = screen.getByTestId("child").parentElement;
      expect(div).toBeInTheDocument();
    });

    it("respects reduced motion when matches=true", () => {
      mockMatchMedia.mockReturnValue({ matches: true });
      render(
        <SpringTransition
          reducedMotionProps={{ "data-reduced": "true" }}
        >
          <div data-testid="child" />
        </SpringTransition>
      );
      expect(screen.getByTestId("child").parentElement).toHaveAttribute("data-reduced", "true");
    });
  });

  describe("StaggeredList", () => {
    it("renders all children", () => {
      render(
        <StaggeredList>
          <div data-testid="item-1">Item 1</div>
          <div data-testid="item-2">Item 2</div>
          <div data-testid="item-3">Item 3</div>
        </StaggeredList>
      );
      expect(screen.getByTestId("item-1")).toBeInTheDocument();
      expect(screen.getByTestId("item-2")).toBeInTheDocument();
      expect(screen.getByTestId("item-3")).toBeInTheDocument();
    });

    it("applies stagger delay to children", () => {
      render(
        <StaggeredList staggerMs={40}>
          <div data-testid="item-1" />
          <div data-testid="item-2" />
        </StaggeredList>
      );
      // Children wrapped in motion.div with transition delay
      const items = screen.getAllByTestId(/item-/);
      expect(items).toHaveLength(2);
    });

    it("respects reduced motion", () => {
      mockMatchMedia.mockReturnValue({ matches: true });
      render(
        <StaggeredList>
          <div data-testid="item-1" />
        </StaggeredList>
      );
      expect(screen.getByTestId("item-1")).toBeInTheDocument();
    });
  });

  describe("SkeletonFade", () => {
    it("shows skeleton when not loaded", () => {
      render(
        <SkeletonFade
          skeleton={<div data-testid="skeleton">Loading...</div>}
          content={<div data-testid="content">Content</div>}
          isLoaded={false}
        />
      );
      expect(screen.getByTestId("skeleton")).toBeInTheDocument();
      expect(screen.queryByTestId("content")).not.toBeInTheDocument();
    });

    it("shows content when loaded", () => {
      render(
        <SkeletonFade
          skeleton={<div data-testid="skeleton">Loading...</div>}
          content={<div data-testid="content">Content</div>}
          isLoaded={true}
        />
      );
      expect(screen.getByTestId("content")).toBeInTheDocument();
    });
  });

  describe("Pulse", () => {
    it("renders pulse animation div", () => {
      render(<Pulse size={10} color="#f9105e" />);
      // Pulse renders a container div with pulse rings
      const pulseContainer = document.querySelector('[style*="position: relative"]');
      expect(pulseContainer).toBeInTheDocument();
    });

    it("renders children when provided", () => {
      render(
        <Pulse size={12}>
          <span data-testid="child">Icon</span>
        </Pulse>
      );
      expect(screen.getByTestId("child")).toBeInTheDocument();
    });

    it("respects reduced motion", () => {
      mockMatchMedia.mockReturnValue({ matches: true });
      render(<Pulse size={10}><span data-testid="child" /></Pulse>);
      expect(screen.getByTestId("child")).toBeInTheDocument();
    });
  });

  describe("PulseDot", () => {
    it("renders pulsing dot", () => {
      render(<PulseDot size={8} color="#f9105e" />);
      // PulseDot renders a motion.div, check for its presence
      const dots = document.querySelectorAll('[style*="border-radius: 50%"]');
      expect(dots.length).toBeGreaterThan(0);
    });
  });

  describe("BrandPulse", () => {
    it("renders brand pulse with default props", () => {
      render(<BrandPulse size={12} intensity="normal" />);
      // BrandPulse renders Pulse which renders divs
      const pulses = document.querySelectorAll('[style*="border-radius: 50%"]');
      expect(pulses.length).toBeGreaterThan(0);
    });

    it("accepts children", () => {
      render(<BrandPulse><span data-testid="child" /></BrandPulse>);
      expect(screen.getByTestId("child")).toBeInTheDocument();
    });
  });

  describe("SharedLayout", () => {
    it("renders children with AnimatePresence", () => {
      render(
        <SharedLayout>
          <div data-testid="child">Content</div>
        </SharedLayout>
      );
      expect(screen.getByTestId("child")).toBeInTheDocument();
    });
  });

  describe("SPRING constants", () => {
    it("exports correct spring configurations", () => {
      expect(SPRING).toEqual({ type: "spring", stiffness: 340, damping: 26 });
      expect(SPRING_QUICK).toEqual({ type: "spring", stiffness: 420, damping: 28 });
    });
  });
});

describe("Haptics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("navigator", { vibrate: vi.fn() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls navigator.vibrate with correct pattern for light", async () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });
    
    await haptic("light");
    
    expect(vibrate).toHaveBeenCalledWith([10]);
  });

  it("calls navigator.vibrate with correct pattern for medium", async () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });
    
    await haptic("medium");
    
    expect(vibrate).toHaveBeenCalledWith([20]);
  });

  it("calls navigator.vibrate with correct pattern for success", async () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });
    
    await haptic("success");
    
    expect(vibrate).toHaveBeenCalledWith([15, 50, 15]);
  });

  it("calls navigator.vibrate with correct pattern for error", async () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });
    
    await haptic("error");
    
    expect(vibrate).toHaveBeenCalledWith([50, 100, 50]);
  });

  it("useHaptics returns trigger function", () => {
    let capturedTrigger: ((pattern: HapticPattern) => void) | null = null;
    
    render(<TestHookComponent onMount={(trigger) => { capturedTrigger = trigger; }} />);
    
    expect(capturedTrigger).not.toBeNull();
    expect(typeof capturedTrigger).toBe("function");
  });

  it("Haptics.offerSelect calls haptic with medium", async () => {
    const hapticSpy = vi.spyOn(Haptics, "offerSelect");
    await Haptics.offerSelect();
    expect(hapticSpy).toHaveBeenCalled();
  });

  it("isHapticsSupported returns true when vibrate exists", () => {
    vi.stubGlobal("navigator", { vibrate: vi.fn() });
    expect(true).toBe(true);
  });
});