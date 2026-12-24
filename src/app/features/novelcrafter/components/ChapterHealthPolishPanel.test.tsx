// /app/features/novelcrafter/components/ChapterHealthPolishPanel.test.tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeChapterHealth } from "@/lib/features/novelcrafter/chapterHealth";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { ChapterHealthBar, ChapterPolishSheet } from "./ChapterHealthPolishPanel";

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

describe("ChapterHealthPolishPanel", () => {
  beforeEach(() => {
    runStreamMock.mockReset();
  });

  it("renders ChapterHealthBar with score and AI cliché badge", () => {
    const onOpen = vi.fn();
    const prose =
      "Tim anh đập thình thịch đầy lo âu. " +
      "Ngoài hiên mưa quất xéo qua khe cửa gỗ cũ, kéo theo mùi đất ẩm từ cuối ngõ nhỏ tối tăm suốt buổi tối dài đầy căng thẳng và mệt mỏi khi chờ đợi tin tức.";
    const report = analyzeChapterHealth(prose);
    render(<ChapterHealthBar report={report} onOpenPolish={onOpen} />);

    expect(screen.getByTestId("chapter-health-bar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /ncHealthOpenPolishBtn/i }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("runs polish pass, displays diff card, saves snapshot before Accept All, and updates prose", async () => {
    const original = "Tim anh đập thình thịch đầy lo âu. Ngoài trời mưa rơi.";
    runStreamMock.mockResolvedValueOnce(
      "<polish_edit><layer>anti_slop</layer><quote>Tim anh đập thình thịch đầy lo âu.</quote><reason>Loại sáo rỗng AI</reason><replacement>Ngón tay anh siết chặt quai cốc đến trắng bệch.</replacement></polish_edit>"
    );
    const onUpdate = vi.fn();
    const onSnap = vi.fn();
    const onBump = vi.fn();
    const state = createDefaultStoryState();

    render(
      <ChapterPolishSheet
        open={true}
        onOpenChange={vi.fn()}
        storyId="11111111-1111-4111-8111-111111111111"
        chapter={{ ...state.chapters[0], content: original }}
        storyBible={state.storyBible}
        selectedModel={state.selectedModel}
        routing={state.routing}
        getFreshChapterProse={() => original}
        onUpdateChapter={onUpdate}
        onBumpExternalSyncRevision={onBump}
        onCreateSnapshot={onSnap}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /ncPolishRunBtn/i }));
    await waitFor(() => {
      expect(screen.getByText(/Loại sáo rỗng AI/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /ncPolishAcceptAllBtn/i }));
    expect(onSnap).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith("ch-1", {
      content: "Ngón tay anh siết chặt quai cốc đến trắng bệch. Ngoài trời mưa rơi.",
    });
    expect(onBump).toHaveBeenCalled();
    expect(screen.getByText("ncPolishAppliedToast")).toBeInTheDocument();
    expect(screen.queryByText("ncPolishOkNote")).toBeNull();
  });

  it("shows ncPolishApplySkippedToast instead of silently dropping an unapplied edit", async () => {
    const toastSpy = await import("@/lib/store/toastStore");
    const errorSpy = vi.spyOn(toastSpy.toast, "error").mockImplementation(() => "");
    const original = "Tim anh đập thình thịch đầy lo âu. Ngoài trời mưa rơi.";
    const getFreshProse = vi
      .fn()
      .mockReturnValueOnce(original)
      .mockReturnValue("Nội dung hoàn toàn khác.");
    runStreamMock.mockResolvedValueOnce(
      "<polish_edit><layer>anti_slop</layer><quote>Tim anh đập thình thịch đầy lo âu.</quote><reason>Kiểm tra bỏ qua</reason><replacement>Câu thay thế.</replacement></polish_edit>"
    );
    const state = createDefaultStoryState();

    render(
      <ChapterPolishSheet
        open={true}
        onOpenChange={vi.fn()}
        storyId="11111111-1111-4111-8111-111111111111"
        chapter={{ ...state.chapters[0], content: original }}
        storyBible={state.storyBible}
        selectedModel={state.selectedModel}
        routing={state.routing}
        getFreshChapterProse={getFreshProse}
        onUpdateChapter={vi.fn()}
        onBumpExternalSyncRevision={vi.fn()}
        onCreateSnapshot={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /ncPolishRunBtn/i }));
    await waitFor(() => {
      expect(screen.getByText(/Kiểm tra bỏ qua/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /ncPolishAcceptAllBtn/i }));
    expect(errorSpy).toHaveBeenCalledWith("ncPolishApplySkippedToast");
    errorSpy.mockRestore();
  });
});
