import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { vi as viDict } from "@/lib/utils/translations/vi";
import { en as enDict } from "@/lib/utils/translations/en";
import type { ChapterQuickCheckResult } from "@/lib/features/novelcrafter/quickCheckTypes";
import ChapterQuickCheckDialog from "./ChapterQuickCheckDialog";

let currentLang: "vi" | "en" = "vi";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: currentLang,
    t: (key: string) => {
      const dict = (currentLang === "vi" ? viDict : enDict) as Record<string, string>;
      return dict[key] ?? key;
    },
  }),
}));

const MOCK_RESULT: ChapterQuickCheckResult = {
  overallReadiness: "needs_polish",
  hasStoryBible: false,
  latencyMs: 215,
  evaluatedAt: 1700000000000,
  model: "gemini-decision-1",
  evaluationMode: "decisions",
  checks: {
    codexConsistency: { type: "noul", probability: 1, confidence: 0, skipped: true },
    povConsistency: { type: "noul", probability: 0.84, confidence: 0.84 },
    settingContinuity: { type: "noul", probability: 0.52, confidence: 0.6 },
    pacingTension: { type: "score", score: 2.2, maxScore: 3, confidence: 0.78 },
    dialogueClarity: { type: "score", score: 1.9, maxScore: 3, confidence: 0.72 },
    editReadiness: { type: "score", score: 2.0, maxScore: 3, confidence: 0.8 },
  },
};

