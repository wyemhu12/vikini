import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { useChapterEditorController } from "./useChapterEditorController";
import type {
  NovelcrafterChapter,
  NovelcrafterFeedbackItem,
} from "@/lib/features/novelcrafter/types";

function makeChapter(id: string, content: string): NovelcrafterChapter {
  return {
    id,
    title: `Chapter ${id}`,
    scenes: "",
    extraInstructions: "",
    content,
    feedbackItems: [],
    updatedAt: 0,
  };
}

describe("useChapterEditorController draft preservation (TC-6E-05)", () => {
  it("preserves quickEdit state when chapterContent changes within the same chapterId, and resets when chapterId changes", () => {
    const feedbackPane = {
      isOpen: false,
      open: vi.fn(),
      close: vi.fn(),
      toggle: vi.fn(),
    };

    const { result, rerender } = renderHook(
      ({ chapter }) =>
        useChapterEditorController({
          chapter,
          selection: { start: 0, end: 5, pmFrom: 1, pmTo: 6, text: "Hello" },
          onSelectionChange: vi.fn(),
          isStreaming: false,
          onTriggerStream: vi.fn().mockResolvedValue(undefined),
          onUpdateChapter: vi.fn(),
          onUpdateFeedbackItems: vi.fn(),
          feedbackPane,
        }),
      { initialProps: { chapter: makeChapter("ch-1", "") } }
    );

    expect(result.current.beatsOpen).toBe(true);

    act(() => {
      result.current.quickEdit.onToggle();
      result.current.quickEdit.onChangePrompt("Make dialogue sharper");
    });

    expect(result.current.quickEdit.open).toBe(true);
    expect(result.current.quickEdit.prompt).toBe("Make dialogue sharper");

    // Same chapterId, updated content -> must NOT reset quickEditOpen or quickEditPrompt
    rerender({ chapter: makeChapter("ch-1", "Hello world, updated manuscript!") });
    expect(result.current.quickEdit.open).toBe(true);
    expect(result.current.quickEdit.prompt).toBe("Make dialogue sharper");

    // Different chapterId with non-empty content -> resets quickEdit and sets beatsOpen=false
    rerender({ chapter: makeChapter("ch-2", "Non-empty second chapter") });
    expect(result.current.quickEdit.open).toBe(false);
    expect(result.current.quickEdit.prompt).toBe("");
    expect(result.current.beatsOpen).toBe(false);
  });

  it("TC-P1-12: opens History Pane for Rewrite/Describe/Expand/Brainstorm/openings_3 and NOT for Auto Write", () => {
    const feedbackPane = {
      isOpen: false,
      open: vi.fn(),
      close: vi.fn(),
      toggle: vi.fn(),
    };
    const onOpenHistoryPane = vi.fn();
    const onTriggerStream = vi.fn().mockResolvedValue(undefined);

    const { result } = renderHook(() =>
      useChapterEditorController({
        chapter: makeChapter("ch-1", "Existing prose"),
        selection: { start: 0, end: 8, pmFrom: 1, pmTo: 9, text: "Existing" },
        onSelectionChange: vi.fn(),
        isStreaming: false,
        onTriggerStream,
        onUpdateChapter: vi.fn(),
        onUpdateFeedbackItems: vi.fn(),
        feedbackPane,
        onOpenHistoryPane,
      })
    );

    act(() => {
      result.current.toolbarProps.onRunWrite({ mode: "auto", subLabel: "Auto" });
    });
    expect(onOpenHistoryPane).not.toHaveBeenCalled();

    act(() => {
      result.current.toolbarProps.onRunWrite({ mode: "openings_3", subLabel: "Openings" });
    });
    expect(onOpenHistoryPane).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.handleRunRewrite("rephrase", "Rephrase");
      result.current.handleRunExpand("describe", "Describe");
      result.current.handleRunExpand("expand", "Expand");
      result.current.toolbarProps.onRunBrainstorm("plot_twists", "Twists");
    });
    expect(onOpenHistoryPane).toHaveBeenCalledTimes(5);
  });

  it("opens History Pane for cross_chapter feedback on empty chapter and clears selectedText when ignoreSelection is true", () => {
    const feedbackPane = {
      isOpen: false,
      open: vi.fn(),
      close: vi.fn(),
      toggle: vi.fn(),
    };
    const onOpenHistoryPane = vi.fn();
    const onTriggerStream = vi.fn().mockResolvedValue(undefined);

    const { result } = renderHook(() =>
      useChapterEditorController({
        chapter: makeChapter("ch-empty", ""),
        selection: { start: 0, end: 5, pmFrom: 1, pmTo: 6, text: "Stale" },
        onSelectionChange: vi.fn(),
        isStreaming: false,
        onTriggerStream,
        onUpdateChapter: vi.fn(),
        onUpdateFeedbackItems: vi.fn(),
        feedbackPane,
        onOpenHistoryPane,
      })
    );

    const summaries = [
      { chapterId: "ch-1", chapterIndex: 1, title: "Ch 1", summary: "Summary 1" },
      { chapterId: "ch-2", chapterIndex: 2, title: "Ch 2", summary: "Summary 2" },
    ];
    act(() => {
      result.current.toolbarProps.onRunFeedback({
        mode: "cross_chapter",
        criteria: [],
        subLabel: "Cross-chapter",
        crossChapterSummaries: summaries,
      });
    });
    expect(onOpenHistoryPane).toHaveBeenCalledTimes(1);
    expect(onTriggerStream).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: "feedback",
        feedbackMode: "cross_chapter",
        selectedText: "",
        crossChapterSummaries: summaries,
      })
    );

    onTriggerStream.mockClear();
    act(() => {
      result.current.toolbarProps.onRunFeedback({
        mode: "developmental",
        criteria: [],
        subLabel: "Dev feedback",
        ignoreSelection: true,
        chapterProseOverride: "Target chapter prose",
      });
    });
    expect(onTriggerStream).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: "feedback",
        feedbackMode: "developmental",
        selectedText: "",
        chapterProseOverride: "Target chapter prose",
      })
    );
  });

  it("TC-W2-13: handleRateFeedback(itemId, undefined) removes the rating property", () => {
    const feedbackPane = {
      isOpen: false,
      open: vi.fn(),
      close: vi.fn(),
      toggle: vi.fn(),
    };
    let items: NovelcrafterFeedbackItem[] = [
      {
        id: "fb-1",
        category: "pacing",
        quote: "Quote",
        comment: "Comment",
        suggestion: "Suggestion",
        status: "open",
        rating: "up",
        createdAt: 1000,
      },
    ];
    const onUpdateFeedbackItems = vi.fn(
      (
        _chId: string,
        updater: (prev: NovelcrafterFeedbackItem[]) => NovelcrafterFeedbackItem[]
      ) => {
        items = updater(items);
      }
    );

    const { result } = renderHook(() =>
      useChapterEditorController({
        chapter: { ...makeChapter("ch-1", "Prose"), feedbackItems: items },
        selection: null,
        onSelectionChange: vi.fn(),
        isStreaming: false,
        onTriggerStream: vi.fn().mockResolvedValue(undefined),
        onUpdateChapter: vi.fn(),
        onUpdateFeedbackItems,
        feedbackPane,
      })
    );

    act(() => {
      result.current.handleRateFeedback("fb-1", undefined);
    });
    expect("rating" in items[0]).toBe(false);
    expect(items[0].rating).toBeUndefined();
  });
});
