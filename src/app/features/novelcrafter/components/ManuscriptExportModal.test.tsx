// /app/features/novelcrafter/components/ManuscriptExportModal.test.tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NovelcrafterChapter } from "@/lib/features/novelcrafter/types";
import ManuscriptExportModal from "./ManuscriptExportModal";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

const CHAPTERS: NovelcrafterChapter[] = [
  {
    id: "ch-1",
    title: "Chương 1: Khởi Đầu",
    scenes: "",
    extraInstructions: "",
    summary: "",
    content: "Một hai ba bốn năm",
    feedbackItems: [],
    updatedAt: 1,
  },
  {
    id: "ch-2",
    title: "Chương 2: Cao Trào",
    scenes: "",
    extraInstructions: "",
    summary: "",
    content: "Sáu bảy tám chín",
    feedbackItems: [],
    updatedAt: 2,
  },
];

describe("ManuscriptExportModal (Phase 8A)", () => {
  it("submits selected format, author, dedication, and filtered chapter ids", async () => {
    const onExport = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <ManuscriptExportModal
        isOpen={true}
        onClose={onClose}
        storyTitle="Đêm Dài"
        chapters={CHAPTERS}
        onExport={onExport}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Word \(\.docx\)/i }));
    fireEvent.change(screen.getByPlaceholderText("novelcrafterExportAuthorPlaceholder"), {
      target: { value: "Nguyễn An" },
    });
    fireEvent.change(screen.getByPlaceholderText("novelcrafterExportDedicationPlaceholder"), {
      target: { value: "Tặng độc giả" },
    });
    fireEvent.click(screen.getByText("Chương 2: Cao Trào"));
    fireEvent.click(screen.getByRole("button", { name: "novelcrafterExportSubmitBtn" }));

    await waitFor(() => {
      expect(onExport).toHaveBeenCalledWith({
        format: "docx",
        includeStoryBible: true,
        includeChapterSummaries: false,
        authorName: "Nguyễn An",
        dedication: "Tặng độc giả",
        selectedChapterIds: ["ch-1"],
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
