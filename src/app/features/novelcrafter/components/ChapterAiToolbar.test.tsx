// /app/features/novelcrafter/components/ChapterAiToolbar.test.tsx
import React, { useState } from "react";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import ChapterAiToolbar, { type ChapterAiToolbarProps } from "./ChapterAiToolbar";
import type { ActiveChapterToolMenu } from "./ChapterAiToolMenus";

const DICT: Record<string, string> = {
  novelcrafterDraftChapterBtn: "Viết bản nháp chương",
  novelcrafterSlotWrite: "Viết tiếp",
  novelcrafterSlotFeedback: "Nhận xét",
  novelcrafterSlotBrainstorm: "Gợi ý",
  novelcrafterSlotRewrite: "Viết lại",
  novelcrafterSlotExpand: "Mô tả & Mở rộng",
  novelcrafterMoreToolsBtn: "Công cụ khác",
  novelcrafterFeedbackPanelBtn: "Bảng nhận xét ({count})",
  novelcrafterFeedbackRunningBtn: "Đang nhận xét ({count})...",
  novelcrafterWriteMenuAria: "Tùy chọn viết tiếp",
  novelcrafterQuickCheckBtn: "Kiểm tra nhanh",
  novelcrafterQuickCheckSubtitle: "Đánh giá tức thì 6 tiêu chí bằng Decisions API",
};

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => DICT[key] ?? key,
    langs: ["vi", "en"] as const,
  }),
}));

vi.mock("./PromptSourceTooltip", () => ({
  default: ({ children }: { children: React.ReactElement }) => children,
}));

vi.mock("./ChapterAiToolMenus", () => ({
  default: ({ activeMenu }: { activeMenu: string }) => <div>menu:{activeMenu}</div>,
}));

function baseProps(overrides: Partial<ChapterAiToolbarProps> = {}): ChapterAiToolbarProps {
  return {
    activeMenu: null,
    onSelectMenu: vi.fn(),
    isStreaming: false,
    onStopStream: vi.fn(),
    selectedCharCount: 0,
    openFeedbackCount: 0,
    showFeedbackGutter: false,
    onToggleFeedbackGutter: vi.fn(),
    onRunFirstDraft: vi.fn(),
    onRunWrite: vi.fn(),
    onRunFeedback: vi.fn(),
    onRunBrainstorm: vi.fn(),
    ...overrides,
  };
}

function StatefulToolbar() {
  const [activeMenu, setActiveMenu] = useState<ActiveChapterToolMenu>(null);
  return <ChapterAiToolbar {...baseProps({ activeMenu, onSelectMenu: setActiveMenu })} />;
}

describe("ChapterAiToolbar (UX cleanup plan)", () => {
  beforeEach(() => {
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  afterEach(() => {
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  it("TC-U04: shows only chapter-level actions", () => {
    render(<ChapterAiToolbar {...baseProps()} />);
    expect(screen.getByRole("button", { name: "Viết bản nháp chương" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Viết tiếp" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nhận xét" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gợi ý" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bảng nhận xét (0)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Viết lại" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mô tả & Mở rộng" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Công cụ khác" })).toBeNull();
  });

  it("TC-U05: AI menus open in a popover that closes on re-click and on Escape with focus restored", async () => {
    const user = userEvent.setup();
    render(<StatefulToolbar />);
    const feedbackBtn = screen.getByRole("button", { name: "Nhận xét" });

    await user.click(feedbackBtn);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("menu:feedback")).toBeInTheDocument();
    expect(feedbackBtn).toHaveAttribute("aria-expanded", "true");
    expect(feedbackBtn.className).not.toMatch(/(^|\s)bg-\(--accent\)(\s|$)/);

    await user.click(feedbackBtn);
    expect(feedbackBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(feedbackBtn);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(feedbackBtn);
  });

  it("TC-U06: the feedback panel button shows the open item count", () => {
    render(<ChapterAiToolbar {...baseProps({ openFeedbackCount: 3 })} />);
    expect(screen.getByRole("button", { name: "Bảng nhận xét (3)" })).toBeInTheDocument();
  });

  it("renders Quick Check button and invokes onOpenQuickCheck when clicked", async () => {
    const user = userEvent.setup();
    const onOpenQuickCheck = vi.fn();
    render(<ChapterAiToolbar {...baseProps({ onOpenQuickCheck })} />);

    const quickCheckBtn = screen.getByRole("button", { name: "Kiểm tra nhanh" });
    await user.click(quickCheckBtn);
    expect(onOpenQuickCheck).toHaveBeenCalledTimes(1);
  });

  it("TC-M3-01: wraps toolbar groups cleanly without overflow-hidden or overflow-x-auto clipping", () => {
    render(
      <ChapterAiToolbar
        {...baseProps({
          onOpenQuickCheck: vi.fn(),
        })}
      />
    );

    const row = screen.getByTestId("chapter-ai-toolbar-row");
    const actions = screen.getByTestId("chapter-ai-toolbar-actions");
    const utilities = screen.getByTestId("chapter-ai-toolbar-utilities");

    for (const el of [row, actions, utilities]) {
      expect(el.className).toContain("flex-wrap");
      expect(el.className).not.toContain("overflow-x-auto");
      expect(el.className).not.toContain("flex-nowrap");
      expect(el.className).not.toContain("overflow-hidden");
    }

    expect(screen.getByRole("button", { name: "Viết bản nháp chương" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Viết tiếp" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nhận xét" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kiểm tra nhanh" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gợi ý" })).toBeInTheDocument();
  });

  it("shows busy indicator on Feedback button for all feedback modes and updates gutter button label for single-chapter feedback only", () => {
    const { rerender } = render(
      <ChapterAiToolbar {...baseProps({ isStreaming: true, openFeedbackCount: 2 })} />
    );

    // Single-chapter feedback: both buttons reflect running state
    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("r-fb-single", {
        feature: "feedback",
        feedbackMode: "line_editing",
        model: "gemini-2.5-flash",
        gemName: null,
        personaName: null,
      });
    });

    expect(screen.getByRole("button", { name: "Nhận xét" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Đang nhận xét (2)..." })).toHaveAttribute(
      "aria-busy",
      "true"
    );

    // Cross-chapter feedback: left button stays busy, right gutter button stays normal label
    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("r-fb-cross", {
        feature: "feedback",
        feedbackMode: "cross_chapter",
        model: "gemini-2.5-flash",
        gemName: null,
        personaName: null,
      });
    });
    rerender(<ChapterAiToolbar {...baseProps({ isStreaming: true, openFeedbackCount: 2 })} />);

    expect(screen.getByRole("button", { name: "Nhận xét" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Bảng nhận xét (2)" })).not.toHaveAttribute(
      "aria-busy"
    );
  });
});
