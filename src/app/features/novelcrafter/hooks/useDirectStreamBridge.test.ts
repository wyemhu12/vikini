// /app/features/novelcrafter/hooks/useDirectStreamBridge.test.ts
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { useDirectStreamBridge } from "./useDirectStreamBridge";

describe("useDirectStreamBridge (TC-P3-05)", () => {
  it("routes direct prose & rewrite streams into inlineDiffHandlers when editor is active, skips openings_3, and clears state on story switch", () => {
    const state = createDefaultStoryState("Chương 1");
    state.chapters[0].content = "Đoạn mở đầu của tác giả.";
    const latestStateRef = {
      current: { ownerStoryId: "story-1", state },
    };

    const startDiffSession = vi.fn();
    const appendStreamFullContent = vi.fn();
    const finishStreamSession = vi.fn();
    const applyDirectStoryState = vi.fn();

    const { result, rerender } = renderHook(
      ({ storyId }: { storyId: string | null }) =>
        useDirectStreamBridge({
          selectedConversationId: storyId,
          latestStateRef,
          applyDirectStoryState,
          updateChapterFeedbackItems: vi.fn(),
          inlineDiffHandlers: {
            isEditorActive: () => true,
            startDiffSession,
            appendStreamFullContent,
            finishStreamSession,
          },
        }),
      { initialProps: { storyId: "story-1" } }
    );

    // Non-direct-prose target (openings_3) does not open direct or inline session
    act(() => {
      result.current.handleStreamStarted({
        storyId: "story-1",
        params: { feature: "write", writeMode: "openings_3" },
      });
    });
    expect(result.current.isDirectStreamingToChapter).toBe(false);
    expect(startDiffSession).not.toHaveBeenCalled();

    // Direct prose stream routes into inlineDiffHandlers when editor active
    act(() => {
      result.current.handleStreamStarted({
        storyId: "story-1",
        params: { feature: "write", writeMode: "auto", inlineTarget: { kind: "write" } },
      });
      result.current.handleStreamTerminated({
        storyId: "story-1",
        reason: "completed",
        fullContent: "Đoạn nối tiếp.",
        fullThinking: "",
        resolvedModel: "gemini-2.5-flash",
        resolvedGemName: null,
        resolvedPersonaName: null,
        params: { feature: "write", writeMode: "auto" },
      });
    });

    expect(startDiffSession).toHaveBeenCalledWith(
      expect.objectContaining({ chapterId: state.activeChapterId, kind: "write" })
    );
    expect(finishStreamSession).toHaveBeenCalledWith(
      state.activeChapterId,
      "completed",
      "Đoạn nối tiếp."
    );
    expect(applyDirectStoryState).not.toHaveBeenCalled();

    // Switching story clears active direct streaming state
    act(() => {
      result.current.handleStreamStarted({
        storyId: "story-1",
        params: { feature: "bible", bibleTarget: "draft" },
      });
    });
    expect(result.current.isDirectStreamingToChapter).toBe(true);
    rerender({ storyId: "story-2" });
    expect(result.current.isDirectStreamingToChapter).toBe(false);
  });

  it("TC-A2-05 & NP-05: rejects EN and VI model refusals on inline diff stream instead of inserting into manuscript", () => {
    const state = createDefaultStoryState("Chương 1");
    const latestStateRef = { current: { ownerStoryId: "story-1", state } };
    const startDiffSession = vi.fn();
    const finishStreamSession = vi.fn();
    const applyDirectStoryState = vi.fn();

    const { result } = renderHook(() =>
      useDirectStreamBridge({
        selectedConversationId: "story-1",
        latestStateRef,
        applyDirectStoryState,
        updateChapterFeedbackItems: vi.fn(),
        inlineDiffHandlers: {
          isEditorActive: () => true,
          startDiffSession,
          appendStreamFullContent: vi.fn(),
          finishStreamSession,
        },
      })
    );

    for (const refusal of [
      "I'm sorry, but I cannot fulfill this request.",
      "Xin lỗi, tôi không thể viết nội dung này.",
    ]) {
      finishStreamSession.mockClear();
      act(() => {
        result.current.handleStreamStarted({
          storyId: "story-1",
          params: { feature: "write", writeMode: "auto", inlineTarget: { kind: "write" } },
        });
      });
      let terminatedResult: { handledRefusal?: boolean } | void = undefined;
      act(() => {
        terminatedResult = result.current.handleStreamTerminated({
          storyId: "story-1",
          reason: "completed",
          fullContent: refusal,
          fullThinking: "",
          resolvedModel: "gemini-2.5-flash",
          resolvedGemName: null,
          resolvedPersonaName: null,
          params: { feature: "write", writeMode: "auto" },
        });
      });
      expect(terminatedResult).toEqual({ handledRefusal: true });
      expect(finishStreamSession).toHaveBeenCalledWith(state.activeChapterId, "error", "");
    }
  });
});
