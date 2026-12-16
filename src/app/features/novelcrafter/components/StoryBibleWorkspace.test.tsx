// /app/features/novelcrafter/components/StoryBibleWorkspace.test.tsx
import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { confirm } from "@/lib/store/confirmStore";
import { StoryBibleSchema } from "@/lib/features/novelcrafter/types";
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
});