describe("ChapterQuickCheckDialog", () => {
  beforeEach(() => {
    currentLang = "vi";
  });

  it("TC-NC-04: renders results, missing Story Bible notice, switches to bilingual 5-section Guide, and invokes detailed feedback CTA", () => {
    const onRunDetailedFeedback = vi.fn();
    const onRerun = vi.fn();

    const { rerender } = render(
      <ChapterQuickCheckDialog
        open={true}
        onOpenChange={vi.fn()}
        chapterTitle="Chương 1"
        canRun={true}
        isLoading={false}
        result={MOCK_RESULT}
        error={null}
        onRerun={onRerun}
        onRunDetailedFeedback={onRunDetailedFeedback}
        isFeedbackDisabled={false}
      />
    );

    expect(screen.getByText("Cần trau chuốt thêm")).toBeInTheDocument();
    expect(screen.getByText("Hoàn tất trong 215 ms")).toBeInTheDocument();
    expect(screen.getByText("Nhất quán Hồ sơ Truyện")).toBeInTheDocument();
    expect(screen.getByText("Bỏ qua — Chưa có dữ liệu Hồ sơ Truyện")).toBeInTheDocument();

    // Switch to Guide tab (VI — must use canonical Hồ sơ Truyện)
    fireEvent.click(screen.getByRole("tab", { name: "Hướng dẫn" }));
    expect(screen.getByTestId("quick-check-guide")).toBeInTheDocument();
    expect(screen.getByText("1. Kiểm tra nhanh là gì?")).toBeInTheDocument();
    expect(screen.getByText("5. Lưu ý về Hồ sơ Truyện")).toBeInTheDocument();

    // Click CTA
    const feedbackBtn = screen.getByRole("button", { name: "Chạy Nhận xét chi tiết" });
    expect(feedbackBtn).not.toBeDisabled();
    fireEvent.click(feedbackBtn);
    expect(onRunDetailedFeedback).toHaveBeenCalledTimes(1);

    // EN language + isFeedbackDisabled === true
    currentLang = "en";
    rerender(
      <ChapterQuickCheckDialog
        open={true}
        onOpenChange={vi.fn()}
        initialTab="guide"
        chapterTitle="Chapter 1"
        canRun={true}
        isLoading={false}
        result={MOCK_RESULT}
        error={null}
        onRerun={onRerun}
        onRunDetailedFeedback={onRunDetailedFeedback}
        isFeedbackDisabled={true}
      />
    );
    expect(screen.getByText("5. Notes on Story Bible visibility")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run Detailed Feedback" })).toBeDisabled();
  });

  it("renders empty state, loading skeleton, and error state with retry cleanly", () => {
    const onRerun = vi.fn();

    const { rerender } = render(
      <ChapterQuickCheckDialog
        open={true}
        onOpenChange={vi.fn()}
        chapterTitle="Chương 1"
        canRun={false}
        isLoading={false}
        result={null}
        error={null}
        onRerun={onRerun}
        onRunDetailedFeedback={vi.fn()}
        isFeedbackDisabled={false}
      />
    );
    expect(screen.getByText("Chương chưa đủ nội dung để kiểm tra")).toBeInTheDocument();

    rerender(
      <ChapterQuickCheckDialog
        open={true}
        onOpenChange={vi.fn()}
        chapterTitle="Chương 1"
        canRun={true}
        isLoading={true}
        result={null}
        error={null}
        onRerun={onRerun}
        onRunDetailedFeedback={vi.fn()}
        isFeedbackDisabled={false}
      />
    );
    expect(screen.getByText("Đang chấm điểm chương bằng Decisions API...")).toBeInTheDocument();

    rerender(
      <ChapterQuickCheckDialog
        open={true}
        onOpenChange={vi.fn()}
        chapterTitle="Chương 1"
        canRun={true}
        isLoading={false}
        result={null}
        error="Dịch vụ tạm bận"
        onRerun={onRerun}
        onRunDetailedFeedback={vi.fn()}
        isFeedbackDisabled={false}
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Dịch vụ tạm bận");
  });

  it("TC-P1-14: supports ArrowRight/ArrowLeft/Home/End keyboard navigation with roving tabindex and aria-controls", () => {
    render(
      <ChapterQuickCheckDialog
        open={true}
        onOpenChange={vi.fn()}
        chapterTitle="Chương 1"
        canRun={true}
        isLoading={false}
        result={MOCK_RESULT}
        error={null}
        onRerun={vi.fn()}
        onRunDetailedFeedback={vi.fn()}
        isFeedbackDisabled={false}
      />
    );

    const resultsTab = screen.getByRole("tab", { name: "Kết quả" });
    const guideTab = screen.getByRole("tab", { name: "Hướng dẫn" });
    expect(resultsTab).toHaveAttribute("tabindex", "0");
    expect(guideTab).toHaveAttribute("tabindex", "-1");
    expect(resultsTab.getAttribute("aria-controls")).toBeTruthy();

    fireEvent.keyDown(resultsTab, { key: "ArrowRight" });
    expect(guideTab).toHaveAttribute("aria-selected", "true");
    expect(guideTab).toHaveAttribute("tabindex", "0");
    expect(resultsTab).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("tabpanel", { name: "Hướng dẫn" })).toBeInTheDocument();

    fireEvent.keyDown(guideTab, { key: "Home" });
    expect(resultsTab).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(resultsTab, { key: "End" });
    expect(guideTab).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(guideTab, { key: "ArrowLeft" });
    expect(resultsTab).toHaveAttribute("aria-selected", "true");
  });

  it("renders model dropdown (inherit + pinned gemini-decision-1 + recommended badge), scope controls, cap warning, Stop button, and Guide section 6", () => {
    const onChangeModelSelection = vi.fn();
    const onChangeScope = vi.fn();
    const onStop = vi.fn();

    const { rerender } = render(
      <ChapterQuickCheckDialog
        open={true}
        onOpenChange={vi.fn()}
        chapterTitle="Chương 1"
        canRun={true}
        isLoading={false}
        result={null}
        error={null}
        onRerun={vi.fn()}
        onRunDetailedFeedback={vi.fn()}
        isFeedbackDisabled={false}
        totalChapters={25}
        masterSelectedModel="gemini-4-hydrogen"
        modelSelection="inherit"
        onChangeModelSelection={onChangeModelSelection}
        resolvedModel={{
          selection: "inherit",
          effectiveModelId: "gemini-decision-1",
          evaluationMode: "decisions",
          maxChapters: 20,
        }}
        scope="all"
        onChangeScope={onChangeScope}
        rangeStart={1}
        rangeEnd={25}
        onChangeRangeStart={vi.fn()}
        onChangeRangeEnd={vi.fn()}
        scopePlan={{
          targets: [],
          totalInScope: 25,
          runnableCount: 25,
          skippedShortCount: 0,
          maxChapters: 20,
          exceedsCap: true,
          canRun: false,
        }}
        onStop={onStop}
      />
    );

    const select = screen.getByLabelText(viDict.novelcrafterQuickCheckModelLabel);
    expect(select).toBeInTheDocument();
    expect(screen.getByText(viDict.novelcrafterQuickCheckRecommendedBadge)).toBeInTheDocument();
    expect(
      screen.getByText(
        viDict.novelcrafterQuickCheckCapWarning.replace("{count}", "25").replace("{max}", "20")
      )
    ).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "gemini-decision-1" } });
    expect(onChangeModelSelection).toHaveBeenCalledWith("gemini-decision-1");

    // Stop button when loading
    rerender(
      <ChapterQuickCheckDialog
        open={true}
        onOpenChange={vi.fn()}
        chapterTitle="Chương 1"
        canRun={true}
        isLoading={true}
        result={null}
        error={null}
        onRerun={vi.fn()}
        onRunDetailedFeedback={vi.fn()}
        isFeedbackDisabled={false}
        totalChapters={5}
        masterSelectedModel="gemini-4-hydrogen"
        modelSelection="gemini-decision-1"
        onChangeModelSelection={onChangeModelSelection}
        resolvedModel={{
          selection: "gemini-decision-1",
          effectiveModelId: "gemini-decision-1",
          evaluationMode: "decisions",
          maxChapters: 20,
        }}
        scope="range"
        onChangeScope={onChangeScope}
        rangeStart={1}
        rangeEnd={5}
        onChangeRangeStart={vi.fn()}
        onChangeRangeEnd={vi.fn()}
        scopePlan={{
          targets: [],
          totalInScope: 5,
          runnableCount: 5,
          skippedShortCount: 0,
          maxChapters: 20,
          exceedsCap: false,
          canRun: true,
        }}
        onStop={onStop}
      />
    );
    const stopBtn = screen.getByRole("button", { name: viDict.stopBtn });
    fireEvent.click(stopBtn);
    expect(onStop).toHaveBeenCalledTimes(1);

    // Guide section 6
    fireEvent.click(screen.getByRole("tab", { name: viDict.novelcrafterQuickCheckTabGuide }));
    expect(screen.getByText(viDict.novelcrafterQuickCheckGuideModelsTitle)).toBeInTheDocument();
  });
});
