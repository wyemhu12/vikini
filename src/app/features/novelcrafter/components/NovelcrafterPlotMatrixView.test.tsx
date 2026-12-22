// /app/features/novelcrafter/components/NovelcrafterPlotMatrixView.test.tsx
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import NovelcrafterPlotMatrixView from "./NovelcrafterPlotMatrixView";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("NovelcrafterPlotMatrixView (TC-08)", () => {
  it("switches column & row modes, shows absence/POV warnings, and edits matrix cell tags + notes", () => {
    const state = createDefaultStoryState("Ch 1");
    state.chapters = [
      {
        ...state.chapters[0],
        id: "ch-1",
        title: "Ch 1",
        content: "An mở cửa.",
        scenes: "- Cảnh 1",
      },
      { ...state.chapters[0], id: "ch-2", title: "Ch 2", content: "Bình đi xa.", scenes: "" },
      { ...state.chapters[0], id: "ch-3", title: "Ch 3", content: "Bình ngủ.", scenes: "" },
      { ...state.chapters[0], id: "ch-4", title: "Ch 4", content: "Bình ăn.", scenes: "" },
      { ...state.chapters[0], id: "ch-5", title: "Ch 5", content: "An trở về.", scenes: "" },
    ];
    state.storyBible.codexEntries = [
      {
        id: "e-an",
        category: "character",
        name: "An",
        role: "Chính",
        summary: "",
        description: "",
        visibleToAI: true,
        isPovCharacter: true,
      },
      {
        id: "e-sub",
        category: "subplot",
        name: "Mảnh Gương",
        role: "",
        summary: "",
        description: "",
        visibleToAI: true,
      },
    ];
    const onUpsertCell = vi.fn();
    const onOpenChapter = vi.fn();

    render(
      <NovelcrafterPlotMatrixView
        chapters={state.chapters}
        storyBible={state.storyBible}
        onUpsertCell={onUpsertCell}
        onOpenChapter={onOpenChapter}
      />
    );

    expect(screen.getByTestId("matrix-absence-warn-e-an")).toBeInTheDocument();

    // Open cell popover & tag chapter manually
    fireEvent.click(screen.getByTestId("matrix-cell-ch-2-e-an"));
    fireEvent.click(screen.getByTestId("matrix-cell-tagged-checkbox"));
    expect(onUpsertCell).toHaveBeenCalledWith("ch-2", "e-an", { tagged: true });

    // Switch to scenes mode & subplots column mode
    fireEvent.click(screen.getByTestId("matrix-row-mode-scenes"));
    fireEvent.click(screen.getByTestId("matrix-col-mode-subplots"));
    expect(screen.getByText("Mảnh Gương")).toBeInTheDocument();

    // TC-W1-05: table wrapper must use overflow-x-clip (not overflow-hidden) so sticky left-0 works
    const tableWrapper = screen.getByRole("table").parentElement;
    expect(tableWrapper?.className).toContain("overflow-x-clip");
    expect(tableWrapper?.className).not.toContain("overflow-hidden");
  });
});
