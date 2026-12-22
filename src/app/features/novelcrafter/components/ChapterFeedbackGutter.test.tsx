// /app/features/novelcrafter/components/ChapterFeedbackGutter.test.tsx
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FEEDBACK_OK_CATEGORY,
  FEEDBACK_OK_DEFAULT_SENTINEL,
} from "@/lib/features/novelcrafter/feedbackParser";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import type { NovelcrafterFeedbackItem } from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import ChapterFeedbackGutter from "./ChapterFeedbackGutter";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    withContext: () => ({
      error: vi.fn(),
      warn: vi.fn(),
      info: vi.fn(),
      debug: vi.fn(),
    }),
  },
}));

const OPEN_ITEM: NovelcrafterFeedbackItem = {
  id: "fb-1",
  quote: "Mưa rơi nhanh.",
  category: "Nhịp điệu",
  comment: "Có thể kéo dài thêm hình ảnh.",
  suggestion: "Mưa rơi chậm trên mái tôn rỉ.",
  status: "open",
  createdAt: 1700000000000,
};

const RESOLVED_ITEM: NovelcrafterFeedbackItem = {
  id: "fb-2",
  quote: "Anh bước vào.",
  category: "Từ ngữ",
  comment: "Đã rõ.",
  suggestion: "Anh khẽ bước vào phòng.",
  status: "resolved",
  createdAt: 1700000000000,
};

