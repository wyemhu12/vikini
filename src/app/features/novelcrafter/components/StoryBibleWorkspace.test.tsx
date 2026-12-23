// /app/features/novelcrafter/components/StoryBibleWorkspace.test.tsx
import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { confirm } from "@/lib/store/confirmStore";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import { StoryBibleSchema, type NovelcrafterChapter } from "@/lib/features/novelcrafter/types";
import StoryBibleWorkspace from "./StoryBibleWorkspace";

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: vi.fn(),
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("StoryBibleWorkspace Unified Codex (TC-13)", () => {
  afterEach(() => {
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  it("renders under the page h1: title h2, overview sections h3, and Unified Codex workspace", () => {
    render(
      <StoryBibleWorkspace
        storyBible={StoryBibleSchema.parse({})}
        onUpdateStoryBible={vi.fn()}
        embedded={false}
        onClose={vi.fn()}
        isStreaming={false}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
      />
    );
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
    expect(
      screen.getByRole("heading", { level: 2, name: "novelcrafterStoryBibleTitle" })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 3 }).length).toBeGreaterThan(1);
  });

  it("shows TOC counts for Unified Codex and edits codexEntries directly without dual textareas", () => {
    const storyBible = StoryBibleSchema.parse({
      braindumpVisibleToAI: false,
      codexEntries: [
        {
          id: "c1",
          category: "character",
          name: "Ông Tư",
          role: "Lái đò",
          summary: "Chậm rãi",
          description: "Giữ bến đò cũ.",
          visibleToAI: true,
        },
      ],
    });

    render(
      <StoryBibleWorkspace
        storyBible={storyBible}
        onUpdateStoryBible={vi.fn()}
        embedded={false}
        onClose={vi.fn()}
        isStreaming={false}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
      />
    );

    const toc = screen.getByRole("complementary", { name: "novelcrafterBibleTocAria" });
    expect(within(toc).getByTestId("bible-toc-hidden-braindump")).toBeInTheDocument();
    expect(within(toc).getByTestId("bible-toc-count-codex")).toHaveTextContent("1");

    fireEvent.click(screen.getByTestId("codex-card-c1"));
    expect(screen.getByTestId("codex-detail-c1")).toBeInTheDocument();
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1);
  });

  it("shows streaming banner only when isStreaming && onStopStream and confirms codex delete", async () => {
    const onStopStream = vi.fn();
    const onUpdateStoryBible = vi.fn();
    const storyBible = StoryBibleSchema.parse({
      codexEntries: [
        {
          id: "c1",
          category: "character",
          name: "Ông Tư",
          role: "Lái đò",
          summary: "",
          description: "",
          visibleToAI: true,
        },
      ],
    });
    vi.mocked(confirm).mockResolvedValueOnce(true);

    const { rerender } = render(
      <StoryBibleWorkspace
        storyBible={storyBible}
        onUpdateStoryBible={onUpdateStoryBible}
        embedded={false}
        onClose={vi.fn()}
        isStreaming={false}
        isLoadLocked={true}
        onStopStream={onStopStream}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.queryByText("novelcrafterBibleStreamingBanner")).toBeNull();

    rerender(
      <StoryBibleWorkspace
        storyBible={storyBible}
        onUpdateStoryBible={onUpdateStoryBible}
        embedded={false}
        onClose={vi.fn()}
        isStreaming={true}
        isLoadLocked={false}
        onStopStream={onStopStream}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByText("novelcrafterBibleStreamingBanner")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /stopBtn/i }));
    expect(onStopStream).toHaveBeenCalledTimes(1);

    rerender(
      <StoryBibleWorkspace
        storyBible={storyBible}
        onUpdateStoryBible={onUpdateStoryBible}
        embedded={false}
        onClose={vi.fn()}
        isStreaming={false}
        isLoadLocked={false}
        onStopStream={onStopStream}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
      />
    );
    fireEvent.click(screen.getByTestId("codex-card-c1"));
    const detail = screen.getByTestId("codex-detail-c1");
    fireEvent.click(within(detail).getAllByRole("button", { name: "delete" })[0]!);
    await waitFor(() => {
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ variant: "danger" }));
      expect(onUpdateStoryBible).toHaveBeenCalledWith(
        expect.objectContaining({ codexEntries: [], codexMigrated: true })
      );
    });
  });

  it("shows pinned banner, per-card streaming status card, auto-opens collapsed target, and displays rewrite hints", () => {
    const onStopStream = vi.fn();
    const storyBible = StoryBibleSchema.parse({ synopsis: "" });
    const chapters: NovelcrafterChapter[] = [
      {
        id: "ch-1",
        title: "Chapter 1",
        scenes: "",
        extraInstructions: "",
        content: "The Rustbucket rolled down the desert highway.",
        feedbackItems: [],
        updatedAt: 1000,
      },
    ];

    const { rerender } = render(
      <StoryBibleWorkspace
        storyBible={storyBible}
        chapters={chapters}
        onUpdateStoryBible={vi.fn()}
        embedded={false}
        onClose={vi.fn()}
        isStreaming={false}
        onStopStream={onStopStream}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
      />
    );

    const synopsisSection = document.getElementById("bible-section-synopsis")!;
    // Collapse synopsis first, then start streaming to confirm auto-open
    const toggleBtn = within(synopsisSection).getByRole("button", {
      name: /novelcrafterSynopsisLabel/i,
    });
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");

    // Open rewrite bar and confirm written-chapters hint appears and Run is enabled
    fireEvent.click(
      within(synopsisSection).getByRole("button", { name: /novelcrafterRewriteBtn/i })
    );
    expect(
      within(synopsisSection).getByText("novelcrafterBibleRewriteChaptersHint")
    ).toBeInTheDocument();
    expect(
      within(synopsisSection).getByRole("button", { name: "novelcrafterRunAction" })
    ).not.toBeDisabled();

    // Start streaming into synopsis
    act(() => {
      useNovelcrafterStreamStore.getState().beginStreamRun("run-syn-1", {
        feature: "bible",
        bibleTarget: "synopsis",
        actionMode: "rewrite",
        subLabel: "Rewrite: Synopsis",
        model: "gemini-2.5-pro",
        gemName: null,
        personaName: null,
      });
    });

    rerender(
      <StoryBibleWorkspace
        storyBible={storyBible}
        chapters={chapters}
        onUpdateStoryBible={vi.fn()}
        embedded={false}
        onClose={vi.fn()}
        isStreaming={true}
        onStopStream={onStopStream}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("bible-pinned-streaming-banner")).toBeInTheDocument();
    expect(screen.getByTestId("bible-streaming-card-synopsis")).toBeInTheDocument();
    expect(
      within(synopsisSection).getByRole("button", { name: /novelcrafterRewritingBtn/i })
    ).toHaveAttribute("aria-busy", "true");
  });

  it("disables Run button with accessible hint when rewriting an empty section with no written chapters", () => {
    render(
      <StoryBibleWorkspace
        storyBible={StoryBibleSchema.parse({ synopsis: "" })}
        chapters={[]}
        onUpdateStoryBible={vi.fn()}
        embedded={false}
        onClose={vi.fn()}
        isStreaming={false}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
      />
    );

    const synopsisSection = document.getElementById("bible-section-synopsis")!;
    fireEvent.click(
      within(synopsisSection).getByRole("button", { name: /novelcrafterRewriteBtn/i })
    );
    const runBtn = within(synopsisSection).getByRole("button", { name: "novelcrafterRunAction" });
    expect(runBtn).toBeDisabled();
    expect(runBtn).toHaveAttribute("aria-describedby");
    expect(
      within(synopsisSection).getByText("novelcrafterBibleRewriteNeedInputHint")
    ).toBeInTheDocument();
  });
});
