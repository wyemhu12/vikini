import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  buildChapterConflictSummary,
  buildStoryConflictSummary,
} from "@/lib/features/novelcrafter/conflictDiff";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import type { ConflictResolutionPromptState } from "../utils/storyConflictActions";
import ConflictResolutionModal from "./ConflictResolutionModal";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({ t: (key: string) => key, language: "vi" }),
}));

describe("ConflictResolutionModal (TC-P2-06)", () => {
  it("renders chapter-scoped 2-way diff, toggles inline vs side-by-side with aria-pressed, and invokes all 3 actions", () => {
    const base = createDefaultStoryState("Chương 1");
    const localChapter = { ...base.chapters[0], content: "Đoạn văn trên máy" };
    const serverChapter = { ...base.chapters[0], content: "Đoạn văn trên máy chủ", version: 3 };
    const prompt: ConflictResolutionPromptState = {
      storyId: "s-1",
      scope: "chapter",
      chapterId: "ch-1",
      chapterTitle: "Chương 1",
      localChapter,
      serverChapter,
      serverStoryVersion: 6,
      diffItems: buildChapterConflictSummary(localChapter, serverChapter),
    };

    const onKeepLocal = vi.fn();
    const onSnapshotThenLoadServer = vi.fn();
    const onLoadServer = vi.fn();

    render(
      <ConflictResolutionModal
        prompt={prompt}
        onKeepLocal={onKeepLocal}
        onSnapshotThenLoadServer={onSnapshotThenLoadServer}
        onLoadServer={onLoadServer}
      />
    );

    expect(screen.getByText("novelcrafterConflictModalTitle")).toBeInTheDocument();
    const inlineBtn = screen.getByRole("button", { name: "novelcrafterConflictViewInline" });
    const sideBtn = screen.getByRole("button", { name: "novelcrafterConflictViewSideBySide" });
    expect(inlineBtn).toHaveAttribute("aria-pressed", "true");
    expect(sideBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(sideBtn);
    expect(sideBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Đoạn văn trên máy chủ/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "novelcrafterConflictKeepLocalBtn" }));
    fireEvent.click(
      screen.getByRole("button", { name: "novelcrafterConflictSnapshotAndLoadServerBtn" })
    );
    fireEvent.click(screen.getByRole("button", { name: "novelcrafterConflictLoadServerBtn" }));

    expect(onKeepLocal).toHaveBeenCalledTimes(1);
    expect(onSnapshotThenLoadServer).toHaveBeenCalledTimes(1);
    expect(onLoadServer).toHaveBeenCalledTimes(1);
  });

  it("renders story-scoped item selector tabs and disables all action buttons while isResolving is true", () => {
    const base = createDefaultStoryState("Chương 1");
    const localState = {
      ...base,
      storyBible: { ...base.storyBible, synopsis: "Local synopsis" },
      chapters: [{ ...base.chapters[0], content: "Local chapter prose" }],
    };
    const serverState = {
      ...base,
      version: 5,
      storyBible: { ...base.storyBible, synopsis: "Server synopsis" },
      chapters: [{ ...base.chapters[0], content: "Server chapter prose", version: 2 }],
    };

    const prompt: ConflictResolutionPromptState = {
      storyId: "s-1",
      scope: "story",
      localState,
      serverState,
      diffItems: buildStoryConflictSummary(localState, serverState),
    };

    render(
      <ConflictResolutionModal
        prompt={prompt}
        isResolving={true}
        onKeepLocal={vi.fn()}
        onSnapshotThenLoadServer={vi.fn()}
        onLoadServer={vi.fn()}
      />
    );

    const bibleTab = screen.getByRole("button", { name: "novelcrafterConflictBibleItemLabel" });
    const chapterTab = screen.getByRole("button", { name: "Chương 1" });
    expect(bibleTab).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(chapterTab);
    expect(chapterTab).toHaveAttribute("aria-pressed", "true");

    const resolvingButtons = screen.getAllByRole("button", {
      name: "novelcrafterConflictResolvingLabel",
    });
    expect(resolvingButtons).toHaveLength(3);
    for (const btn of resolvingButtons) {
      expect(btn).toBeDisabled();
    }
  });
});
