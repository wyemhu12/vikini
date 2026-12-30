import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { PanInfo } from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "./sheet";

let mockIsDesktop = true;
let mockReducedMotion = false;
let mockLanguage = "vi";

const mockDragStartFn = vi.fn();

interface CapturedMotionProps {
  initial?: unknown;
  animate?: unknown;
  transition?: unknown;
  drag?: boolean | "x" | "y";
  dragControls?: unknown;
  dragListener?: boolean;
  dragDirectionLock?: boolean;
  dragConstraints?: unknown;
  dragElastic?: unknown;
  dragSnapToOrigin?: boolean;
  onDragStart?: () => void;
  onDragEnd?: (event: PointerEvent, info: PanInfo) => void;
  className?: string;
}

let lastMotionProps: CapturedMotionProps | null = null;

vi.mock("@/lib/hooks/useIsDesktop", () => ({
  useIsDesktop: () => mockIsDesktop,
}));

vi.mock("@/lib/store/languageStore", () => ({
  useLanguage: () => ({
    language: mockLanguage,
    t: (key: string) => {
      if (key === "close") return mockLanguage === "vi" ? "Đóng" : "Close";
      return key;
    },
  }),
}));

vi.mock("framer-motion", () => ({
  useDragControls: () => ({ start: mockDragStartFn }),
  useReducedMotion: () => mockReducedMotion,
  motion: {
    div: React.forwardRef<
      HTMLDivElement,
      React.HTMLAttributes<HTMLDivElement> & CapturedMotionProps
    >(
      (
        {
          initial,
          animate,
          transition: _transition,
          drag,
          dragControls: _dragControls,
          dragListener,
          dragDirectionLock: _dragDirectionLock,
          dragConstraints,
          dragElastic,
          dragSnapToOrigin,
          onDragStart,
          onDragEnd,
          className,
          children,
          ...domProps
        },
        ref
      ) => {
        lastMotionProps = {
          initial,
          animate,
          drag,
          dragListener,
          dragConstraints,
          dragElastic,
          dragSnapToOrigin,
          onDragStart,
          onDragEnd,
          className,
        };
        return (
          <div ref={ref} className={className} {...domProps}>
            {children}
          </div>
        );
      }
    ),
  },
}));

function makePanInfo(offsetY: number, velocityY: number): PanInfo {
  return {
    point: { x: 0, y: offsetY },
    delta: { x: 0, y: offsetY },
    offset: { x: 0, y: offsetY },
    velocity: { x: 0, y: velocityY },
  };
}

