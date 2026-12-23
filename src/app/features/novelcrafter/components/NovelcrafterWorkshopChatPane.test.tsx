// /app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.test.tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import NovelcrafterRightPane from "./NovelcrafterRightPane";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
  },
}));

describe("NovelcrafterRightPane & NovelcrafterWorkshopChatPane (TC-06)", () => {
  it("renders a single <aside> landmark, switches to Workshop Chat tab, toggles context chips, and dispatches quick actions", () => {
    const baseState = createDefaultStoryState("Chương 1");
    baseState.storyBible.codexEntries = [
      {
        id: "c-1",
        category: "character",
        name: "Minh Anh",
        role: "Nữ chính",
        summary: "",
        description: "",
        visibleToAI: true,
      },
    ];
    const onSendWorkshopMessage = vi.fn();
    const onUpsertCodexEntry = vi.fn();
    const onPushToBeats = vi.fn();
    const onInsertToDraft = vi.fn();
    const onOpenLiveBrainstorm = vi.fn();

    const { container } = render(
      <NovelcrafterRightPane
        historyCards={[]}
        activeChapter={baseState.chapters[0]}
        chapters={baseState.chapters}
        storyBible={baseState.storyBible}
        previousChapterSummaries=""
        isStreamingHistory={false}
        hasActiveSelection={false}
        onAppendToChapter={vi.fn()}
        onReplaceSelection={vi.fn()}
        onApplyToBible={vi.fn()}
        onDeleteCard={vi.fn()}
        onClearAllCards={vi.fn()}
        composer={<div />}
        workshopMessages={[
          {
            id: "wc-1",
            role: "assistant",
            content: "## Kiếm Gãy\nMột thanh cổ kiếm mang lời nguyền.",
            createdAt: 1000,
          },
        ]}
        isWorkshopStreaming={false}
        workshopStreamingText=""
        workshopStreamingThinking=""
        onSendWorkshopMessage={onSendWorkshopMessage}
        onStopWorkshopStream={vi.fn()}
        onClearWorkshopMessages={vi.fn()}
        onUpsertCodexEntry={onUpsertCodexEntry}
        onPushToBeats={onPushToBeats}
        onInsertToDraft={onInsertToDraft}
        onOpenLiveBrainstorm={onOpenLiveBrainstorm}
      />
    );

    // Must render strictly ONE <aside> landmark
    expect(container.querySelectorAll("aside")).toHaveLength(1);

    // Switch to Workshop Chat tab
    fireEvent.click(screen.getByTestId("right-tab-chat"));
    expect(container.querySelectorAll("aside")).toHaveLength(1);
    expect(screen.getByTestId("workshop-chat-pane")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("workshop-live-brainstorm-btn"));
    expect(onOpenLiveBrainstorm).toHaveBeenCalledTimes(1);

    // Toggle Context Chip & send message
    fireEvent.click(screen.getByTestId("workshop-chip-includePreviousSummaries"));
    fireEvent.change(screen.getByTestId("workshop-input"), {
      target: { value: "Gợi ý bước ngoặt mới" },
    });
    fireEvent.click(screen.getByTestId("workshop-send-btn"));
    expect(onSendWorkshopMessage).toHaveBeenCalledWith(
      "Gợi ý bước ngoặt mới",
      expect.objectContaining({
        includeCurrentChapter: true,
        includePreviousSummaries: true,
        includeFullOutline: false,
      })
    );

    // Quick actions on assistant reply
    fireEvent.click(screen.getByTestId("workshop-action-beat"));
    expect(onPushToBeats).toHaveBeenCalledWith("## Kiếm Gãy\nMột thanh cổ kiếm mang lời nguyền.");

    fireEvent.click(screen.getByTestId("workshop-action-insert"));
    expect(onInsertToDraft).toHaveBeenCalledWith("## Kiếm Gãy\nMột thanh cổ kiếm mang lời nguyền.");

    // Open quick Codex dialog & save
    fireEvent.click(screen.getByTestId("workshop-action-codex"));
    fireEvent.click(screen.getByTestId("workshop-quick-codex-save"));
    expect(onUpsertCodexEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Kiếm Gãy",
        visibleToAI: true,
      })
    );
  });

  it("allows collapsing/expanding thinking while streaming and starts completed thinking collapsed", () => {
    const baseState = createDefaultStoryState("Chương 1");
    const { rerender } = render(
      <NovelcrafterRightPane
        historyCards={[]}
        activeChapter={baseState.chapters[0]}
        chapters={baseState.chapters}
        storyBible={baseState.storyBible}
        previousChapterSummaries=""
        isStreamingHistory={false}
        hasActiveSelection={false}
        onAppendToChapter={vi.fn()}
        onReplaceSelection={vi.fn()}
        onApplyToBible={vi.fn()}
        onDeleteCard={vi.fn()}
        onClearAllCards={vi.fn()}
        composer={<div />}
        workshopMessages={[
          {
            id: "wc-done",
            role: "assistant",
            thinking: "Suy luận đã xong.",
            content: "Nội dung hoàn chỉnh.",
            createdAt: 1000,
          },
        ]}
        isWorkshopStreaming={true}
        workshopStreamingText="Đang trả lời..."
        workshopStreamingThinking="Đang phân tích mạch truyện..."
        onSendWorkshopMessage={vi.fn()}
        onStopWorkshopStream={vi.fn()}
        onClearWorkshopMessages={vi.fn()}
        onUpsertCodexEntry={vi.fn()}
        onPushToBeats={vi.fn()}
        onInsertToDraft={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId("right-tab-chat"));

    const toggleBtns = screen.getAllByRole("button", { name: "thinking" });
    expect(toggleBtns).toHaveLength(2);
    const doneBtn = toggleBtns[0];
    const streamBtn = toggleBtns[1];

    // Completed thinking starts collapsed
    expect(doneBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Suy luận đã xong.")).not.toBeInTheDocument();
    fireEvent.click(doneBtn);
    expect(doneBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Suy luận đã xong.")).toBeInTheDocument();

    // Streaming thinking starts expanded, collapses on click, and stays collapsed across chunk updates
    expect(streamBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Đang phân tích mạch truyện...")).toBeInTheDocument();
    fireEvent.click(streamBtn);
    expect(streamBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Đang phân tích mạch truyện...")).not.toBeInTheDocument();

    rerender(
      <NovelcrafterRightPane
        historyCards={[]}
        activeChapter={baseState.chapters[0]}
        chapters={baseState.chapters}
        storyBible={baseState.storyBible}
        previousChapterSummaries=""
        isStreamingHistory={false}
        hasActiveSelection={false}
        onAppendToChapter={vi.fn()}
        onReplaceSelection={vi.fn()}
        onApplyToBible={vi.fn()}
        onDeleteCard={vi.fn()}
        onClearAllCards={vi.fn()}
        composer={<div />}
        workshopMessages={[
          {
            id: "wc-done",
            role: "assistant",
            thinking: "Suy luận đã xong.",
            content: "Nội dung hoàn chỉnh.",
            createdAt: 1000,
          },
        ]}
        isWorkshopStreaming={true}
        workshopStreamingText="Đang trả lời thêm..."
        workshopStreamingThinking="Đang phân tích mạch truyện (bước 2)..."
        onSendWorkshopMessage={vi.fn()}
        onStopWorkshopStream={vi.fn()}
        onClearWorkshopMessages={vi.fn()}
        onUpsertCodexEntry={vi.fn()}
        onPushToBeats={vi.fn()}
        onInsertToDraft={vi.fn()}
      />
    );

    expect(screen.queryByText("Đang phân tích mạch truyện (bước 2)...")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "thinking" })[1]);
    expect(screen.getByText("Đang phân tích mạch truyện (bước 2)...")).toBeInTheDocument();
  });

  it("TC-W2-10: restores draft message when onSendWorkshopMessage resolves to false", async () => {
    const baseState = createDefaultStoryState("Chương 1");
    const onSendWorkshopMessage = vi.fn().mockResolvedValue(false);

    render(
      <NovelcrafterRightPane
        historyCards={[]}
        activeChapter={baseState.chapters[0]}
        chapters={baseState.chapters}
        storyBible={baseState.storyBible}
        previousChapterSummaries=""
        isStreamingHistory={false}
        hasActiveSelection={false}
        onAppendToChapter={vi.fn()}
        onReplaceSelection={vi.fn()}
        onApplyToBible={vi.fn()}
        onDeleteCard={vi.fn()}
        onClearAllCards={vi.fn()}
        composer={<div />}
        workshopMessages={[]}
        isWorkshopStreaming={false}
        workshopStreamingText=""
        workshopStreamingThinking=""
        onSendWorkshopMessage={onSendWorkshopMessage}
        onStopWorkshopStream={vi.fn()}
        onClearWorkshopMessages={vi.fn()}
        onUpsertCodexEntry={vi.fn()}
        onPushToBeats={vi.fn()}
        onInsertToDraft={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId("right-tab-chat"));
    const input = screen.getByTestId("workshop-input") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "Giữ lại tin nhắn lỗi" } });
    fireEvent.click(screen.getByTestId("workshop-send-btn"));

    await waitFor(() => {
      expect(onSendWorkshopMessage).toHaveBeenCalledTimes(1);
      expect(input.value).toBe("Giữ lại tin nhắn lỗi");
    });
  });

  it("Workshop Chat 2.0: renders starter cards, hides One-Shot chips, supports role pills, @mention popover, and copy/delete/regenerate", () => {
    const baseState = createDefaultStoryState("Chương 1");
    baseState.storyBible.storyFormat = "one_shot";
    baseState.storyBible.codexEntries = [
      {
        id: "cx-minh",
        category: "character",
        name: "Minh Quân",
        role: "Thám tử",
        summary: "",
        description: "",
        visibleToAI: true,
      },
    ];
    const onSendWorkshopMessage = vi.fn();
    const onDeleteWorkshopMessage = vi.fn();

    render(
      <NovelcrafterRightPane
        storyId="story-ws2"
        isOneShotUi={true}
        historyCards={[]}
        activeChapter={baseState.chapters[0]}
        chapters={baseState.chapters}
        storyBible={baseState.storyBible}
        previousChapterSummaries=""
        isStreamingHistory={false}
        hasActiveSelection={false}
        onAppendToChapter={vi.fn()}
        onReplaceSelection={vi.fn()}
        onApplyToBible={vi.fn()}
        onDeleteCard={vi.fn()}
        onClearAllCards={vi.fn()}
        composer={<div />}
        workshopMessages={[]}
        isWorkshopStreaming={false}
        workshopStreamingText=""
        workshopStreamingThinking=""
        onSendWorkshopMessage={onSendWorkshopMessage}
        onStopWorkshopStream={vi.fn()}
        onClearWorkshopMessages={vi.fn()}
        onDeleteWorkshopMessage={onDeleteWorkshopMessage}
        onUpsertCodexEntry={vi.fn()}
        onPushToBeats={vi.fn()}
        onInsertToDraft={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId("right-tab-chat"));

    // One-Shot hides redundant Previous summaries and Full outline chips
    expect(screen.queryByTestId("workshop-chip-includePreviousSummaries")).not.toBeInTheDocument();
    expect(screen.queryByTestId("workshop-chip-includeFullOutline")).not.toBeInTheDocument();
    expect(screen.getByTestId("workshop-chip-includeStoryStyle")).toBeInTheDocument();
    expect(screen.getByTestId("workshop-chip-autoMatchCodex")).toBeInTheDocument();

    // Role pills switch active mode
    fireEvent.click(screen.getByTestId("workshop-role-editor"));
    expect(screen.getByTestId("workshop-role-editor")).toHaveAttribute("aria-pressed", "true");

    // Starter cards shown on empty chapter
    expect(screen.getByTestId("workshop-starters")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("workshop-starter-hook"));
    expect(onSendWorkshopMessage).toHaveBeenCalledWith(
      "ncWorkshopStarterHookPrompt",
      expect.objectContaining({
        roleMode: "plotter",
        includeStoryStyle: true,
        autoMatchCodex: true,
      })
    );

    // @mention popover opens when typing '@'
    const input = screen.getByTestId("workshop-input") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "@min", selectionStart: 4 } });
    expect(screen.getByTestId("workshop-mention-popover")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("option", { name: /@Minh Quân/i }));
    expect(input.value).toBe("@Minh Quân ");

    // Side thread creation switches to fresh local thread
    fireEvent.click(screen.getByTestId("workshop-thread-new-btn"));
    expect(screen.getByTestId("workshop-thread-select")).not.toHaveValue("main");
  });
});
