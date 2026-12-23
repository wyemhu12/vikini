import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useByokStore } from "@/lib/store/byokStore";
import { useStudioSettings } from "./useStudioSettings";

describe("useStudioSettings (TC-BUG2-01..TC-BUG2-05)", () => {
  beforeEach(() => {
    localStorage.clear();
    useByokStore.setState({
      configured: false,
      keyHint: null,
      updatedAt: null,
      loaded: true,
      loading: false,
      error: null,
      fetchStatus: vi.fn().mockResolvedValue(null),
    });
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("TC-BUG2-01 & TC-BUG2-02: preserves URL handoff mode while quotaLoaded=false and upgrades Pro/Admin to NB3", () => {
    const { result } = renderHook(() => useStudioSettings());

    expect(result.current.quotaLoaded).toBe(false);

    act(() => {
      result.current.setMode("upscale");
    });
    expect(result.current.mode).toBe("upscale");

    act(() => {
      result.current.setMode("layers");
    });
    expect(result.current.mode).toBe("layers");

    act(() => {
      result.current.setMode("perception");
    });
    expect(result.current.mode).toBe("perception");

    act(() => {
      result.current.setBatchQuota({
        rank: "pro",
        maxBatchSize: 4,
        quotas: { 4: { limit: 50, used: 0, remaining: 50 } },
      });
      result.current.setQuotaLoaded(true);
    });

    expect(result.current.mode).toBe("perception");
    expect(result.current.model).toBe("gemini-nano-banana-3");
    expect(result.current.nb3Unlocked).toBe(true);

    act(() => {
      result.current.setBatchQuota({
        rank: "admin",
        maxBatchSize: 4,
        quotas: { 4: { limit: 9999, used: 0, remaining: 9999 } },
      });
    });
    expect(result.current.mode).toBe("perception");
    expect(result.current.nb3Unlocked).toBe(true);
  });

  it("TC-BUG2-03 & TC-BUG2-04: coerces Basic without BYOK and quota-fetch failure (fail-closed) back to create + NB 2.1", () => {
    const { result } = renderHook(() => useStudioSettings());

    act(() => {
      result.current.setMode("upscale");
    });
    expect(result.current.mode).toBe("upscale");

    act(() => {
      result.current.setBatchQuota({
        rank: "basic",
        maxBatchSize: 2,
        quotas: { 2: { limit: 10, used: 0, remaining: 10 } },
      });
      result.current.setQuotaLoaded(true);
    });

    expect(result.current.mode).toBe("create");
    expect(result.current.model).toBe("gemini-nano-banana-2.1");
    expect(result.current.nb3Unlocked).toBe(false);

    const { result: failedRes } = renderHook(() => useStudioSettings());
    act(() => {
      failedRes.current.setMode("upscale");
    });
    expect(failedRes.current.mode).toBe("upscale");

    // Simulate /api/batch-gen-quota failure where only finally { setQuotaLoaded(true) } runs
    act(() => {
      failedRes.current.setQuotaLoaded(true);
    });
    expect(failedRes.current.mode).toBe("create");
    expect(failedRes.current.model).toBe("gemini-nano-banana-2.1");
  });

  it("TC-BUG2-05: unlocks immediately with server BYOK and preserves URL handoff during async race before demoting not_whitelisted", () => {
    // Async race: /api/batch-gen-quota returns basic BEFORE GET /api/user/byok resolves
    useByokStore.setState({
      configured: false,
      loaded: false,
      loading: true,
      fetchStatus: vi.fn().mockResolvedValue(null),
    });
    const { result } = renderHook(() => useStudioSettings());

    act(() => {
      result.current.setMode("upscale");
      result.current.setBatchQuota({
        rank: "basic",
        maxBatchSize: 2,
        quotas: { 2: { limit: 10, used: 0, remaining: 10 } },
      });
      result.current.setQuotaLoaded(true);
    });
    // Must NOT demote while byokLoaded=false
    expect(result.current.mode).toBe("upscale");

    // Server BYOK resolves configured=true
    act(() => {
      useByokStore.setState({ configured: true, loaded: true, loading: false });
    });
    expect(result.current.mode).toBe("upscale");
    expect(result.current.model).toBe("gemini-nano-banana-3");
    expect(result.current.nb3Unlocked).toBe(true);

    act(() => {
      result.current.setBatchQuota({
        rank: "not_whitelisted",
        maxBatchSize: 1,
        quotas: {},
      });
    });

    expect(result.current.mode).toBe("create");
    expect(result.current.model).toBe("gemini-nano-banana-2.1");
    expect(result.current.nb3Unlocked).toBe(false);
  });

  it("TC-PARITY: clears customDimensions on aspectRatio pick or unsupported mode and resets markupActive", () => {
    const { result } = renderHook(() => useStudioSettings());

    act(() => {
      result.current.setCustomDimensions({ width: 1200, height: 800 });
    });
    expect(result.current.customDimensions).toEqual({ width: 1200, height: 800 });

    act(() => {
      result.current.setAspectRatio("16:9");
    });
    expect(result.current.aspectRatio).toBe("16:9");
    expect(result.current.customDimensions).toBeNull();

    act(() => {
      result.current.setCustomDimensions({ width: 1600, height: 900 });
      result.current.setMode("layers");
      result.current.setLayersPreset("visual_markup_cutout");
      result.current.setMarkupActive(true);
    });
    expect(result.current.customDimensions).toBeNull();
    expect(result.current.markupActive).toBe(true);

    act(() => {
      result.current.setLayersPreset("decompose");
    });
    expect(result.current.markupActive).toBe(false);
  });

  it("TC-OU-IMG-06: exposes openUncensoredUnlocked strictly by rank (ignores BYOK) and coerces aspectRatio/searchTypes/customDimensions", () => {
    useByokStore.setState({ configured: true, loaded: true, loading: false });
    const { result } = renderHook(() => useStudioSettings());

    act(() => {
      result.current.setBatchQuota({
        rank: "basic",
        maxBatchSize: 2,
        quotas: {},
      });
      result.current.setQuotaLoaded(true);
    });
    expect(result.current.nb3Unlocked).toBe(true);
    expect(result.current.openUncensoredUnlocked).toBe(false);

    act(() => {
      result.current.setBatchQuota({
        rank: "pro",
        maxBatchSize: 4,
        quotas: {},
      });
    });
    expect(result.current.openUncensoredUnlocked).toBe(true);

    act(() => {
      result.current.setAspectRatio("4:3");
      result.current.handleToggleSearchType("web_search");
      result.current.setCustomDimensions({ width: 1200, height: 800 });
      result.current.handleModelChange("qwen-image-3-uncensored");
    });

    expect(result.current.model).toBe("qwen-image-3-uncensored");
    expect(result.current.aspectRatio).toBe("1:1");
    expect(result.current.searchTypes).toEqual([]);
    expect(result.current.customDimensions).toBeNull();
  });
});
