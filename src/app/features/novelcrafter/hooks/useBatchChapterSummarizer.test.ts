// /app/features/novelcrafter/hooks/useBatchChapterSummarizer.test.ts
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { useBatchChapterSummarizer } from "./useBatchChapterSummarizer";

const { runStreamMock } = vi.hoisted(() => ({
  runStreamMock: vi.fn(),
}));

vi.mock("../utils/storyWizardStream", () => ({
  runNovelcrafterWizardStream: runStreamMock,
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (k: string) => k,
  }),
}));

describe("useBatchChapterSummarizer", () => {
  beforeEach(() => {
    runStreamMock.mockReset();
  });

  it("summarizes only non-empty unsummarized target chapters sequentially", async () => {
    runStreamMock.mockResolvedValueOnce("- Summary 1").mockResolvedValueOnce("- Summary 2");
    const state = createDefaultStoryState();
    const chapters = [
      { ...state.chapters[0], id: "ch-1", title: "Ch 1", content: "Prose 1", summary: "" },
      { ...state.chapters[0], id: "ch-2", title: "Ch 2", content: "   ", summary: "" },
      { ...state.chapters[0], id: "ch-3", title: "Ch 3", content: "Prose 3", summary: "Done" },
      { ...state.chapters[0], id: "ch-4", title: "Ch 4", content: "Prose 4", summary: "" },
    ];
    const onUpdateChapter = vi.fn();

    const { result } = renderHook(() =>
      useBatchChapterSummarizer({
        storyId: "11111111-1111-4111-8111-111111111111",
        chapters,
        storyBible: state.storyBible,
        selectedModel: state.selectedModel,
        routing: state.routing,
        onUpdateChapter,
      })
    );

    await act(async () => {
      await result.current.summarizeMissing(["ch-1", "ch-2", "ch-3", "ch-4"]);
    });

    expect(runStreamMock).toHaveBeenCalledTimes(2);
    expect(onUpdateChapter).toHaveBeenCalledWith("ch-1", { summary: "- Summary 1" });
    expect(onUpdateChapter).toHaveBeenCalledWith("ch-4", { summary: "- Summary 2" });
  });
});
