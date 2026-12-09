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
});