describe("ChapterFeedbackGutter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  afterEach(() => {
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  it("TC-P1-13: opens Radix More menu, uses single Accept button, separates resolved empty copy, and handles streaming/copy errors", async () => {
    const onAcceptSuggestion = vi.fn();
    const onReplyFeedback = vi.fn();
    const onResolveAll = vi.fn();
    const onClearAll = vi.fn();
    const toastErrorSpy = vi.spyOn(toast, "error").mockImplementation(() => "err-id");
    const writeText = vi.fn().mockRejectedValueOnce(new Error("Clipboard blocked"));
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const { rerender } = render(
      <ChapterFeedbackGutter
        feedbackItems={[OPEN_ITEM]}
        chapterContent="**Mưa** *rơi* nhanh."
        activeFeedbackId="fb-1"
        isStreaming={false}
        onSelectFeedback={vi.fn()}
        onAcceptSuggestion={onAcceptSuggestion}
        onDismissFeedback={vi.fn()}
        onRateFeedback={vi.fn()}
        onReplyFeedback={onReplyFeedback}
        onResolveAll={onResolveAll}
        onClearAll={onClearAll}
      />
    );

    const acceptBtns = screen.getAllByRole("button", { name: "novelcrafterFeedbackAcceptBtn" });
    expect(acceptBtns).toHaveLength(1);
    fireEvent.click(acceptBtns[0]);
    expect(onAcceptSuggestion).toHaveBeenCalledWith(OPEN_ITEM);

    // Copy rejection logs and shows localized toast
    fireEvent.click(screen.getByRole("button", { name: "copy" }));
    await waitFor(() => {
      expect(logger.error).toHaveBeenCalled();
      expect(toastErrorSpy).toHaveBeenCalledWith("novelcrafterCopyFailed");
    });

    // Radix DropdownMenu actions
    fireEvent.pointerDown(screen.getByRole("button", { name: "novelcrafterFeedbackMoreActions" }), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "novelcrafterFeedbackResolveAll" })
    );
    expect(onResolveAll).toHaveBeenCalledTimes(1);

    // Switch to resolved filter (empty) -> distinct resolved empty notice
    fireEvent.click(screen.getByRole("button", { name: /novelcrafterFeedbackResolved/ }));
    expect(screen.getByText("novelcrafterFeedbackResolvedEmpty")).toBeInTheDocument();

    // Streaming disables Reply input and submission
    fireEvent.click(screen.getByRole("button", { name: /novelcrafterFeedbackOpen/ }));
    rerender(
      <ChapterFeedbackGutter
        feedbackItems={[OPEN_ITEM, RESOLVED_ITEM]}
        chapterContent="Mưa rơi nhanh."
        activeFeedbackId="fb-1"
        isStreaming={true}
        onSelectFeedback={vi.fn()}
        onAcceptSuggestion={onAcceptSuggestion}
        onDismissFeedback={vi.fn()}
        onRateFeedback={vi.fn()}
        onReplyFeedback={onReplyFeedback}
        onResolveAll={onResolveAll}
        onClearAll={onClearAll}
      />
    );
    const replyBox = screen.getByRole("textbox", { name: "novelcrafterFeedbackReplyPlaceholder" });
    expect(replyBox).toBeDisabled();
    expect(screen.getByRole("button", { name: "novelcrafterFeedbackReplySubmit" })).toBeDisabled();
    fireEvent.keyDown(replyBox, { key: "Enter", ctrlKey: true });
    expect(onReplyFeedback).not.toHaveBeenCalled();

    // Resolved items hide Dismiss, Accept, and Reply box
    rerender(
      <ChapterFeedbackGutter
        feedbackItems={[RESOLVED_ITEM]}
        chapterContent="Anh bước vào."
        activeFeedbackId="fb-2"
        isStreaming={false}
        onSelectFeedback={vi.fn()}
        onAcceptSuggestion={onAcceptSuggestion}
        onDismissFeedback={vi.fn()}
        onRateFeedback={vi.fn()}
        onReplyFeedback={onReplyFeedback}
        onResolveAll={onResolveAll}
        onClearAll={onClearAll}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /novelcrafterFeedbackResolved/ }));
    expect(screen.queryByRole("button", { name: "novelcrafterFeedbackAcceptBtn" })).toBeNull();
    expect(screen.queryByRole("button", { name: "novelcrafterFeedbackDismissBtn" })).toBeNull();
    expect(
      screen.queryByRole("textbox", { name: "novelcrafterFeedbackReplyPlaceholder" })
    ).toBeNull();
  });

  it("renders green NO_ISSUES card with translated default comment and hides Apply/Copy suggestion buttons", () => {
    const okItem: NovelcrafterFeedbackItem = {
      id: "fb-ok-1",
      category: FEEDBACK_OK_CATEGORY,
      quote: "",
      comment: FEEDBACK_OK_DEFAULT_SENTINEL,
      suggestion: "",
      status: "open",
      createdAt: 1700000000000,
    };

    render(
      <ChapterFeedbackGutter
        feedbackItems={[okItem]}
        chapterContent="Nội dung chương đã ổn."
        activeFeedbackId={null}
        isStreaming={false}
        onSelectFeedback={vi.fn()}
        onAcceptSuggestion={vi.fn()}
        onDismissFeedback={vi.fn()}
        onRateFeedback={vi.fn()}
        onReplyFeedback={vi.fn()}
        onResolveAll={vi.fn()}
        onClearAll={vi.fn()}
      />
    );

    expect(screen.getByText("novelcrafterFeedbackNoIssuesBadge")).toBeInTheDocument();
    expect(screen.getByText("novelcrafterFeedbackNoIssuesDefaultComment")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "novelcrafterFeedbackAcceptBtn" })).toBeNull();
    expect(screen.queryByRole("button", { name: "copy" })).toBeNull();
  });

  it("auto-switches to open tab, hides empty state, shows streaming card, and calls onStopStream", () => {
    const onStopStream = vi.fn();
    render(
      <ChapterFeedbackGutter
        feedbackItems={[]}
        chapterContent="Nội dung chương."
        activeFeedbackId={null}
        isStreaming={false}
        onSelectFeedback={vi.fn()}
        onAcceptSuggestion={vi.fn()}
        onDismissFeedback={vi.fn()}
        onRateFeedback={vi.fn()}
        onReplyFeedback={vi.fn()}
        onResolveAll={vi.fn()}
        onClearAll={vi.fn()}
        onStopStream={onStopStream}
      />
    );

    // Switch to resolved first
    fireEvent.click(screen.getByRole("button", { name: /novelcrafterFeedbackResolved/ }));
    expect(screen.getByText("novelcrafterFeedbackResolvedEmpty")).toBeInTheDocument();

    // Start single-chapter feedback stream
    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("run-gutter-fb", {
        feature: "feedback",
        feedbackMode: "developmental",
        subLabel: "Feedback · Developmental",
        model: "gemini-2.5-pro",
        gemName: null,
        personaName: null,
      });
    });

    expect(screen.getByRole("button", { name: /novelcrafterFeedbackOpen/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByTestId("feedback-streaming-card")).toBeInTheDocument();
    expect(screen.queryByText("novelcrafterFeedbackTooltip")).toBeNull();
    expect(screen.queryByText("novelcrafterFeedbackResolvedEmpty")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "stopBtn" }));
    expect(onStopStream).toHaveBeenCalledTimes(1);
  });
});
