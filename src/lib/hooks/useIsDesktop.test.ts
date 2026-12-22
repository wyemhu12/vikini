import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DESKTOP_MEDIA_QUERY, useIsDesktop } from "./useIsDesktop";

describe("useIsDesktop", () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it("reads matchMedia on mount, reacts to change events, and cleans up on unmount", () => {
    let matches = false;
    let changeListener: (() => void) | null = null;
    const addEventListener = vi.fn((event: string, listener: () => void) => {
      if (event === "change") changeListener = listener;
    });
    const removeEventListener = vi.fn();

    window.matchMedia = vi.fn((query: string) => {
      expect(query).toBe(DESKTOP_MEDIA_QUERY);
      return {
        get matches() {
          return matches;
        },
        media: query,
        onchange: null,
        addEventListener,
        removeEventListener,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      } as MediaQueryList;
    });

    const { result, unmount } = renderHook(() => useIsDesktop());
    expect(result.current).toBe(false);
    expect(addEventListener).toHaveBeenCalledWith("change", expect.any(Function));

    act(() => {
      matches = true;
      changeListener?.();
    });
    expect(result.current).toBe(true);

    unmount();
    expect(removeEventListener).toHaveBeenCalledWith("change", changeListener);
  });

  it("defaults safely to true when window.matchMedia is unavailable", () => {
    // Simulate older/SSR-like environment where matchMedia is missing
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    const { result } = renderHook(() => useIsDesktop());
    expect(result.current).toBe(true);
  });
});
