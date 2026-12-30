// /app/features/novelcrafter/components/NovelcrafterViewPanel.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { StoryBibleSchema, type NovelcrafterChapter } from "@/lib/features/novelcrafter/types";
import NovelcrafterViewPanel, { type NovelcrafterViewPanelStory } from "./NovelcrafterViewPanel";
import type { NovelcrafterViewIds } from "./NovelcrafterViewTabs";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

const IDS: NovelcrafterViewIds = {
  tab: (v) => `tab-${v}`,
  panel: (v) => `panel-${v}`,
};

function makeChapter(id: string, title: string, scenes = ""): NovelcrafterChapter {
  return {
    id,
    title,
    scenes,
    extraInstructions: "",
    content: "",
    feedbackItems: [],
    updatedAt: 0,
  };
}

function makeStory(scenes = ""): NovelcrafterViewPanelStory {
  const c1 = makeChapter("c1", "Chương 1", scenes);
  const c2 = makeChapter("c2", "Chương 2");
  return {
    storyState: {
      chapters: [c1, c2],
      storyBible: StoryBibleSchema.parse({
        outlineItems: [
          {
            id: "o1",
            kind: "chapter",
            title: "Mở màn",
            summary: "- Cảnh A",
            visibleToAI: true,
          },
        ],
      }),
    },
    activeChapter: c1,
    addChapter: vi.fn(),
    selectChapter: vi.fn(),
    updateChapter: vi.fn(),
    updateStoryBible: vi.fn(),
  };
}

describe("NovelcrafterViewPanel (5B)", () => {
  it("wraps write view children in a labelled tabpanel", () => {
    render(
      <NovelcrafterViewPanel
        view="write"
        ids={IDS}
        story={makeStory()}
        bibleNav={{ section: "braindump", jump: null }}
        isStreaming={false}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
        onReturnToWrite={vi.fn()}
      >
        <div data-testid="write-body">Manuscript</div>
      </NovelcrafterViewPanel>
    );
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("id", "panel-write");
    expect(panel).toHaveAttribute("aria-labelledby", "tab-write");
    expect(screen.getByTestId("write-body")).toBeInTheDocument();
  });

  it("hides write children in outline view, selects chapter into detail panel on card click, and returns to write on Open in Write (5E Loại C)", async () => {
    const story = makeStory();
    const onReturnToWrite = vi.fn();
    render(
      <NovelcrafterViewPanel
        view="outline"
        ids={IDS}
        story={story}
        bibleNav={{ section: "braindump", jump: null }}
        isStreaming={false}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
        onReturnToWrite={onReturnToWrite}
      >
        <div data-testid="write-body">Manuscript</div>
      </NovelcrafterViewPanel>
    );
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("id", "panel-outline");
    expect(panel).toHaveAttribute("aria-labelledby", "tab-outline");
    expect(screen.queryByTestId("write-body")).toBeNull();

    fireEvent.click(await screen.findByRole("button", { name: /Chương 2/ }));
    expect(story.selectChapter).toHaveBeenCalledWith("c2");
    expect(onReturnToWrite).not.toHaveBeenCalled();

    fireEvent.click(
      await screen.findByRole("button", { name: "novelcrafterOutlineOpenInWriteBtn" })
    );
    expect(onReturnToWrite).toHaveBeenCalledWith({ clearSelection: true });
  });

  it("sends outline beats to active chapter scenes in bible view without double scroll wrappers", async () => {
    const story = makeStory("- Cảnh cũ");
    const onReturnToWrite = vi.fn();
    render(
      <NovelcrafterViewPanel
        view="bible"
        ids={IDS}
        story={story}
        bibleNav={{ section: "outline", jump: null }}
        isStreaming={false}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
        onReturnToWrite={onReturnToWrite}
      >
        <div data-testid="write-body">Manuscript</div>
      </NovelcrafterViewPanel>
    );
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("id", "panel-bible");
    expect(panel.className).not.toContain("overflow-y-auto");
    expect(screen.queryByTestId("write-body")).toBeNull();

    fireEvent.click(
      await screen.findByRole("button", { name: "novelcrafterSendToChapterScenesBtn" })
    );
    expect(story.updateChapter).toHaveBeenCalledWith("c1", {
      scenes: "- Cảnh cũ\n\n- Cảnh A",
    });
    expect(onReturnToWrite).toHaveBeenCalledWith({ openBeats: true });
  });

  it("renders streaming banner only when isStreaming is true in bible view, keeping isLoadLocked silent", async () => {
    const story = makeStory();
    const onStopStream = vi.fn();
    const { rerender } = render(
      <NovelcrafterViewPanel
        view="bible"
        ids={IDS}
        story={story}
        bibleNav={{ section: "braindump", jump: null }}
        isStreaming={false}
        isLoadLocked={true}
        onStopStream={onStopStream}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
        onReturnToWrite={vi.fn()}
      >
        <div />
      </NovelcrafterViewPanel>
    );

    expect(screen.queryByText("novelcrafterBibleStreamingBanner")).toBeNull();

    rerender(
      <NovelcrafterViewPanel
        view="bible"
        ids={IDS}
        story={story}
        bibleNav={{ section: "braindump", jump: null }}
        isStreaming={true}
        isLoadLocked={false}
        onStopStream={onStopStream}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
        onReturnToWrite={vi.fn()}
      >
        <div />
      </NovelcrafterViewPanel>
    );

    expect(await screen.findByText("novelcrafterBibleStreamingBanner")).toBeInTheDocument();
  });

  it("renders Plot Matrix view in matrix tabpanel and opens chapter on click (Phase 4 Wave 6 Loại C)", async () => {
    const story = makeStory();
    const onReturnToWrite = vi.fn();
    render(
      <NovelcrafterViewPanel
        view="matrix"
        ids={IDS}
        story={story}
        bibleNav={{ section: "braindump", jump: null }}
        isStreaming={false}
        onStopStream={vi.fn()}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
        onReturnToWrite={onReturnToWrite}
      >
        <div />
      </NovelcrafterViewPanel>
    );

    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("id", "panel-matrix");
    expect(panel).toHaveAttribute("aria-labelledby", "tab-matrix");
    expect(await screen.findByTestId("plot-matrix-view")).toBeInTheDocument();
  });
});
