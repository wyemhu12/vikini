import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { vi as viDict } from "@/lib/utils/translations/vi";
import { useChapterQuickCheck } from "./useChapterQuickCheck";

const mockToastError = vi.fn();

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: vi.fn(),
  },
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) => (viDict as Record<string, string>)[key] ?? key,
  }),
}));

function makeMockResult(latencyMs = 180) {
  return {
    overallReadiness: "ready" as const,
    hasStoryBible: true,
    latencyMs,
    evaluatedAt: 1700000000000,
    checks: {
      codexConsistency: { type: "noul" as const, probability: 0.9, confidence: 0.9 },
      povConsistency: { type: "noul" as const, probability: 0.88, confidence: 0.88 },
      settingContinuity: { type: "noul" as const, probability: 0.92, confidence: 0.92 },
      pacingTension: { type: "score" as const, score: 2.6, maxScore: 3 as const, confidence: 0.8 },
      dialogueClarity: {
        type: "score" as const,
        score: 2.5,
        maxScore: 3 as const,
        confidence: 0.8,
      },
      editReadiness: { type: "score" as const, score: 2.7, maxScore: 3 as const, confidence: 0.85 },
    },
  };
}

describe("useChapterQuickCheck", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("TC-NC-05: calls ensureStoryConversation on unsaved draft story and stores quick check result", async () => {
    const state = createDefaultStoryState();
    const chapter = {
      ...state.chapters[0],
      content:
        "Linh stepped onto the quiet pier as the harbor mist rolled across the wooden planks.",
    };
    const ensureStoryConversation = vi
      .fn()
      .mockResolvedValue("550e8400-e29b-41d4-a716-446655440000");

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: makeMockResult(205) }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useChapterQuickCheck({
        selectedConversationId: null,
        ensureStoryConversation,
        activeChapter: chapter,
        storyBible: state.storyBible,
      })
    );

    expect(result.current.canRun).toBe(true);
    await act(async () => {
      await result.current.runQuickCheck();
    });

    expect(ensureStoryConversation).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.result?.latencyMs).toBe(205);
    expect(result.current.error).toBeNull();
  });

  it("TC-NC-05: aborts previous in-flight request via AbortController and ignores stale responses on rapid re-run or chapter switch", async () => {
    const state = createDefaultStoryState();
    const ch1 = {
      ...state.chapters[0],
      id: "ch-1",
      content: "Chapter one prose long enough to pass the minimum character requirement easily.",
    };
    const ch2 = {
      ...state.chapters[0],
      id: "ch-2",
      content: "Chapter two prose long enough to pass the minimum character requirement easily.",
    };

    const capturedSignals: AbortSignal[] = [];
    let resolveFirst!: (val: unknown) => void;

    const fetchMock = vi
      .fn()
      .mockImplementationOnce((_url: string, init?: { signal?: AbortSignal }) => {
        if (init?.signal) capturedSignals.push(init.signal);
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      })
      .mockImplementationOnce((_url: string, init?: { signal?: AbortSignal }) => {
        if (init?.signal) capturedSignals.push(init.signal);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: makeMockResult(145) }),
        });
      });
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ chapter }) =>
        useChapterQuickCheck({
          selectedConversationId: "550e8400-e29b-41d4-a716-446655440000",
          ensureStoryConversation: vi.fn(),
          activeChapter: chapter,
          storyBible: state.storyBible,
        }),
      { initialProps: { chapter: ch1 } }
    );

    let firstPromise!: Promise<void>;
    act(() => {
      firstPromise = result.current.runQuickCheck();
    });

    await act(async () => {
      await result.current.runQuickCheck();
    });

    expect(capturedSignals[0]?.aborted).toBe(true);
    expect(result.current.result?.latencyMs).toBe(145);

    // Late resolution of first call must NOT overwrite second result
    resolveFirst({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: makeMockResult(999) }),
    });
    await act(async () => {
      await firstPromise;
    });
    expect(result.current.result?.latencyMs).toBe(145);

    // Switching chapter clears previous result cleanly
    rerender({ chapter: ch2 });
    expect(result.current.result).toBeNull();
  });

  it("NP-10: surfaces toast.error and inline error message on HTTP 503 or network error", async () => {
    const state = createDefaultStoryState();
    const chapter = {
      ...state.chapters[0],
      content: "Enough prose content here to satisfy the minimum 50 character quick-check rule.",
    };

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 503 })
        .mockRejectedValueOnce(new Error("Network down"))
    );

    const { result } = renderHook(() =>
      useChapterQuickCheck({
        selectedConversationId: "550e8400-e29b-41d4-a716-446655440000",
        ensureStoryConversation: vi.fn(),
        activeChapter: chapter,
        storyBible: state.storyBible,
      })
    );

    await act(async () => {
      await result.current.runQuickCheck();
    });
    expect(result.current.error).toBe(viDict.novelcrafterQuickCheckErrorUnavailable);
    expect(mockToastError).toHaveBeenCalledWith(viDict.novelcrafterQuickCheckErrorUnavailable);

    await act(async () => {
      await result.current.runQuickCheck();
    });
    expect(result.current.error).toBe(viDict.novelcrafterQuickCheckErrorGeneric);
    expect(mockToastError).toHaveBeenCalledWith(viDict.novelcrafterQuickCheckErrorGeneric);
  });

  it("TC-W3-09 (A2-14): resets stale result when switching Story A (ch-1) to Story B (ch-1), while preserving self-promoted draft null -> createdConvId", async () => {
    const state = createDefaultStoryState();
    const ch1 = {
      ...state.chapters[0],
      id: "ch-1",
      content: "Enough prose content here to satisfy the minimum 50 character quick-check rule.",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: makeMockResult(333) }),
      })
    );

    const { result, rerender } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChapterQuickCheck({
          selectedConversationId: convId,
          ensureStoryConversation: vi.fn().mockResolvedValue("conv-draft-new"),
          activeChapter: ch1,
          storyBible: state.storyBible,
        }),
      { initialProps: { convId: null as string | null } }
    );

    // 1. Draft story promotion (null -> conv-draft-new) preserves self-created quick-check result
    await act(async () => {
      await result.current.runQuickCheck();
    });
    expect(result.current.result?.latencyMs).toBe(333);

    rerender({ convId: "conv-draft-new" });
    expect(result.current.result?.latencyMs).toBe(333);

    // 2. Switching to Story B even with identical chapterId ("ch-1") MUST reset result cleanly
    rerender({ convId: "conv-story-B" });
    expect(result.current.result).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("TC-M1-01: aborts in-flight draft quick-check when switching to conv-B while ensureStoryConversation is pending", async () => {
    const state = createDefaultStoryState();
    const ch1 = {
      ...state.chapters[0],
      id: "ch-1",
      content: "Enough prose content here to satisfy the minimum 50 character quick-check rule.",
    };

    let resolveEnsure!: (val: string | null) => void;
    const ensureStoryConversation = vi.fn(
      () =>
        new Promise<string | null>((resolve) => {
          resolveEnsure = resolve;
        })
    );
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChapterQuickCheck({
          selectedConversationId: convId,
          ensureStoryConversation,
          activeChapter: ch1,
          storyBible: state.storyBible,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let pendingRun!: Promise<void>;
    act(() => {
      pendingRun = result.current.runQuickCheck();
    });
    expect(result.current.isLoading).toBe(true);

    rerender({ convId: "conv-B" });

    await act(async () => {
      resolveEnsure("conv-draft-A");
      await pendingRun;
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.result).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it("TC-M1-02 (NP): suppresses draft error/toast when ensureStoryConversation returns null or rejects after switching to conv-B", async () => {
    const state = createDefaultStoryState();
    const ch1 = {
      ...state.chapters[0],
      id: "ch-1",
      content: "Enough prose content here to satisfy the minimum 50 character quick-check rule.",
    };
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    // Case 1: resolves null after switching to conv-B
    let resolveNull!: (val: string | null) => void;
    const hook1 = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChapterQuickCheck({
          selectedConversationId: convId,
          ensureStoryConversation: () =>
            new Promise<string | null>((resolve) => {
              resolveNull = resolve;
            }),
          activeChapter: ch1,
          storyBible: state.storyBible,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let p1!: Promise<void>;
    act(() => {
      p1 = hook1.result.current.runQuickCheck();
    });
    hook1.rerender({ convId: "conv-B" });
    await act(async () => {
      resolveNull(null);
      await p1;
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(hook1.result.current.result).toBeNull();
    expect(hook1.result.current.error).toBeNull();
    expect(hook1.result.current.isLoading).toBe(false);
    expect(mockToastError).not.toHaveBeenCalled();

    // Case 2: rejects after switching to conv-B
    let rejectEnsure!: (err: unknown) => void;
    const hook2 = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChapterQuickCheck({
          selectedConversationId: convId,
          ensureStoryConversation: () =>
            new Promise<string | null>((_resolve, reject) => {
              rejectEnsure = reject;
            }),
          activeChapter: ch1,
          storyBible: state.storyBible,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let p2!: Promise<void>;
    act(() => {
      p2 = hook2.result.current.runQuickCheck();
    });
    hook2.rerender({ convId: "conv-B" });
    await act(async () => {
      rejectEnsure(new Error("Create failed"));
      await p2;
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(hook2.result.current.result).toBeNull();
    expect(hook2.result.current.error).toBeNull();
    expect(hook2.result.current.isLoading).toBe(false);
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it("TC-M1-03: preserves real self-promotion when selectedConversationId updates to created draft ID while awaiting", async () => {
    const state = createDefaultStoryState();
    const ch1 = {
      ...state.chapters[0],
      id: "ch-1",
      content: "Enough prose content here to satisfy the minimum 50 character quick-check rule.",
    };

    let resolveEnsure!: (val: string | null) => void;
    const ensureStoryConversation = vi.fn(
      () =>
        new Promise<string | null>((resolve) => {
          resolveEnsure = resolve;
        })
    );
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: makeMockResult(222) }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChapterQuickCheck({
          selectedConversationId: convId,
          ensureStoryConversation,
          activeChapter: ch1,
          storyBible: state.storyBible,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let pendingRun!: Promise<void>;
    act(() => {
      pendingRun = result.current.runQuickCheck();
    });

    rerender({ convId: "conv-draft-new" });

    await act(async () => {
      resolveEnsure("conv-draft-new");
      await pendingRun;
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.conversationId).toBe("conv-draft-new");
    expect(result.current.result?.latencyMs).toBe(222);
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it("TC-M1-04 (NP): resets completed draft result if next selectedConversationId switches to a different conv-story-B", async () => {
    const state = createDefaultStoryState();
    const ch1 = {
      ...state.chapters[0],
      id: "ch-1",
      content: "Enough prose content here to satisfy the minimum 50 character quick-check rule.",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: makeMockResult(444) }),
      })
    );

    const { result, rerender } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChapterQuickCheck({
          selectedConversationId: convId,
          ensureStoryConversation: vi.fn().mockResolvedValue("conv-draft-new"),
          activeChapter: ch1,
          storyBible: state.storyBible,
        }),
      { initialProps: { convId: null as string | null } }
    );

    await act(async () => {
      await result.current.runQuickCheck();
    });
    expect(result.current.result?.latencyMs).toBe(444);

    // Next convId is conv-story-B instead of conv-draft-new -> must reset
    rerender({ convId: "conv-story-B" });
    expect(result.current.result).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("TC-M1-05 (NP): clears draft error when switching from rejected draft (null, ch-1) to conv-B (ch-1)", async () => {
    const state = createDefaultStoryState();
    const ch1 = {
      ...state.chapters[0],
      id: "ch-1",
      content: "Enough prose content here to satisfy the minimum 50 character quick-check rule.",
    };

    const { result, rerender } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChapterQuickCheck({
          selectedConversationId: convId,
          ensureStoryConversation: vi.fn().mockRejectedValueOnce(new Error("Create failed")),
          activeChapter: ch1,
          storyBible: state.storyBible,
        }),
      { initialProps: { convId: null as string | null } }
    );

    await act(async () => {
      await result.current.runQuickCheck();
    });
    expect(result.current.error).toBe(viDict.novelcrafterQuickCheckErrorGeneric);
    expect(mockToastError).toHaveBeenCalledTimes(1);

    rerender({ convId: "conv-B" });
    expect(result.current.error).toBeNull();
    expect(result.current.result).toBeNull();
  });

  it("TC-M1-06 (NP): settling cancelled reqId=1 on draft does not clear pendingDraftPromotionRef for active reqId=2", async () => {
    const state = createDefaultStoryState();
    const ch1 = {
      ...state.chapters[0],
      id: "ch-1",
      content: "Enough prose content here to satisfy the minimum 50 character quick-check rule.",
    };

    let resolveEnsure1!: (val: string | null) => void;
    let resolveEnsure2!: (val: string | null) => void;
    const ensureStoryConversation = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<string | null>((resolve) => {
            resolveEnsure1 = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<string | null>((resolve) => {
            resolveEnsure2 = resolve;
          })
      );

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: makeMockResult(255) }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ convId }: { convId: string | null }) =>
        useChapterQuickCheck({
          selectedConversationId: convId,
          ensureStoryConversation,
          activeChapter: ch1,
          storyBible: state.storyBible,
        }),
      { initialProps: { convId: null as string | null } }
    );

    let run1!: Promise<void>;
    let run2!: Promise<void>;
    act(() => {
      run1 = result.current.runQuickCheck();
      run2 = result.current.runQuickCheck();
    });

    // reqId=1 settles first while reqId=2 is awaiting ensure2
    await act(async () => {
      resolveEnsure1("conv-1");
      await run1;
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // Self-promotion of reqId=2 occurs before ensure2 resolves
    rerender({ convId: "conv-2" });

    await act(async () => {
      resolveEnsure2("conv-2");
      await run2;
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.conversationId).toBe("conv-2");
    expect(result.current.result?.latencyMs).toBe(255);
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it("TC-W1-04 (Loại C): does not call getFreshChapterProse() during render, and flushes inside runQuickCheck()", async () => {
    const state = createDefaultStoryState();
    const ch1 = {
      ...state.chapters[0],
      id: "ch-1",
      content: "Short",
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: makeMockResult(190) }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const getFreshChapterProse = vi.fn(
      () =>
        "Freshly flushed editor prose that easily exceeds the fifty character minimum requirement."
    );

    const { result } = renderHook(() =>
      useChapterQuickCheck({
        selectedConversationId: "conv-1",
        ensureStoryConversation: vi.fn(),
        activeChapter: ch1,
        storyBible: state.storyBible,
        selectedModel: "gemini-4-hydrogen",
        getFreshChapterProse,
      })
    );

    expect(getFreshChapterProse).not.toHaveBeenCalled();
    expect(result.current.canRun).toBe(false);
    await act(async () => {
      await result.current.runQuickCheck();
    });
    expect(getFreshChapterProse).toHaveBeenCalledTimes(1);
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(firstBody.chapterContent).toContain("Freshly flushed editor prose");
    expect(firstBody.model).toBe("gemini-4-hydrogen");

    act(() => {
      result.current.setModelSelection("gemini-decision-1");
    });
    await act(async () => {
      await result.current.runQuickCheck();
    });
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(secondBody.model).toBe("gemini-decision-1");
  });

  it("runs multi-chapter batch sequentially, skips short chapters, isolates errors, preserves batch on chapter jump, stops mid-batch and stops on HTTP 429", async () => {
    const state = createDefaultStoryState();
    const longText = (label: string) =>
      `${label}: Enough prose content here to satisfy the minimum fifty character requirement.`;
    const ch1 = { ...state.chapters[0], id: "ch-1", title: "Ch 1", content: longText("One") };
    const ch2 = { ...state.chapters[0], id: "ch-2", title: "Ch 2", content: "Too short" };
    const ch3 = { ...state.chapters[0], id: "ch-3", title: "Ch 3", content: longText("Three") };
    const ch4 = { ...state.chapters[0], id: "ch-4", title: "Ch 4", content: longText("Four") };
    const chapters = [ch1, ch2, ch3, ch4];

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: makeMockResult(111) }),
      })
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: makeMockResult(333) }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ active }) =>
        useChapterQuickCheck({
          selectedConversationId: "conv-1",
          ensureStoryConversation: vi.fn(),
          activeChapter: active,
          chapters,
          storyBible: state.storyBible,
        }),
      { initialProps: { active: ch1 } }
    );

    act(() => {
      result.current.setScope("all");
      result.current.setModelSelection("gemini-decision-1");
    });

    await act(async () => {
      await result.current.runQuickCheck();
    });

    expect(result.current.batchEntries).toHaveLength(4);
    expect(result.current.batchEntries[0]?.status).toBe("done");
    expect(result.current.batchEntries[1]?.status).toBe("skipped_short");
    expect(result.current.batchEntries[2]?.status).toBe("error");
    expect(result.current.batchEntries[3]?.status).toBe("done");

    // Jumping to another chapter within the same story preserves batch scoreboard
    rerender({ active: ch3 });
    expect(result.current.batchEntries).toHaveLength(4);

    // HTTP 429 stops remaining chapters while preserving completed entries
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: makeMockResult(101) }),
        })
        .mockResolvedValueOnce({ ok: false, status: 429 })
    );
    await act(async () => {
      await result.current.runQuickCheck();
    });
    expect(result.current.batchEntries[0]?.status).toBe("done");
    expect(result.current.batchEntries[2]?.status).toBe("stopped");
    expect(result.current.batchEntries[3]?.status).toBe("stopped");

    // Mid-batch Stop preserves completed entries and marks pending/running stopped
    let resolveFirst!: (v: unknown) => void;
    let resolveSecond!: (v: unknown) => void;
    let notifySecondStarted!: () => void;
    const secondStarted = new Promise<void>((resolve) => {
      notifySecondStarted = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            })
        )
        .mockImplementationOnce(() => {
          notifySecondStarted();
          return new Promise((resolve) => {
            resolveSecond = resolve;
          });
        })
    );
    let batchPromise!: Promise<void>;
    act(() => {
      batchPromise = result.current.runQuickCheck();
    });
    await act(async () => {
      resolveFirst({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: makeMockResult(120) }),
      });
      await secondStarted;
    });
    act(() => {
      result.current.stopQuickCheck();
    });
    await act(async () => {
      resolveSecond({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: makeMockResult(222) }),
      });
      await batchPromise;
    });
    expect(result.current.batchEntries[0]?.status).toBe("done");
    expect(result.current.batchEntries[2]?.status).toBe("stopped");
    expect(result.current.batchEntries[3]?.status).toBe("stopped");
  });
});
