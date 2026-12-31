// /app/features/novelcrafter/components/NovelcrafterHistoryPane.test.tsx
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NovelcrafterHistoryCard } from "@/lib/features/novelcrafter/types";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import NovelcrafterHistoryPane from "./NovelcrafterHistoryPane";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

vi.mock("./NovelcrafterHistoryCardItem", () => ({
  default: () => <div data-testid="history-card" />,
}));

vi.mock("./NovelcrafterCardMetaBadges", () => ({
  default: ({ model }: { model?: string }) => <div data-testid="meta-badges">{model ?? ""}</div>,
}));

describe("NovelcrafterHistoryPane — 60fps leaf subscription (TC-W2B-11)", () => {
  beforeEach(() => {
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  afterEach(() => {
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  it("renders live streaming updates directly from useNovelcrafterStreamStore without re-rendering parent", () => {
    let parentRenderCount = 0;

    function ParentHarness() {
      parentRenderCount += 1;
      return (
        <NovelcrafterHistoryPane
          historyCards={[]}
          isStreaming={false}
          hasActiveSelection={false}
          onAppendToChapter={vi.fn()}
          onReplaceSelection={vi.fn()}
          onApplyToBible={vi.fn()}
          onDeleteCard={vi.fn()}
          onClearAllCards={vi.fn()}
        />
      );
    }

    render(<ParentHarness />);
    expect(parentRenderCount).toBe(1);
    expect(screen.getByText("novelcrafterHistoryEmpty")).toBeInTheDocument();

    act(() => {
      const store = useNovelcrafterStreamStore.getState();
      store.beginStreamRun("run-1", {
        feature: "write",
        subLabel: "Auto Write",
        model: "gemini-3.8-flash",
        gemName: null,
        personaName: null,
      });
      store.flushStreamSnapshot("run-1", "Chunk 1", "Think 1");
    });

    expect(screen.getByText("Auto Write")).toBeInTheDocument();
    expect(screen.getByText("Think 1")).toBeInTheDocument();
    expect(screen.getByText("Chunk 1")).toBeInTheDocument();
    const logRegion = screen.getByRole("log");
    expect(logRegion).toHaveAttribute("aria-live", "off");
    const streamingTextEl = screen.getByText("Chunk 1");
    expect(streamingTextEl.closest('[role="log"]')).toBeNull();
    expect(streamingTextEl.closest('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByTestId("novelcrafter-stream-announcer")).toHaveTextContent(
      "a11yStreamResponding"
    );
    expect(parentRenderCount).toBe(1);

    // User can collapse thinking while streaming, and it stays collapsed across updates
    const thinkingBtn = screen.getByRole("button", { name: "thinking" });
    expect(thinkingBtn).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(thinkingBtn);
    expect(thinkingBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Think 1")).not.toBeInTheDocument();

    act(() => {
      useNovelcrafterStreamStore.getState().flushStreamSnapshot("run-1", "Chunk 2", "Think 2");
    });

    expect(screen.getByText("Chunk 2")).toBeInTheDocument();
    expect(screen.queryByText("Chunk 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Think 2")).not.toBeInTheDocument();
    expect(parentRenderCount).toBe(1);

    // User can re-expand thinking while streaming
    fireEvent.click(thinkingBtn);
    expect(thinkingBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Think 2")).toBeInTheDocument();

    act(() => {
      useNovelcrafterStreamStore.getState().finishStreamRun("run-1");
    });

    expect(screen.queryByText("Chunk 2")).not.toBeInTheDocument();
    expect(parentRenderCount).toBe(1);
  });

  it("exposes aria-pressed on chapterScope and expand-all toggle buttons", () => {
    const sampleCards: NovelcrafterHistoryCard[] = [
      {
        id: "c1",
        feature: "write",
        subLabel: "Auto Write",
        content: "Card 1",
        model: "gemini-2.5-flash",
        chapterId: "chap-1",
        createdAt: 1000,
      },
      {
        id: "c2",
        feature: "write",
        subLabel: "Auto Write",
        content: "Card 2",
        model: "gemini-2.5-flash",
        chapterId: "chap-2",
        createdAt: 2000,
      },
    ];

    render(
      <NovelcrafterHistoryPane
        historyCards={sampleCards}
        activeChapterId="chap-1"
        isStreaming={false}
        hasActiveSelection={false}
        onAppendToChapter={vi.fn()}
        onReplaceSelection={vi.fn()}
        onApplyToBible={vi.fn()}
        onDeleteCard={vi.fn()}
        onClearAllCards={vi.fn()}
      />
    );

    const scopeBtn = screen.getByRole("button", { name: "novelcrafterHistoryFilterAll" });
    expect(scopeBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(scopeBtn);
    expect(
      screen.getByRole("button", { name: "novelcrafterHistoryFilterChapter" })
    ).toHaveAttribute("aria-pressed", "true");

    const expandAllBtn = screen.getByRole("button", { name: "novelcrafterExpandAllCards" });
    expect(expandAllBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(expandAllBtn);
    expect(screen.getByRole("button", { name: "novelcrafterCollapseAllCards" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("omits outer <aside> landmark when embedded=true inside NovelcrafterRightPane", () => {
    const { container } = render(
      <NovelcrafterHistoryPane
        historyCards={[]}
        isStreaming={false}
        hasActiveSelection={false}
        onAppendToChapter={vi.fn()}
        onReplaceSelection={vi.fn()}
        onApplyToBible={vi.fn()}
        onDeleteCard={vi.fn()}
        onClearAllCards={vi.fn()}
        embedded
      />
    );
    expect(container.querySelector("aside")).toBeNull();
  });

  it("keeps story-wide cards without chapterId visible under the active chapter filter", () => {
    const cards: NovelcrafterHistoryCard[] = [
      {
        id: "chap-card",
        feature: "write",
        subLabel: "Auto Write",
        content: "Chapter card",
        model: "gemini-4-hydrogen",
        chapterId: "chap-1",
        createdAt: 1000,
      },
      {
        id: "other-chap-card",
        feature: "write",
        subLabel: "Auto Write",
        content: "Other chapter card",
        model: "gemini-4-hydrogen",
        chapterId: "chap-2",
        createdAt: 2000,
      },
      {
        id: "story-wide-card",
        feature: "rewrite",
        subSlot: "feedback",
        subLabel: "Cross-chapter",
        content: "Arc analysis",
        model: "gemini-4-hydrogen",
        createdAt: 3000,
      },
    ];

    render(
      <NovelcrafterHistoryPane
        historyCards={cards}
        activeChapterId="chap-1"
        isStreaming={false}
        hasActiveSelection={false}
        onAppendToChapter={vi.fn()}
        onReplaceSelection={vi.fn()}
        onApplyToBible={vi.fn()}
        onDeleteCard={vi.fn()}
        onClearAllCards={vi.fn()}
      />
    );

    // Default filter is all (3 cards); toggle to chapter -> shows chap-1 and story-wide, hides chap-2
    expect(screen.getAllByTestId("history-card")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "novelcrafterHistoryFilterAll" }));
    expect(screen.getAllByTestId("history-card")).toHaveLength(2);
  });
});
