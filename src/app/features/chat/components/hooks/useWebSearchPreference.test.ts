import React from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWebSearchPreference } from "./useWebSearchPreference";

function clearCookies() {
  for (const name of ["webSearchEnabled", "alwaysSearch"]) {
    document.cookie = `${name}=; path=/; max-age=0`;
  }
}

describe("useWebSearchPreference (TC-HOOK-01..07)", () => {
  beforeEach(() => {
    localStorage.clear();
    clearCookies();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    clearCookies();
    vi.restoreAllMocks();
  });

  it("TC-HOOK-01: initializes to false/false without writing storage or cookies when unset", () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    const { result } = renderHook(() => useWebSearchPreference());

    expect(result.current.webSearchEnabled).toBe(false);
    expect(result.current.alwaysSearch).toBe(false);
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain("webSearchEnabled=");
    expect(document.cookie).not.toContain("alwaysSearch=");
  });

  it("TC-HOOK-02: disabling webSearch automatically disables alwaysSearch across state, localStorage, and cookies", () => {
    const { result } = renderHook(() => useWebSearchPreference());

    act(() => {
      result.current.toggleWebSearch();
    });
    act(() => {
      result.current.toggleAlwaysSearch();
    });
    expect(result.current.webSearchEnabled).toBe(true);
    expect(result.current.alwaysSearch).toBe(true);

    act(() => {
      result.current.toggleWebSearch();
    });

    expect(result.current.webSearchEnabled).toBe(false);
    expect(result.current.alwaysSearch).toBe(false);
    expect(localStorage.getItem("vikini.webSearch")).toBe("0");
    expect(localStorage.getItem("vikini.alwaysSearch")).toBe("0");
    expect(document.cookie).toContain("webSearchEnabled=0");
    expect(document.cookie).toContain("alwaysSearch=0");
  });

  it("TC-HOOK-03: enabling alwaysSearch also enables webSearch; disabling alwaysSearch keeps webSearch ON", () => {
    const { result } = renderHook(() => useWebSearchPreference());

    act(() => {
      result.current.toggleAlwaysSearch();
    });
    expect(result.current.alwaysSearch).toBe(true);
    expect(result.current.webSearchEnabled).toBe(true);
    expect(localStorage.getItem("vikini.alwaysSearch")).toBe("1");
    expect(localStorage.getItem("vikini.webSearch")).toBe("1");
    expect(document.cookie).toContain("alwaysSearch=1");
    expect(document.cookie).toContain("webSearchEnabled=1");

    act(() => {
      result.current.toggleAlwaysSearch();
    });
    expect(result.current.alwaysSearch).toBe(false);
    expect(result.current.webSearchEnabled).toBe(true);
    expect(localStorage.getItem("vikini.alwaysSearch")).toBe("0");
    expect(localStorage.getItem("vikini.webSearch")).toBe("1");
    expect(document.cookie).toContain("alwaysSearch=0");
    expect(document.cookie).toContain("webSearchEnabled=1");
  });

  it("TC-HOOK-04 (NP-05): normalizes contradictory persisted states on mount across localStorage and cookies", () => {
    // (a) localStorage web="0" & always="1"
    localStorage.setItem("vikini.webSearch", "0");
    localStorage.setItem("vikini.alwaysSearch", "1");
    const hookA = renderHook(() => useWebSearchPreference());
    expect(hookA.result.current.webSearchEnabled).toBe(false);
    expect(hookA.result.current.alwaysSearch).toBe(false);
    expect(localStorage.getItem("vikini.alwaysSearch")).toBe("0");
    expect(document.cookie).toContain("alwaysSearch=0");
    hookA.unmount();

    // (b) empty localStorage & cookie webSearchEnabled=0; alwaysSearch=1
    localStorage.clear();
    clearCookies();
    document.cookie = "webSearchEnabled=0; path=/";
    document.cookie = "alwaysSearch=1; path=/";
    const hookB = renderHook(() => useWebSearchPreference());
    expect(hookB.result.current.webSearchEnabled).toBe(false);
    expect(hookB.result.current.alwaysSearch).toBe(false);
    expect(localStorage.getItem("vikini.alwaysSearch")).toBe("0");
    expect(document.cookie).toContain("alwaysSearch=0");
    hookB.unmount();

    // (c) empty localStorage & only cookie alwaysSearch=1
    localStorage.clear();
    clearCookies();
    document.cookie = "alwaysSearch=1; path=/";
    const hookC = renderHook(() => useWebSearchPreference());
    expect(hookC.result.current.webSearchEnabled).toBe(false);
    expect(hookC.result.current.alwaysSearch).toBe(false);
    expect(localStorage.getItem("vikini.alwaysSearch")).toBe("0");
    expect(document.cookie).toContain("alwaysSearch=0");
    hookC.unmount();
  });

  it("TC-HOOK-05: restores both webSearchEnabled and alwaysSearch from cookies when localStorage is empty", () => {
    document.cookie = "webSearchEnabled=1; path=/";
    document.cookie = "alwaysSearch=1; path=/";

    const { result } = renderHook(() => useWebSearchPreference());

    expect(result.current.webSearchEnabled).toBe(true);
    expect(result.current.alwaysSearch).toBe(true);
  });

  it("TC-HOOK-06 (NP-05): handles consecutive toggles in the same act() under React.StrictMode without errors", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.StrictMode, null, children);

    const { result } = renderHook(() => useWebSearchPreference(), { wrapper });

    // Enable alwaysSearch (turns on webSearch too), then immediately toggle webSearch OFF in same act
    act(() => {
      result.current.toggleAlwaysSearch();
      result.current.toggleWebSearch();
    });

    expect(result.current.webSearchEnabled).toBe(false);
    expect(result.current.alwaysSearch).toBe(false);
    expect(localStorage.getItem("vikini.webSearch")).toBe("0");
    expect(localStorage.getItem("vikini.alwaysSearch")).toBe("0");
    expect(errorSpy).not.toHaveBeenCalled();

    // Toggle webSearch ON then ON->OFF->ON (3 calls => true) in same act
    act(() => {
      result.current.toggleWebSearch();
      result.current.toggleWebSearch();
      result.current.toggleWebSearch();
    });
    expect(result.current.webSearchEnabled).toBe(true);
    expect(result.current.alwaysSearch).toBe(false);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("TC-HOOK-07: survives localStorage SecurityError by falling back to cookies and computes serverHint accurately", () => {
    document.cookie = "webSearchEnabled=1; path=/";
    document.cookie = "alwaysSearch=1; path=/";

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Access denied", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Access denied", "SecurityError");
    });

    const { result } = renderHook(() => useWebSearchPreference());

    // Recovered from cookies despite localStorage throwing
    expect(result.current.webSearchEnabled).toBe(true);
    expect(result.current.alwaysSearch).toBe(true);

    // Server hints while webSearchEnabled is ON
    expect(result.current.serverHint).toBe("");
    act(() => {
      result.current.applyServerMeta({ available: false, enabled: false });
    });
    expect(result.current.serverHint).toBe(" (server: feature OFF)");

    act(() => {
      result.current.applyServerMeta({ available: true, enabled: false });
    });
    expect(result.current.serverHint).toBe(" (server: OFF)");

    act(() => {
      result.current.applyServerMeta({ available: true, enabled: true });
    });
    expect(result.current.serverHint).toBe("");

    // Toggling OFF still updates state and cookies without throwing
    act(() => {
      result.current.toggleWebSearch();
    });
    expect(result.current.webSearchEnabled).toBe(false);
    expect(result.current.alwaysSearch).toBe(false);
    expect(document.cookie).toContain("webSearchEnabled=0");
    expect(document.cookie).toContain("alwaysSearch=0");
  });

  it("TC-ROUTE-04: ignores smartSuppressed: true single-turn suppression without setting serverHint to (server: OFF)", () => {
    localStorage.setItem("vikini.webSearch", "1");
    const { result } = renderHook(() => useWebSearchPreference());

    expect(result.current.webSearchEnabled).toBe(true);
    act(() => {
      result.current.applyServerMeta({
        available: true,
        enabled: false,
        smartSuppressed: true,
      });
    });

    expect(result.current.serverWebSearch).not.toBe(false);
    expect(result.current.serverHint).toBe("");
  });
});
