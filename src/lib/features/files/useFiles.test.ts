import { renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFiles } from "./useFiles";

function createWrapper() {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(
      SWRConfig,
      { value: { provider: () => new Map(), dedupingInterval: 0 } },
      children
    );
  };
}

describe("useFiles (D5-F06)", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("skips fetching when conversationId is null", () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { result } = renderHook(() => useFiles(null), { wrapper: createWrapper() });
    expect(result.current.files).toEqual([]);
    expect(result.current.fileCount).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("unwraps { data: { files } }, { files }, { data: [] }, plain arrays, and returns [] on non-ok response", async () => {
    const sample = [{ id: "f1", filename: "a.txt" }];
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: { files: sample } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ files: sample }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: sample }) })
      .mockResolvedValueOnce({ ok: true, json: async () => sample })
      .mockResolvedValueOnce({ ok: false, status: 500 }) as unknown as typeof fetch;

    for (let i = 0; i < 4; i++) {
      const { result } = renderHook(() => useFiles(`conv-${i}`), { wrapper: createWrapper() });
      await waitFor(() => expect(result.current.fileCount).toBe(1));
      expect(result.current.files[0]?.id).toBe("f1");
    }

    const { result: failed } = renderHook(() => useFiles("conv-fail"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(failed.current.isLoading).toBe(false));
    expect(failed.current.files).toEqual([]);
  });
});
