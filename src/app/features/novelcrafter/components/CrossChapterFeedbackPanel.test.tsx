import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi as viDict } from "@/lib/utils/translations/vi";
import { buildCrossChapterSelection } from "@/lib/features/novelcrafter/crossChapterFeedback";
import { CrossChapterFeedbackPanel } from "./CrossChapterFeedbackPanel";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) => (viDict as Record<string, string>)[key] ?? key,
  }),
}));

describe("CrossChapterFeedbackPanel", () => {
  it("shows summarized count, lists missing chapters with jump chips, and shows cap/min warnings", () => {
    const chapters = [
      { id: "ch-1", title: "Chương Một", summary: "Tóm tắt 1" },
      { id: "ch-2", title: "Chương Hai", summary: "" },
      { id: "ch-3", title: "Chương Ba", summary: "Tóm tắt 3" },
      { id: "ch-4", title: "Chương Bốn", summary: "   " },
    ];
    const onJumpToChapter = vi.fn();

    const { rerender } = render(
      <CrossChapterFeedbackPanel
        totalChapters={chapters.length}
        scope="all"
        onChangeScope={vi.fn()}
        rangeStart={1}
        rangeEnd={4}
        onChangeRangeStart={vi.fn()}
        onChangeRangeEnd={vi.fn()}
        selectionResult={buildCrossChapterSelection({
          chapters,
          scope: "all",
          rangeStart: 1,
          rangeEnd: 4,
        })}
        customFocus=""
        onChangeCustomFocus={vi.fn()}
        onJumpToChapter={onJumpToChapter}
      />
    );

    expect(screen.getByText("2 / 4 chương đã có tóm tắt")).toBeInTheDocument();
    const chip = screen.getByRole("button", { name: "#2 Chương Hai" });
    fireEvent.click(chip);
    expect(onJumpToChapter).toHaveBeenCalledWith("ch-2");

    // Range with only 1 summarized chapter shows minimum warning
    rerender(
      <CrossChapterFeedbackPanel
        totalChapters={chapters.length}
        scope="range"
        onChangeScope={vi.fn()}
        rangeStart={2}
        rangeEnd={4}
        onChangeRangeStart={vi.fn()}
        onChangeRangeEnd={vi.fn()}
        selectionResult={buildCrossChapterSelection({
          chapters,
          scope: "range",
          rangeStart: 2,
          rangeEnd: 4,
        })}
        customFocus=""
        onChangeCustomFocus={vi.fn()}
        onJumpToChapter={onJumpToChapter}
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      viDict.novelcrafterCrossChapterMinSummaryWarning
    );
  });
});
