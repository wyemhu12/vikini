import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useLayoutStore } from "@/lib/store/layoutStore";
import { NARROW_DESKTOP_QUERY, useChatLayoutState } from "./useChatLayoutState";

describe("useChatLayoutState", () => {
  const originalMatchMedia = window.matchMedia;
  let listeners: Array<(e: MediaQueryListEvent) => void> = [];
  let currentMatches = false;

  const mockMatchMedia = (initialMatches: boolean) => {
    currentMatches = initialMatches;
    listeners = [];
    const addEventListener = vi.fn((_ev: string, cb: (e: MediaQueryListEvent) => void) => {
      listeners.push(cb);
    });
    const removeEventListener = vi.fn((_ev: string, cb: (e: MediaQueryListEvent) => void) => {
      listeners = listeners.filter((fn) => fn !== cb);
    });

    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: query === NARROW_DESKTOP_QUERY ? currentMatches : false,
        media: query,
        addEventListener,
        removeEventListener,
      })),
    });

    return {
      addEventListener,
      removeEventListener,
      emit(nextMatches: boolean) {
        currentMatches = nextMatches;
        for (const fn of listeners) {
          fn({ matches: nextMatches, media: NARROW_DESKTOP_QUERY } as MediaQueryListEvent);
        }
      },
    };
  };

  beforeEach(() => {
    useLayoutStore.setState({
      panelCollapsedBySection: {
        chat: false,
        images: false,
        novelcrafter: false,
        pages: false,
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: originalMatchMedia,
    });
  });

  it("Negative Probe 4 & TC-07: auto-collapses on narrow desktop without mutating layoutStore and restores on wide viewport", () => {
    const mql = mockMatchMedia(true);
    const { result, unmount } = renderHook(() => useChatLayoutState({ onNavigateHome: vi.fn() }));

    // Narrow desktop (768px-1179px) collapses sidebar while persisted store remains false
    expect(result.current.sidebarCollapsed).toBe(true);
    expect(useLayoutStore.getState().panelCollapsedBySection.chat).toBe(false);

    // Toggle in narrow desktop uses session override only (store untouched)
    act(() => {
      result.current.memoizedOnToggleCollapse();
    });
    expect(result.current.sidebarCollapsed).toBe(false);
    expect(useLayoutStore.getState().panelCollapsedBySection.chat).toBe(false);

    act(() => {
      result.current.memoizedOnToggleCollapse();
    });
    expect(result.current.sidebarCollapsed).toBe(true);
    expect(useLayoutStore.getState().panelCollapsedBySection.chat).toBe(false);

    // Resize to wide desktop (>= 1180px): clears override and restores storedCollapsed (false)
    act(() => {
      mql.emit(false);
    });
    expect(result.current.sidebarCollapsed).toBe(false);

    // Resize back to narrow desktop: auto-collapses again
    act(() => {
      mql.emit(true);
    });
    expect(result.current.sidebarCollapsed).toBe(true);

    unmount();
    expect(mql.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it("toggles persisted store on wide desktop and handles missing matchMedia safely", () => {
    mockMatchMedia(false);
    const { result } = renderHook(() => useChatLayoutState({ onNavigateHome: vi.fn() }));
    expect(result.current.sidebarCollapsed).toBe(false);

    act(() => {
      result.current.memoizedOnToggleCollapse();
    });
    expect(result.current.sidebarCollapsed).toBe(true);
    expect(useLayoutStore.getState().panelCollapsedBySection.chat).toBe(true);

    // Missing matchMedia does not throw
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: undefined,
    });
    const { result: safeResult } = renderHook(() =>
      useChatLayoutState({ onNavigateHome: vi.fn() })
    );
    expect(safeResult.current.sidebarCollapsed).toBe(true);
  });
});
