// /app/features/novelcrafter/components/ChapterFindReplaceBar.test.tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import * as confirmStore from "@/lib/store/confirmStore";
import ChapterFindReplaceBar from "./ChapterFindReplaceBar";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("ChapterFindReplaceBar (TC-P3-07)", () => {
  it("counts in-chapter matches, navigates next/prev, and requires confirm() before cross-chapter Replace All", async () => {
    const onScrollToMatchIndex = vi.fn();
    const onBatchUpdateChapters = vi.fn();
    const onBumpExternalSyncRevision = vi.fn();
    const confirmSpy = vi.spyOn(confirmStore, "confirm").mockResolvedValueOnce(true);

    render(
      <ChapterFindReplaceBar
        open={true}
        showReplace={true}
        onToggleReplace={vi.fn()}
        onClose={vi.fn()}
        activeChapterId="ch-1"
        chapters={[
          { id: "ch-1", title: "Chương 1", content: "Minh đi qua sân. Minh dừng lại." },
          { id: "ch-2", title: "Chương 2", content: "Minh mở cửa." },
        ]}
        getEditorPlainText={() => "Minh đi qua sân. Minh dừng lại."}
        onHighlightMatches={vi.fn()}
        onScrollToMatchIndex={onScrollToMatchIndex}
        onReplaceCurrentMatch={vi.fn().mockReturnValue(true)}
        onReplaceAllInCurrentChapter={vi.fn().mockReturnValue(2)}
        onBatchUpdateChapters={onBatchUpdateChapters}
        onBumpExternalSyncRevision={onBumpExternalSyncRevision}
        onJumpToChapterMatch={vi.fn()}
      />
    );

    const findInput = screen.getByLabelText("novelcrafterFindPlaceholder");
    fireEvent.change(findInput, { target: { value: "Minh" } });
    expect(screen.getByTestId("find-match-counter")).toHaveTextContent("1/2");

    fireEvent.keyDown(findInput, { key: "Enter" });
    expect(onScrollToMatchIndex).toHaveBeenCalledWith("Minh", 1, {
      caseSensitive: false,
      wholeWord: false,
    });

    // Switch to all chapters and execute Replace All -> gates through confirm()
    fireEvent.click(screen.getByRole("button", { name: "novelcrafterFindScopeStory" }));
    fireEvent.change(screen.getByLabelText("novelcrafterReplacePlaceholder"), {
      target: { value: "Hùng" },
    });
    fireEvent.click(screen.getByTestId("find-replace-all-btn"));

    await waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(1));
    expect(onBatchUpdateChapters).toHaveBeenCalledWith({
      "ch-1": "Hùng đi qua sân. Hùng dừng lại.",
      "ch-2": "Hùng mở cửa.",
    });
    expect(onBumpExternalSyncRevision).toHaveBeenCalledTimes(1);

    // TC-A2-06: single in-chapter replacement does NOT bump externalSyncRevision (no setContent cursor jump)
    onBumpExternalSyncRevision.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "novelcrafterFindScopeChapter" }));
    fireEvent.click(screen.getByRole("button", { name: "novelcrafterReplaceOneBtn" }));
    expect(onBumpExternalSyncRevision).not.toHaveBeenCalled();
  });

  it("TC-MW-01: ignores Enter during IME composition (isComposing / keyCode 229) and navigates on normal Enter", () => {
    const onScrollToMatchIndex = vi.fn();
    render(
      <ChapterFindReplaceBar
        open={true}
        showReplace={false}
        onToggleReplace={vi.fn()}
        onClose={vi.fn()}
        activeChapterId="ch-1"
        chapters={[{ id: "ch-1", title: "Ch 1", content: "Minh đi qua. Minh về." }]}
        getEditorPlainText={() => "Minh đi qua. Minh về."}
        onHighlightMatches={vi.fn()}
        onScrollToMatchIndex={onScrollToMatchIndex}
        onReplaceCurrentMatch={vi.fn()}
        onReplaceAllInCurrentChapter={vi.fn()}
        onBatchUpdateChapters={vi.fn()}
        onBumpExternalSyncRevision={vi.fn()}
        onJumpToChapterMatch={vi.fn()}
      />
    );

    const findInput = screen.getByLabelText("novelcrafterFindPlaceholder");
    fireEvent.change(findInput, { target: { value: "Minh" } });
    onScrollToMatchIndex.mockClear();

    const composingEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      isComposing: true,
    });
    findInput.dispatchEvent(composingEvent);
    expect(composingEvent.defaultPrevented).toBe(false);
    expect(onScrollToMatchIndex).not.toHaveBeenCalled();

    const keyCode229Event = new KeyboardEvent("keydown", {
      key: "Enter",
      keyCode: 229,
      bubbles: true,
      cancelable: true,
    });
    findInput.dispatchEvent(keyCode229Event);
    expect(keyCode229Event.defaultPrevented).toBe(false);
    expect(onScrollToMatchIndex).not.toHaveBeenCalled();

    const normalEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    findInput.dispatchEvent(normalEvent);
    expect(normalEvent.defaultPrevented).toBe(true);
    expect(onScrollToMatchIndex).toHaveBeenCalledTimes(1);
  });

  it("exposes accessible aria-label on Aa/Ab| toggles and aria-pressed on scope buttons", () => {
    render(
      <ChapterFindReplaceBar
        open={true}
        showReplace={false}
        onToggleReplace={vi.fn()}
        onClose={vi.fn()}
        activeChapterId="ch-1"
        chapters={[{ id: "ch-1", title: "Ch 1", content: "Minh đi qua." }]}
        getEditorPlainText={() => "Minh đi qua."}
        onHighlightMatches={vi.fn()}
        onScrollToMatchIndex={vi.fn()}
        onReplaceCurrentMatch={vi.fn()}
        onReplaceAllInCurrentChapter={vi.fn()}
        onBatchUpdateChapters={vi.fn()}
        onBumpExternalSyncRevision={vi.fn()}
        onJumpToChapterMatch={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "novelcrafterFindCaseSensitive" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "novelcrafterFindWholeWord" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "novelcrafterFindScopeChapter" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "novelcrafterFindScopeStory" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });
});
