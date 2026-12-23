// /app/features/novelcrafter/hooks/useChapterMutators.test.ts
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";

const mockConfirm = vi.fn(async () => true);

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: (...args: unknown[]) => mockConfirm(...(args as [])),
}));

import { useChapterMutators } from "./useChapterMutators";

describe("useChapterMutators (TC-A2-01 & Phase 8B)", () => {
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

  it("Phase 8B: archives chapter to trash before deleting and keeps chapter when archive fails", async () => {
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
    const archiveMock = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const archiveRef = { current: archiveMock };

    const { result } = renderHook(() =>
      useChapterMutators(commitStateChange, latestStateRef, (k) => k, archiveRef)
    );

    // Fail archive -> chapter NOT deleted
    await act(async () => {
      await result.current.deleteChapter("ch-2");
    });
    expect(archiveMock).toHaveBeenCalledWith(expect.objectContaining({ id: "ch-2" }));
    expect(commitStateChange).not.toHaveBeenCalled();

    // Success archive -> chapter deleted
    await act(async () => {
      await result.current.deleteChapter("ch-2");
    });
    expect(commitStateChange).toHaveBeenCalledTimes(1);
  });
});
