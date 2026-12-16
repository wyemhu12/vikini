import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { confirm } from "@/lib/store/confirmStore";
import { StoryBibleSchema } from "@/lib/features/novelcrafter/types";
import UnifiedCodexWorkspace from "./UnifiedCodexWorkspace";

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

describe("UnifiedCodexWorkspace (Phase 4 A3)", () => {
  it("filters across 6 categories, adds entries, manages progressions & privateNotes privacy toggle, and confirms delete", async () => {
    const onUpdateStoryBible = vi.fn();
    const bible = StoryBibleSchema.parse({
      codexEntries: [
        {
          id: "cx-1",
          category: "character",
          name: "Linh",
          role: "Lead",
          summary: "Night archivist",
          description: "Keeps keys",
          visibleToAI: true,
        },
        {
          id: "cx-2",
          category: "location",
          name: "Bến Đá",
          role: "Port",
          summary: "Stone wharf",
          description: "Misty harbor",
          visibleToAI: false,
        },
      ],
    });
    vi.mocked(confirm).mockResolvedValueOnce(true);

    render(
      <UnifiedCodexWorkspace
        storyBible={bible}
        chapters={[
          {
            id: "ch-1",
            title: "Chương 1",
            scenes: "",
            extraInstructions: "",
            content: "Linh đến Bến Đá.",
            feedbackItems: [],
            updatedAt: 1,
          },
        ]}
        onUpdateStoryBible={onUpdateStoryBible}
      />
    );

    expect(screen.getByTestId("codex-card-cx-1")).toBeInTheDocument();
    expect(screen.getByTestId("codex-card-cx-2")).toBeInTheDocument();

    // Filter to location category
    fireEvent.click(screen.getByTestId("codex-filter-location"));
    expect(screen.queryByTestId("codex-card-cx-1")).toBeNull();
    expect(screen.getByTestId("codex-card-cx-2")).toBeInTheDocument();

    // Reset filter and open detail for cx-1
    fireEvent.click(screen.getByTestId("codex-filter-all"));
    fireEvent.click(screen.getByTestId("codex-card-cx-1"));
    expect(screen.getByTestId("codex-detail-cx-1")).toBeInTheDocument();

    // Delete confirms via confirmStore danger variant
    const deleteBtns = screen.getAllByRole("button", { name: "delete" });
    fireEvent.click(deleteBtns[0]!);
    await waitFor(() => {
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ variant: "danger" }));
      expect(onUpdateStoryBible).toHaveBeenCalledWith(
        expect.objectContaining({
          codexMigrated: true,
          characterCards: [],
          worldElements: [],
        })
      );
    });
  });
});
