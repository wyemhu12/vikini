// /app/features/novelcrafter/components/NovelcrafterLeftNavigator.test.tsx
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import NovelcrafterLeftNavigator from "./NovelcrafterLeftNavigator";

const DICT: Record<string, string> = {
  novelcrafterStoryBibleTab: "Story Bible",
  novelcrafterCodexTitle: "Codex Thế giới",
  ncMoveChapterUpAria: "Di chuyển chương {number} lên",
  ncMoveChapterDownAria: "Di chuyển chương {number} xuống",
};

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => DICT[key] ?? key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("NovelcrafterLeftNavigator (UX cleanup G4)", () => {
  it("TC-U07: Story Bible entries are links into the inline bible, without an on/off switch", () => {
    const onJumpToBibleSection = vi.fn();
    render(
      <NovelcrafterLeftNavigator
        onJumpToBibleSection={onJumpToBibleSection}
        chapters={[]}
        activeChapterId=""
        onSelectChapter={vi.fn()}
        onAddChapter={vi.fn()}
        onRenameChapter={vi.fn()}
        onDeleteChapter={vi.fn()}
      />
    );

    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Story Bible" }));
    expect(onJumpToBibleSection).toHaveBeenLastCalledWith("braindump");
    fireEvent.click(screen.getByRole("button", { name: "Codex Thế giới" }));
    expect(onJumpToBibleSection).toHaveBeenLastCalledWith("codex");
  });

  it("TC-MW-01: ignores Enter during IME composition when renaming chapter and commits on normal Enter", () => {
    const onRenameChapter = vi.fn();
    render(
      <NovelcrafterLeftNavigator
        onJumpToBibleSection={vi.fn()}
        chapters={[
          {
            id: "ch-1",
            title: "Chương 1",
            scenes: "",
            extraInstructions: "",
            content: "",
            feedbackItems: [],
            updatedAt: 0,
          },
        ]}
        activeChapterId="ch-1"
        onSelectChapter={vi.fn()}
        onAddChapter={vi.fn()}
        onRenameChapter={onRenameChapter}
        onDeleteChapter={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "novelcrafterRenameChapter" }));
    const renameInput = screen.getByLabelText("novelcrafterRenameChapter");
    fireEvent.change(renameInput, { target: { value: "Chương mới" } });

    renameInput.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
        isComposing: true,
      })
    );
    expect(onRenameChapter).not.toHaveBeenCalled();

    renameInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true, cancelable: true })
    );
    expect(onRenameChapter).not.toHaveBeenCalled();

    renameInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
    );
    expect(onRenameChapter).toHaveBeenCalledTimes(1);
    expect(onRenameChapter).toHaveBeenCalledWith("ch-1", "Chương mới");
  });

  it("applies full-width flex layout without desktop border/width locks when isInSheet is true", () => {
    const { rerender } = render(
      <NovelcrafterLeftNavigator
        onJumpToBibleSection={vi.fn()}
        chapters={[]}
        activeChapterId=""
        onSelectChapter={vi.fn()}
        onAddChapter={vi.fn()}
        onRenameChapter={vi.fn()}
        onDeleteChapter={vi.fn()}
        isInSheet={true}
      />
    );
    const sheetAside = screen.getByRole("complementary");
    expect(sheetAside.className).toContain("w-full");
    expect(sheetAside.className).toContain("flex-1");
    expect(sheetAside.className).not.toContain("md:w-64");
    expect(sheetAside.className).not.toContain("border-r");
    expect(sheetAside.className).not.toContain("h-full");

    rerender(
      <NovelcrafterLeftNavigator
        onJumpToBibleSection={vi.fn()}
        chapters={[]}
        activeChapterId=""
        onSelectChapter={vi.fn()}
        onAddChapter={vi.fn()}
        onRenameChapter={vi.fn()}
        onDeleteChapter={vi.fn()}
        isInSheet={false}
      />
    );
    const desktopAside = screen.getByRole("complementary");
    expect(desktopAside.className).toContain("md:w-64");
    expect(desktopAside.className).toContain("border-r");
  });

  it("exposes >=24px drag handles and single-pointer Move Up/Down chapter controls disabled at bounds (D6-F02)", () => {
    const onReorderChapters = vi.fn();
    render(
      <NovelcrafterLeftNavigator
        onJumpToBibleSection={vi.fn()}
        chapters={[
          {
            id: "ch-1",
            title: "Chương 1",
            actTitle: "Hồi 1",
            scenes: "",
            extraInstructions: "",
            content: "",
            feedbackItems: [],
            updatedAt: 0,
          },
          {
            id: "ch-2",
            title: "Chương 2",
            actTitle: "Hồi 2",
            scenes: "",
            extraInstructions: "",
            content: "",
            feedbackItems: [],
            updatedAt: 0,
          },
        ]}
        activeChapterId="ch-1"
        onSelectChapter={vi.fn()}
        onAddChapter={vi.fn()}
        onRenameChapter={vi.fn()}
        onDeleteChapter={vi.fn()}
        onReorderChapters={onReorderChapters}
      />
    );

    const handles = screen.getAllByRole("button", { name: "novelcrafterDndChapterHandle" });
    expect(handles[0].className).toContain("h-6 w-6");

    const up1 = screen.getByRole("button", { name: "Di chuyển chương 1 lên" });
    expect(up1).toBeDisabled();
    const down1 = screen.getByRole("button", { name: "Di chuyển chương 1 xuống" });
    const down2 = screen.getByRole("button", { name: "Di chuyển chương 2 xuống" });
    expect(down2).toBeDisabled();

    fireEvent.click(down1);
    expect(onReorderChapters).toHaveBeenCalledWith("ch-1", "ch-2", "Hồi 2");
  });
});
