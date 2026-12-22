// /app/features/novelcrafter/hooks/useNovelcrafterCatalog.test.ts
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNovelcrafterCatalog } from "./useNovelcrafterCatalog";

vi.mock("../../gems/stores/useGemStore", () => ({
  useGemStore: (selector: (s: { isOpen: boolean }) => boolean) => selector({ isOpen: false }),
}));
vi.mock("../../personas/stores/usePersonaStore", () => ({
  usePersonaStore: (selector: (s: { isOpen: boolean }) => boolean) => selector({ isOpen: false }),
}));

describe("useNovelcrafterCatalog (TC-W2-13)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("aborts in-flight catalog fetches and cancels pending retry timers on unmount", async () => {
    const signals: AbortSignal[] = [];
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      return Promise.resolve({ ok: false, status: 503, json: async () => ({}) });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = renderHook(() => useNovelcrafterCatalog(true));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(signals.every((s) => !s.aborted)).toBe(true);

    unmount();
    expect(signals.every((s) => s.aborted)).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(5_000);
      await Promise.resolve();
    });
    // Retry must NOT fire after unmount
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
