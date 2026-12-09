import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useAutoRouterPreference } from "./useAutoRouterPreference";

describe("useAutoRouterPreference", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("defaults to false and persists toggles to localStorage", () => {
    const { result } = renderHook(() => useAutoRouterPreference("gemini-3.5-flash-lite"));
    expect(result.current.autoRouterEnabled).toBe(false);
    expect(result.current.effectiveAutoRouter).toBe(false);

    act(() => {
      result.current.toggleAutoRouter();
    });
    expect(result.current.autoRouterEnabled).toBe(true);
    expect(result.current.effectiveAutoRouter).toBe(true);
    expect(localStorage.getItem("vikini.autoRouter")).toBe("1");

    act(() => {
      result.current.toggleAutoRouter();
    });
    expect(result.current.autoRouterEnabled).toBe(false);
    expect(localStorage.getItem("vikini.autoRouter")).toBe("0");
  });

  it("hydrates persisted value and disables effectiveAutoRouter on strata-local", () => {
    localStorage.setItem("vikini.autoRouter", "1");

    const { result, rerender } = renderHook(
      ({ model }: { model: string }) => useAutoRouterPreference(model),
      { initialProps: { model: "strata-local" } }
    );

    expect(result.current.autoRouterEnabled).toBe(true);
    expect(result.current.isAutoRouterDisabledByLocal).toBe(true);
    expect(result.current.effectiveAutoRouter).toBe(false);

    rerender({ model: "gemini-4-hydrogen" });
    expect(result.current.isAutoRouterDisabledByLocal).toBe(false);
    expect(result.current.effectiveAutoRouter).toBe(true);
  });
});
