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

  it("TC-D3-09: renders CJK badge + tooltip, hides score & dialogue pills when <40 words, auto-enables anti_slop on open, and preserves manual uncheck while hasCjkLeaks stays true", () => {
    const shortLeaked = "Mưa theo他 tràn vào phòng.";
    const shortReport = analyzeChapterHealth(shortLeaked);
    const { rerender: rerenderBar } = render(
      <ChapterHealthBar report={shortReport} onOpenPolish={vi.fn()} />
    );
    const badge = screen.getByTestId("chapter-health-cjk-badge");
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveAttribute("title", expect.stringContaining("他"));
    expect(screen.queryByText("ncHealthScoreLabel")).toBeNull();
    expect(screen.queryByText("ncHealthDialoguePct")).toBeNull();

    const longTwoLeaks = [
      "Mưa rơi trên mái ngói cũ. Mỗi cây một毛病 riêng không ai sửa nổi suốt mùa mưa kéo dài.",
      "Người đàn ông搬家 ở cuối con hẻm nhỏ, giữ kín bí mật từ năm ngoái và chưa từng kể với ai.",
      "Cô lặng lẽ mở phong bì mực đỏ dưới ánh đèn vàng leo lét của gian phòng gỗ yên ắng.",
      "Ngoài hiên tiếng bước chân bỗng ngừng lại ngay trước bậc thềm đá đã phủ kín rêu xanh.",
    ].join("\n\n");
    const longOneLeak = longTwoLeaks.replace("搬家", "dọn nhà");
    const state = createDefaultStoryState();

    rerenderBar(
      <ChapterHealthBar report={analyzeChapterHealth(longTwoLeaks)} onOpenPolish={vi.fn()} />
    );
    expect(screen.getByText("ncHealthScoreLabel")).toBeInTheDocument();
    expect(screen.getByText("ncHealthDialoguePct")).toBeInTheDocument();

    const { rerender: rerenderSheet } = render(
      <ChapterPolishSheet
        open={false}
        onOpenChange={vi.fn()}
        storyId="11111111-1111-4111-8111-111111111111"
        chapter={{ ...state.chapters[0], content: longTwoLeaks }}
        storyBible={state.storyBible}
        selectedModel={state.selectedModel}
        routing={state.routing}
        getFreshChapterProse={() => longTwoLeaks}
        onUpdateChapter={vi.fn()}
        onBumpExternalSyncRevision={vi.fn()}
      />
    );

    // Re-open sheet -> shows CJK list and keeps anti_slop enabled
    rerenderSheet(
      <ChapterPolishSheet
        open={true}
        onOpenChange={vi.fn()}
        storyId="11111111-1111-4111-8111-111111111111"
        chapter={{ ...state.chapters[0], content: longTwoLeaks }}
        storyBible={state.storyBible}
        selectedModel={state.selectedModel}
        routing={state.routing}
        getFreshChapterProse={() => longTwoLeaks}
        onUpdateChapter={vi.fn()}
        onBumpExternalSyncRevision={vi.fn()}
      />
    );
    expect(screen.getByText("ncPolishCjkListLabel")).toBeInTheDocument();
    const antiSlopBtn = screen.getByRole("button", { name: "ncPolishLayerAntiSlop" });
    expect(antiSlopBtn).toHaveAttribute("aria-pressed", "true");

    // User manually unchecks anti_slop; decrementing cjkLeakCount 2 -> 1 must NOT re-enable it
    fireEvent.click(antiSlopBtn);
    expect(antiSlopBtn).toHaveAttribute("aria-pressed", "false");

    rerenderSheet(
      <ChapterPolishSheet
        open={true}
        onOpenChange={vi.fn()}
        storyId="11111111-1111-4111-8111-111111111111"
        chapter={{ ...state.chapters[0], content: longOneLeak }}
        storyBible={state.storyBible}
        selectedModel={state.selectedModel}
        routing={state.routing}
        getFreshChapterProse={() => longOneLeak}
        onUpdateChapter={vi.fn()}
        onBumpExternalSyncRevision={vi.fn()}
      />
    );
    expect(screen.getByRole("button", { name: "ncPolishLayerAntiSlop" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });
});
