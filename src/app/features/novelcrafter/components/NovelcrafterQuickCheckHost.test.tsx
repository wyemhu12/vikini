import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { vi as viDict } from "@/lib/utils/translations/vi";
import NovelcrafterQuickCheckHost from "./NovelcrafterQuickCheckHost";

const mockRunQuickCheck = vi.fn();
const mockStopQuickCheck = vi.fn();

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) => (viDict as Record<string, string>)[key] ?? key,
  }),
}));

vi.mock("../hooks/useChapterQuickCheck", () => ({
  useChapterQuickCheck: () => ({
    canRun: true,
    isLoading: false,
    result: null,
    error: null,
    checkedChapterId: null,
    modelSelection: "inherit",
    setModelSelection: vi.fn(),
    resolvedModel: {
      selection: "inherit",
      effectiveModelId: "gemini-4-hydrogen",
      evaluationMode: "llm",
      maxChapters: 10,
    },
    scope: "range",
    setScope: vi.fn(),
    rangeStart: 1,
    setRangeStart: vi.fn(),
    rangeEnd: 2,
    setRangeEnd: vi.fn(),
    scopePlan: {
      targets: [],
      runnableCount: 2,
      skippedShortCount: 0,
      totalInScope: 2,
      maxChapters: 10,
      exceedsCap: false,
      canRun: true,
    },
    batchEntries: [
      {
        chapterId: "ch-1",
        chapterIndex: 1,
        chapterTitle: "Chapter 1",
        status: "done",
        result: {
          overallReadiness: "ready",
          hasStoryBible: false,
          latencyMs: 120,
          evaluatedAt: 1,
          model: "gemini-decision-1",
          evaluationMode: "decisions",
          checks: {
            codexConsistency: { type: "noul", probability: 1, confidence: 0, skipped: true },
            povConsistency: { type: "noul", probability: 0.9, confidence: 0.9 },
            settingContinuity: { type: "noul", probability: 0.9, confidence: 0.9 },
            pacingTension: { type: "score", score: 2.5, maxScore: 3, confidence: 0.8 },
            dialogueClarity: { type: "score", score: 2.5, maxScore: 3, confidence: 0.8 },
            editReadiness: { type: "score", score: 2.6, maxScore: 3, confidence: 0.8 },
          },
        },
      },
      {
        chapterId: "ch-4",
        chapterIndex: 4,
        chapterTitle: "Chapter 4",
        status: "done",
        result: {
          overallReadiness: "needs_revision",
          hasStoryBible: false,
          latencyMs: 150,
          evaluatedAt: 2,
          model: "gemini-decision-1",
          evaluationMode: "decisions",
          checks: {
            codexConsistency: { type: "noul", probability: 1, confidence: 0, skipped: true },
            povConsistency: { type: "noul", probability: 0.3, confidence: 0.9 },
            settingContinuity: { type: "noul", probability: 0.4, confidence: 0.8 },
            pacingTension: { type: "score", score: 1.0, maxScore: 3, confidence: 0.8 },
            dialogueClarity: { type: "score", score: 1.2, maxScore: 3, confidence: 0.8 },
            editReadiness: { type: "score", score: 1.0, maxScore: 3, confidence: 0.8 },
          },
        },
      },
    ],
    inspectedChapterId: "ch-4",
    setInspectedChapterId: vi.fn(),
    progress: null,
    runQuickCheck: mockRunQuickCheck,
    stopQuickCheck: mockStopQuickCheck,
  }),
}));

describe("NovelcrafterQuickCheckHost deferred detailed feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does NOT auto-run on open, waits for target chapter switch, clears selection, and passes ignoreSelection + Chapter 4 prose", () => {
    const state = createDefaultStoryState();
    const ch1 = {
      ...state.chapters[0],
      id: "ch-1",
      title: "Chapter 1",
      content: "Ch1 prose ".repeat(10),
    };
    const ch4 = {
      ...state.chapters[0],
      id: "ch-4",
      title: "Chapter 4",
      content: "Ch4 prose ".repeat(10),
    };

    const onOpenChange = vi.fn();
    const onSelectChapter = vi.fn();
    const onReturnToWrite = vi.fn();
    const onRunFeedback = vi.fn();

    const { rerender } = render(
      <NovelcrafterQuickCheckHost
        open={true}
        onOpenChange={onOpenChange}
        selectedConversationId="550e8400-e29b-41d4-a716-446655440000"
        ensureStoryConversation={vi.fn()}
        activeChapter={ch1}
        chapters={[ch1, ch4]}
        storyBible={state.storyBible}
        selectedModel="gemini-4-hydrogen"
        onSelectChapter={onSelectChapter}
        isFeedbackDisabled={false}
        onReturnToWrite={onReturnToWrite}
        onRunFeedback={onRunFeedback}
      />
    );

    // No auto-run on open
    expect(mockRunQuickCheck).not.toHaveBeenCalled();

    // Trigger detailed feedback for non-active Chapter 4 (inspected entry is ch-4)
    fireEvent.click(
      screen.getAllByRole("button", { name: viDict.novelcrafterQuickCheckRunDetailedFeedback })[1]
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onReturnToWrite).toHaveBeenCalledWith({ clearSelection: true });
    expect(onSelectChapter).toHaveBeenCalledWith("ch-4");
    // Must NOT fire feedback before activeChapter actually switches to ch-4
    expect(onRunFeedback).not.toHaveBeenCalled();

    // Once activeChapter updates to ch-4, deferred feedback fires with ch-4 content and ignoreSelection: true
    rerender(
      <NovelcrafterQuickCheckHost
        open={false}
        onOpenChange={onOpenChange}
        selectedConversationId="550e8400-e29b-41d4-a716-446655440000"
        ensureStoryConversation={vi.fn()}
        activeChapter={ch4}
        chapters={[ch1, ch4]}
        storyBible={state.storyBible}
        selectedModel="gemini-4-hydrogen"
        onSelectChapter={onSelectChapter}
        isFeedbackDisabled={false}
        onReturnToWrite={onReturnToWrite}
        onRunFeedback={onRunFeedback}
      />
    );

    expect(onRunFeedback).toHaveBeenCalledTimes(1);
    expect(onRunFeedback).toHaveBeenCalledWith({
      mode: "developmental",
      subLabel: viDict.novelcrafterFeedbackDevelopmental,
      ignoreSelection: true,
      chapterProseOverride: ch4.content,
    });
  });
});