describe("SheetContent", () => {
  beforeEach(() => {
    mockIsDesktop = true;
    mockReducedMotion = false;
    mockLanguage = "vi";
    lastMotionProps = null;
    mockDragStartFn.mockClear();
  });

  it("resolves side='responsive' to bounded right drawer on desktop and bottom sheet with drag handle on mobile", () => {
    const { rerender } = render(
      <Sheet open onOpenChange={vi.fn()}>
        <SheetContent side="responsive" aria-describedby={undefined}>
          <SheetTitle>Inspector</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    const desktopDialog = screen.getByRole("dialog");
    expect(desktopDialog).toHaveAttribute("data-sheet-side", "right");
    expect(desktopDialog.className).toContain("md:w-[clamp(320px,36vw,520px)]");
    expect(desktopDialog.className).toContain("md:max-w-none");
    expect(screen.queryByTestId("sheet-drag-handle")).toBeNull();
    expect(screen.getByRole("button", { name: "Đóng" }).className).toContain("top-3");

    mockIsDesktop = false;
    mockLanguage = "en";
    rerender(
      <Sheet open onOpenChange={vi.fn()}>
        <SheetContent side="responsive" aria-describedby={undefined}>
          <SheetTitle>Inspector</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    const mobileDialog = screen.getByRole("dialog");
    expect(mobileDialog).toHaveAttribute("data-sheet-side", "bottom");
    expect(mobileDialog).toHaveAttribute("data-sheet-size", "auto");
    expect(mobileDialog.className).toContain("max-h-[82dvh]");
    expect(mobileDialog.className).not.toContain("transition");
    expect(mobileDialog.className).not.toContain("duration-200");
    expect(mobileDialog.className).not.toContain("animate-in");
    expect(mobileDialog.className).toContain("data-[state=closed]:animate-out");
    expect(mobileDialog.className).toContain("data-[state=closed]:slide-out-to-bottom");
    expect(screen.getByTestId("sheet-drag-handle")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("top-8");
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("touch-target-44");
  });

  it("applies discrete bottom-sheet size presets and hides drag handle when requested", () => {
    const { rerender } = render(
      <Sheet open onOpenChange={vi.fn()}>
        <SheetContent side="bottom" size="half" aria-describedby={undefined}>
          <SheetTitle>Half</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    expect(screen.getByRole("dialog")).toHaveAttribute("data-sheet-size", "half");
    expect(screen.getByRole("dialog").className).toContain("max-h-[55dvh]");

    rerender(
      <Sheet open onOpenChange={vi.fn()}>
        <SheetContent side="bottom" size="full" showDragHandle={false} aria-describedby={undefined}>
          <SheetTitle>Full</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    expect(screen.getByRole("dialog")).toHaveAttribute("data-sheet-size", "full");
    expect(screen.getByRole("dialog").className).toContain("h-[90dvh]");
    expect(screen.queryByTestId("sheet-drag-handle")).toBeNull();
    expect(screen.getByRole("button", { name: "Đóng" }).className).toContain("top-3");
  });

  it("configures 1:1 downward tracking with upward damping and hides programmatic close from accessible roles", () => {
    render(
      <Sheet open onOpenChange={vi.fn()}>
        <SheetContent side="bottom" aria-describedby={undefined}>
          <SheetTitle>Options</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    expect(lastMotionProps?.drag).toBe("y");
    expect(lastMotionProps?.dragListener).toBe(false);
    expect(lastMotionProps?.dragConstraints).toEqual({ top: 0 });
    expect(lastMotionProps?.dragElastic).toEqual({ top: 0.08, bottom: 1 });
    expect(lastMotionProps?.dragSnapToOrigin).toBe(true);

    // Only the visible close button should appear as role="button"
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Đóng" })).toBeInTheDocument();
  });

  it("dismisses BOTH controlled and uncontrolled sheets on swipe past threshold, and ignores upward/short drags", () => {
    const onOpenChange = vi.fn();
    const { unmount } = render(
      <Sheet open onOpenChange={onOpenChange}>
        <SheetContent side="bottom" aria-describedby={undefined}>
          <SheetTitle>Controlled</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    // Upward drag and short slow drag keep open
    act(() => {
      lastMotionProps?.onDragEnd?.(new PointerEvent("pointerup"), makePanInfo(-150, 500));
      lastMotionProps?.onDragEnd?.(new PointerEvent("pointerup"), makePanInfo(40, 100));
    });
    expect(onOpenChange).not.toHaveBeenCalled();

    // Fast flick downward closes controlled sheet
    act(() => {
      lastMotionProps?.onDragEnd?.(new PointerEvent("pointerup"), makePanInfo(30, 350));
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    unmount();

    // Uncontrolled sheet opened via SheetTrigger also closes via hidden DialogPrimitive.Close
    render(
      <Sheet>
        <SheetTrigger asChild>
          <button type="button">Open Uncontrolled</button>
        </SheetTrigger>
        <SheetContent side="bottom" aria-describedby={undefined}>
          <SheetTitle>Uncontrolled</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    fireEvent.click(screen.getByRole("button", { name: "Open Uncontrolled" }));
    expect(screen.getByRole("dialog", { name: "Uncontrolled" })).toBeInTheDocument();

    act(() => {
      lastMotionProps?.onDragEnd?.(new PointerEvent("pointerup"), makePanInfo(200, 0));
    });
    expect(screen.queryByRole("dialog", { name: "Uncontrolled" })).toBeNull();
  });

  it("Negative Probe: tap without drag and non-primary pointer do NOT lock out subsequent swipe-to-dismiss", () => {
    const onOpenChange = vi.fn();
    render(
      <Sheet open onOpenChange={onOpenChange}>
        <SheetContent side="bottom" aria-describedby={undefined}>
          <SheetTitle>Swipe Probe</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    const handle = screen.getByTestId("sheet-drag-handle");

    // Non-primary pointer and right-click are ignored
    fireEvent.pointerDown(handle, { isPrimary: false, button: 0 });
    fireEvent.pointerDown(handle, { isPrimary: true, button: 2 });
    expect(mockDragStartFn).not.toHaveBeenCalled();

    // Tap without drag (no onDragStart / onDragEnd fired by PanSession)
    fireEvent.pointerDown(handle, { isPrimary: true, button: 0 });
    fireEvent.pointerUp(handle, { isPrimary: true, button: 0 });
    expect(mockDragStartFn).toHaveBeenCalledTimes(1);

    // Next primary pointerDown must NOT be bricked
    fireEvent.pointerDown(handle, { isPrimary: true, button: 0 });
    expect(mockDragStartFn).toHaveBeenCalledTimes(2);

    act(() => {
      lastMotionProps?.onDragStart?.();
    });
    // While actually dragging, secondary pointerDown is blocked
    fireEvent.pointerDown(handle, { isPrimary: true, button: 0 });
    expect(mockDragStartFn).toHaveBeenCalledTimes(2);

    act(() => {
      lastMotionProps?.onDragEnd?.(new PointerEvent("pointerup"), makePanInfo(150, 0));
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("disables drag when disableSwipeDismiss is true and uses fade-only initial under reduced motion", () => {
    mockReducedMotion = true;
    render(
      <Sheet open onOpenChange={vi.fn()}>
        <SheetContent side="bottom" disableSwipeDismiss aria-describedby={undefined}>
          <SheetTitle>Static Bottom</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    expect(lastMotionProps?.drag).toBe(false);
    expect(lastMotionProps?.initial).toEqual({ opacity: 0 });
    expect(lastMotionProps?.animate).toEqual({ opacity: 1 });
    expect(lastMotionProps?.className).toContain("data-[state=closed]:animate-out");
    expect(lastMotionProps?.className).toContain("data-[state=closed]:fade-out-0");

    fireEvent.pointerDown(screen.getByTestId("sheet-drag-handle"), { isPrimary: true, button: 0 });
    expect(mockDragStartFn).not.toHaveBeenCalled();
  });

  it("disables dragSnapToOrigin once swipe-to-dismiss triggers so exit slide does not fight snap-back", () => {
    const onOpenChange = vi.fn();
    render(
      <Sheet open onOpenChange={onOpenChange}>
        <SheetContent side="bottom" aria-describedby={undefined}>
          <SheetTitle>Dismiss Snap</SheetTitle>
        </SheetContent>
      </Sheet>
    );

    expect(lastMotionProps?.dragSnapToOrigin).toBe(true);
    act(() => {
      lastMotionProps?.onDragEnd?.(new PointerEvent("pointerup"), makePanInfo(180, 300));
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(lastMotionProps?.dragSnapToOrigin).toBe(false);
  });
});
