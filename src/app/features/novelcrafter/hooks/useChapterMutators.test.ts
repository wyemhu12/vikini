// /app/features/novelcrafter/hooks/useChapterMutators.test.ts
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { useChapterMutators } from "./useChapterMutators";

describe("useChapterMutators (TC-A2-01)", () => {
  it("passes dirtyChapterId: undefined for multi-chapter batchUpdateChaptersContent and dirtyChapterId for single chapter", () => {
    const base = createDefaultStoryState("Chương 1");
    base.chapters.push({
      id: "ch-2",
      title: "Chương 2",
      content: "Nội dung chương hai",
      scenes: "",
      extraInstructions: "",
      summary: "",
      feedbackItems: [],
      updatedAt: 1,
    });
    const latestStateRef = { current: { ownerStoryId: "story-1", state: base } };
    const commitStateChange = vi.fn();

    const { result } = renderHook(() =>
      useChapterMutators(commitStateChange, latestStateRef, (k) => k)
    );

    result.current.batchUpdateChaptersContent({ "ch-1": "Mới 1", "ch-2": "Mới 2" });
    expect(commitStateChange).toHaveBeenLastCalledWith(expect.any(Function), {
      immediate: true,
      dirtyChapterId: undefined,
    });

    result.current.batchUpdateChaptersContent({ "ch-1": "Chỉ một chương" });
    expect(commitStateChange).toHaveBeenLastCalledWith(expect.any(Function), {
      immediate: true,
      dirtyChapterId: "ch-1",
    });
  });
});
