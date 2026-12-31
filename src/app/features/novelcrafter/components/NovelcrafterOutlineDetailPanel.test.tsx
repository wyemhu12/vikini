// /app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.test.tsx
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StoryBibleSchema, type NovelcrafterChapter } from "@/lib/features/novelcrafter/types";
import NovelcrafterOutlineDetailPanel from "./NovelcrafterOutlineDetailPanel";

const DICT: Record<string, string> = {
  novelcrafterChapterPrefix: "Chương",
  novelcrafterChapterActLabel: "Hồi / Phần",
  novelcrafterChapterActPlaceholder: "Ví dụ: Hồi 1 · Rời bến",
  novelcrafterOutlineDetailAria: "Chi tiết chương {number}",
  novelcrafterOutlineCloseDetail: "Đóng chi tiết",
  novelcrafterChapterSummaryLabel: "Tóm tắt chương",
  novelcrafterChapterBeatsLabel: "Phân cảnh Chương",
  novelcrafterOutlineEditWithAi: "Sửa bằng AI",
  novelcrafterOutlineAddBeat: "+ Thêm phân cảnh",
  novelcrafterOutlineBeatInputAria: "Phân cảnh {number}",
  novelcrafterOutlineRemoveBeatAria: "Xóa phân cảnh {number}",
  novelcrafterOutlineAiContextTitle: "AI sẽ đọc khi viết chương này",
  novelcrafterOutlineContextPrevChapters: "{count} chương trước",
  novelcrafterSynopsisLabel: "Tóm tắt cốt truyện",
  novelcrafterStyleLabel: "Văn phong",
  novelcrafterDraftChapterBtn: "Viết bản nháp chương",
  novelcrafterOutlineOpenInWriteBtn: "Mở trong bàn viết",
  novelcrafterRenameChapter: "Đổi tên chương",
  ncMoveBeatUpAria: "Di chuyển phân cảnh {number} lên",
  ncMoveBeatDownAria: "Di chuyển phân cảnh {number} xuống",
};

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => DICT[key] ?? key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("NovelcrafterOutlineDetailPanel (5E TC-04)", () => {
  const chapter: NovelcrafterChapter = {
    id: "c4",
    title: "Làng Đông",
    actTitle: "Hồi 1 · Rời bến",
    summary: "Lam về tới Làng Đông dưới mưa.",
    scenes: "- Lam đi bộ từ bến vào làng\n- Ngôi nhà cũ đã có người ở",
    extraInstructions: "",
    content: "",
    feedbackItems: [],
    updatedAt: 0,
  };

  const storyBible = StoryBibleSchema.parse({
    synopsis: "Hành trình trở về.",
    synopsisVisibleToAI: true,
    characterCards: [{ id: "ch-lam", name: "Lam", visibleToAI: true }],
  });

  it("edits summary & beats, shows AI context chips, triggers AI draft/scenes, and opens in Write", () => {
    const onUpdateChapter = vi.fn();
    const onTriggerStream = vi.fn();
    const onOpenChapter = vi.fn();

    render(
      <NovelcrafterOutlineDetailPanel
        chapter={chapter}
        chapterIndex={3}
        storyBible={storyBible}
        isStreaming={false}
        onUpdateChapter={onUpdateChapter}
        onTriggerStream={onTriggerStream}
        onStopStream={vi.fn()}
        onOpenChapter={onOpenChapter}
        onClose={vi.fn()}
      />
    );

    const aside = screen.getByRole("complementary", { name: "Chi tiết chương 4" });
    expect(aside).toBeInTheDocument();
    expect(screen.getByText("Phân cảnh Chương")).toBeInTheDocument();
    expect(screen.queryByText("novelcrafterScenesLabel")).not.toBeInTheDocument();

    // Context chips
    expect(screen.getByText("Lam")).toBeInTheDocument();
    expect(screen.getByText("3 chương trước")).toBeInTheDocument();

    // Update summary
    fireEvent.change(screen.getByLabelText("Tóm tắt chương"), {
      target: { value: "Tóm tắt mới cho chương 4." },
    });
    expect(onUpdateChapter).toHaveBeenCalledWith("c4", { summary: "Tóm tắt mới cho chương 4." });

    // Add scene beat
    fireEvent.click(screen.getByRole("button", { name: "+ Thêm phân cảnh" }));
    expect(onUpdateChapter).toHaveBeenCalledWith(
      "c4",
      expect.objectContaining({
        scenes: expect.stringContaining("- Lam đi bộ từ bến vào làng"),
      })
    );

    // Refine beats with AI
    fireEvent.click(screen.getByRole("button", { name: "Sửa bằng AI" }));
    expect(onTriggerStream).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: "bible",
        bibleTarget: "scenes",
      })
    );

    // Write chapter draft CTA triggers draft stream and jumps directly to Write chapter
    fireEvent.click(screen.getByRole("button", { name: "Viết bản nháp chương" }));
    expect(onTriggerStream).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: "bible",
        bibleTarget: "draft",
      })
    );
    expect(onOpenChapter).toHaveBeenCalledWith("c4");

    // Open in Write view
    fireEvent.click(screen.getByRole("button", { name: "Mở trong bàn viết" }));
    expect(onOpenChapter).toHaveBeenCalledTimes(2);
    expect(onOpenChapter).toHaveBeenLastCalledWith("c4");
  });

  it("TC-07e: AutoGrowTextarea preserves spaces during typing, blocks Enter newline, flattens multi-line paste, and prunes empty beat only onBlur", () => {
    const onUpdateChapter = vi.fn();
    render(
      <NovelcrafterOutlineDetailPanel
        chapter={chapter}
        chapterIndex={3}
        storyBible={storyBible}
        isStreaming={false}
        onUpdateChapter={onUpdateChapter}
        onTriggerStream={vi.fn()}
        onStopStream={vi.fn()}
        onOpenChapter={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const beat1 = screen.getByLabelText("Phân cảnh 1") as HTMLTextAreaElement;
    // Trailing space preserved while typing
    fireEvent.change(beat1, { target: { value: "Cảnh mới " } });
    expect(beat1.value).toBe("Cảnh mới ");

    // Enter blurs instead of inserting newline
    const enterNotCanceled = fireEvent.keyDown(beat1, { key: "Enter" });
    expect(enterNotCanceled).toBe(false);

    // Pasting multi-line collapses newlines into a single space inside the same beat
    fireEvent.paste(beat1, {
      clipboardData: { getData: () => "Dòng 1\nDòng 2" },
    });
    expect(beat1.value).toContain("Dòng 1 Dòng 2");

    // Emptying beat does NOT delete it before onBlur
    onUpdateChapter.mockClear();
    fireEvent.change(beat1, { target: { value: "" } });
    expect(screen.getByLabelText("Phân cảnh 1")).toBeInTheDocument();

    // Only onBlur commits deletion of empty beat
    fireEvent.blur(beat1);
    expect(onUpdateChapter).toHaveBeenCalledWith("c4", {
      scenes: "- Ngôi nhà cũ đã có người ở",
    });
  });

  it("TC-W2-13: commits dirty titleDraft and blank beatDrafts to the previous chapter on chapter switch", () => {
    const onUpdateChapter = vi.fn();
    const nextChapter: NovelcrafterChapter = {
      ...chapter,
      id: "c5",
      title: "Bến Bắc",
      scenes: "- Đợi đò",
    };

    const { rerender } = render(
      <NovelcrafterOutlineDetailPanel
        chapter={chapter}
        chapterIndex={3}
        storyBible={storyBible}
        isStreaming={false}
        onUpdateChapter={onUpdateChapter}
        onTriggerStream={vi.fn()}
        onStopStream={vi.fn()}
        onOpenChapter={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const titleInput = screen.getByLabelText("Đổi tên chương");
    fireEvent.change(titleInput, { target: { value: "Làng Đông Mới" } });
    const beat1 = screen.getByLabelText("Phân cảnh 1");
    fireEvent.change(beat1, { target: { value: "" } });

    onUpdateChapter.mockClear();
    rerender(
      <NovelcrafterOutlineDetailPanel
        chapter={nextChapter}
        chapterIndex={4}
        storyBible={storyBible}
        isStreaming={false}
        onUpdateChapter={onUpdateChapter}
        onTriggerStream={vi.fn()}
        onStopStream={vi.fn()}
        onOpenChapter={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(onUpdateChapter).toHaveBeenCalledWith("c4", { title: "Làng Đông Mới" });
    expect(onUpdateChapter).toHaveBeenCalledWith("c4", {
      scenes: "- Ngôi nhà cũ đã có người ở",
    });
  });

  it("provides >=24px beat drag handle and single-pointer Move Up/Down buttons disabled at bounds (D6-F02)", () => {
    const onUpdateChapter = vi.fn();
    render(
      <NovelcrafterOutlineDetailPanel
        chapter={chapter}
        chapterIndex={3}
        storyBible={storyBible}
        isStreaming={false}
        onUpdateChapter={onUpdateChapter}
        onTriggerStream={vi.fn()}
        onStopStream={vi.fn()}
        onOpenChapter={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const handles = screen.getAllByRole("button", { name: "novelcrafterDndBeatHandle" });
    expect(handles[0].className).toContain("h-6 w-6");
    expect(screen.getByRole("button", { name: "Di chuyển phân cảnh 1 lên" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Di chuyển phân cảnh 2 xuống" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Di chuyển phân cảnh 1 xuống" }));
    expect(onUpdateChapter).toHaveBeenCalledWith("c4", {
      scenes: "- Ngôi nhà cũ đã có người ở\n- Lam đi bộ từ bến vào làng",
    });
  });
});
