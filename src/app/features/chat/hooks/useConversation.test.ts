import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationFetchError, useConversation } from "./useConversation";
import { logger } from "@/lib/utils/logger";
import { toast } from "@/lib/store/toastStore";

interface SwrState {
  data: { conversations?: Array<{ id: string; title: string; createdAt: string }> } | undefined;
  error: Error | undefined;
  isLoading: boolean;
  mutate: () => Promise<void>;
}

// Stable references across renders: a fresh object per render would retrigger the [data] effect forever.
const stableMutate = vi.fn(async () => undefined);
let swrState: SwrState;

let capturedSwrKey: string | null | undefined;
let capturedSwrOptions: { shouldRetryOnError?: (err: unknown) => boolean } | undefined;

vi.mock("swr", () => ({
  default: (
    key: string | null,
    _fetcher: unknown,
    options?: { shouldRetryOnError?: (err: unknown) => boolean }
  ) => {
    capturedSwrKey = key;
    capturedSwrOptions = options;
    return swrState;
  },
}));
vi.mock("@/lib/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), withContext: () => ({ error: vi.fn() }) },
}));
vi.mock("@/lib/store/toastStore", () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
vi.mock("./useLanguage", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

const LOADED_DATA = {
  conversations: [{ id: "c1", title: "Story", createdAt: "2026-11-11T00:00:00.000Z" }],
};

describe("useConversation isLoadingConversations", () => {
  beforeEach(() => {
    swrState = { data: undefined, error: undefined, isLoading: true, mutate: stableMutate };
  });

  it("TC-15/TC-16: stays loading until the SWR data has been merged into conversations", () => {
    const log: Array<{ loading: boolean; count: number }> = [];
    const { rerender } = renderHook(() => {
      const r = useConversation();
      log.push({ loading: r.isLoadingConversations, count: r.conversations.length });
      return r;
    });
    expect(log.at(-1)).toEqual({ loading: true, count: 0 });

    swrState = { data: LOADED_DATA, error: undefined, isLoading: false, mutate: stableMutate };
    rerender();

    // TC-15: no render may report "not loading" while the merged list is still empty.
    expect(log.some((e) => !e.loading && e.count === 0)).toBe(false);
    // TC-16: after the merge effect the list is present and loading is false.
    expect(log.at(-1)).toEqual({ loading: false, count: 1 });
  });

  it("TC-17: an SWR error ends the loading state instead of getting stuck", () => {
    const { result, rerender } = renderHook(() => useConversation());
    expect(result.current.isLoadingConversations).toBe(true);
    swrState = {
      data: undefined,
      error: new Error("401"),
      isLoading: false,
      mutate: stableMutate,
    };
    rerender();
    expect(result.current.isLoadingConversations).toBe(false);
  });
});

describe("useConversationMutations error feedback & partial delete-all (TC-W2B-16 / NP-5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    swrState = {
      data: {
        conversations: [
          { id: "c1", title: "First", createdAt: "2026-11-11T00:00:00.000Z" },
          { id: "c2", title: "Second", createdAt: "2026-11-12T00:00:00.000Z" },
        ],
      },
      error: undefined,
      isLoading: false,
      mutate: stableMutate,
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("encodes conversation id and calls both logger.error and toast.error on loadConversation HTTP 500", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useConversation());
    await act(async () => {
      await result.current.loadConversation("conv+1/test");
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/conversations?id=conv%2B1%2Ftest");
    expect(logger.error).toHaveBeenCalledWith("loadConversation error:", expect.any(Error));
    expect(toast.error).toHaveBeenCalledWith("loadMessagesFailed");
  });

  it("keeps failed conversations in local state during partial deleteAllConversations and calls mutate", async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { id?: string };
      if (body.id === "c1") {
        return Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 }));
      }
      return Promise.resolve(new Response(null, { status: 500 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useConversation());
    expect(result.current.conversations.map((c) => c.id)).toEqual(["c2", "c1"]);

    await act(async () => {
      await result.current.deleteAllConversations();
    });

    expect(result.current.conversations.map((c) => c.id)).toEqual(["c2"]);
    expect(logger.error).toHaveBeenCalledWith("deleteConversation error:", expect.any(Error));
    expect(toast.error).toHaveBeenCalledWith("deleteChatFailed2");
    expect(stableMutate).toHaveBeenCalledTimes(1);
  });

  it("TC-LOAD-10: skips setActiveId and setMessages([]) when onBeforeActivate returns false, but activates when true or undefined", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              conversation: {
                id: "c-stale",
                title: "Stale Draft",
                createdAt: "2026-12-07T10:00:00.000Z",
              },
            },
          }),
          { status: 201 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              conversation: {
                id: "c-active-true",
                title: "Active True",
                createdAt: "2026-12-07T10:01:00.000Z",
              },
            },
          }),
          { status: 201 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              conversation: {
                id: "c-active-void",
                title: "Active Void",
                createdAt: "2026-12-07T10:02:00.000Z",
              },
            },
          }),
          { status: 201 }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useConversation());
    act(() => {
      result.current.setActiveId("c1");
      result.current.setMessages([{ id: "m1", role: "user", content: "Keep me" }]);
    });

    // (a) onBeforeActivate returns false -> keeps activeId="c1" & messages, still upserts & mutates
    const onReject = vi.fn(() => false);
    await act(async () => {
      await result.current.createConversation({
        model: "gemini-4-argon",
        onBeforeActivate: onReject,
      });
    });
    expect(onReject).toHaveBeenCalledWith("c-stale");
    expect(result.current.activeId).toBe("c1");
    expect(result.current.messages).toEqual([{ id: "m1", role: "user", content: "Keep me" }]);
    expect(result.current.conversations.some((c) => c.id === "c-stale")).toBe(true);
    expect(stableMutate).toHaveBeenCalledTimes(1);

    // (b) onBeforeActivate returns true -> activates & clears messages
    const onAccept = vi.fn(() => true);
    await act(async () => {
      await result.current.createConversation({
        model: "gemini-4-argon",
        onBeforeActivate: onAccept,
      });
    });
    expect(onAccept).toHaveBeenCalledWith("c-active-true");
    expect(result.current.activeId).toBe("c-active-true");
    expect(result.current.messages).toEqual([]);
    expect(result.current.conversations.some((c) => c.id === "c-active-true")).toBe(true);
    expect(stableMutate).toHaveBeenCalledTimes(2);

    // (c) onBeforeActivate returns undefined (void) -> activates & clears messages
    act(() => {
      result.current.setMessages([{ id: "m2", role: "user", content: "Clear me" }]);
    });
    const onVoid = vi.fn(() => undefined);
    await act(async () => {
      await result.current.createConversation({
        model: "gemini-4-argon",
        onBeforeActivate: onVoid,
      });
    });
    expect(onVoid).toHaveBeenCalledWith("c-active-void");
    expect(result.current.activeId).toBe("c-active-void");
    expect(result.current.messages).toEqual([]);
    expect(result.current.conversations.some((c) => c.id === "c-active-void")).toBe(true);
    expect(stableMutate).toHaveBeenCalledTimes(3);
  });

  it("resolves deleteConversation before pending mutate(), handles HTTP 500, and logs warn if background mutate() rejects", async () => {
    let resolveMutate!: () => void;
    let rejectMutate!: (err: Error) => void;
    const deferredMutate = vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          resolveMutate = resolve;
          rejectMutate = reject;
        })
    );

    swrState = {
      data: {
        conversations: [
          { id: "c1", title: "First", createdAt: "2026-11-11T00:00:00.000Z" },
          { id: "c2", title: "Second", createdAt: "2026-11-12T00:00:00.000Z" },
        ],
      },
      error: undefined,
      isLoading: false,
      mutate: deferredMutate,
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useConversation());
    act(() => {
      result.current.setActiveId("c1");
      result.current.setMessages([{ id: "m1", role: "user", content: "Hello" }]);
    });

    // 1. Success resolves BEFORE deferredMutate settles
    let deleted!: boolean;
    await act(async () => {
      deleted = await result.current.deleteConversation("c1");
    });
    expect(deleted).toBe(true);
    expect(result.current.conversations.map((c) => c.id)).toEqual(["c2"]);
    expect(result.current.activeId).toBeNull();
    expect(result.current.messages).toEqual([]);
    expect(toast.success).toHaveBeenCalledWith("deleteChatSuccess");
    expect(deferredMutate).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveMutate();
      await Promise.resolve();
    });

    // 2. HTTP 500 keeps local state, shows error toast, and skips mutate()
    let failedDelete!: boolean;
    await act(async () => {
      failedDelete = await result.current.deleteConversation("c2");
    });
    expect(failedDelete).toBe(false);
    expect(result.current.conversations.map((c) => c.id)).toEqual(["c2"]);
    expect(toast.error).toHaveBeenCalledWith("deleteChatFailed2");
    expect(deferredMutate).toHaveBeenCalledTimes(1);

    // 3. Background mutate() rejection logs warn without throwing
    let deletedWithBadMutate!: boolean;
    await act(async () => {
      deletedWithBadMutate = await result.current.deleteConversation("c2");
    });
    expect(deletedWithBadMutate).toBe(true);
    await act(async () => {
      rejectMutate(new Error("swr failed"));
      await Promise.resolve();
    });
    expect(logger.warn).toHaveBeenCalledWith(
      "Background conversation list revalidation failed after delete:",
      expect.any(Error)
    );
  });

  it("D1-F01: disables SWR fetch when enabled=false and disables auto-retry on 401/403", () => {
    renderHook(() => useConversation(false));
    expect(capturedSwrKey).toBeNull();

    renderHook(() => useConversation(true));
    expect(capturedSwrKey).toBe("/api/conversations");
    expect(
      capturedSwrOptions?.shouldRetryOnError?.(new ConversationFetchError("denied", 403))
    ).toBe(false);
    expect(
      capturedSwrOptions?.shouldRetryOnError?.(new ConversationFetchError("unauth", 401))
    ).toBe(false);
    expect(
      capturedSwrOptions?.shouldRetryOnError?.(new ConversationFetchError("server", 500))
    ).toBe(true);
  });

  it("D10-F06: evicts and tombstones project conversations when lastDeletedProject fires so mergeConversations cannot resurrect them", async () => {
    const { useProjectStore } = await import("@/lib/store/projectStore");
    swrState = {
      data: {
        conversations: [
          {
            id: "cp-1",
            title: "In Project",
            projectId: "proj-gone",
            createdAt: "2026-11-11T00:00:00.000Z",
          } as { id: string; title: string; createdAt: string },
          {
            id: "cp-keep",
            title: "Personal",
            createdAt: "2026-11-12T00:00:00.000Z",
          },
        ],
      },
      error: undefined,
      isLoading: false,
      mutate: stableMutate,
    };

    const { result, rerender } = renderHook(() => useConversation());
    act(() => {
      result.current.setActiveId("cp-1");
      result.current.setMessages([{ id: "m1", role: "user", content: "Old" }]);
    });

    act(() => {
      useProjectStore.setState({
        lastDeletedProject: { id: "proj-gone", nonce: 7 },
      });
    });

    expect(result.current.conversations.map((c) => c.id)).toEqual(["cp-keep"]);
    expect(result.current.activeId).toBeNull();
    expect(result.current.messages).toEqual([]);
    expect(stableMutate).toHaveBeenCalled();

    // Simulate stale SWR response still containing cp-1 -> must stay tombstoned
    swrState = {
      ...swrState,
      data: {
        conversations: [
          {
            id: "cp-1",
            title: "In Project",
            projectId: "proj-gone",
            createdAt: "2026-11-11T00:00:00.000Z",
          } as { id: string; title: string; createdAt: string },
          {
            id: "cp-keep",
            title: "Personal",
            createdAt: "2026-11-12T00:00:00.000Z",
          },
        ],
      },
    };
    rerender();
    expect(result.current.conversations.map((c) => c.id)).toEqual(["cp-keep"]);
  });
});
