// /app/features/novelcrafter/hooks/useStudioWorkspaceControls.test.ts
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useStudioWorkspaceControls } from "./useStudioWorkspaceControls";

describe("useStudioWorkspaceControls", () => {
  it("manages focusMode, findReplace, externalSyncRevision, per-chapter scrollTop, and live flush", () => {
    const { result, rerender } = renderHook(
      ({ chapterId }) => useStudioWorkspaceControls(chapterId),
      { initialProps: { chapterId: "ch-1" } }
    );

    const flushPendingChanges = vi.fn().mockReturnValue("Flushed chapter text");
    result.current.editorHandleRef.current = {
      flushPendingChanges,
    } as never;

    expect(result.current.getFreshChapterProse()).toBe("Flushed chapter text");
    expect(flushPendingChanges).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.openFindReplace(true);
      result.current.toggleFocusMode();
      result.current.bumpExternalSyncRevision();
      result.current.saveChapterScrollTop("ch-1", 420);
      result.current.setLiveWordCount(999);
    });

    expect(result.current.findReplaceOpen).toBe(true);
    expect(result.current.findReplaceShowReplace).toBe(true);
    expect(result.current.focusMode).toBe(true);
    expect(result.current.externalSyncRevision).toBe(1);
    expect(result.current.getSavedChapterScrollTop("ch-1")).toBe(420);
    expect(result.current.liveWordCount).toBe(999);

    rerender({ chapterId: "ch-2" });
    expect(result.current.liveWordCount).toBeNull();
    expect(result.current.getSavedChapterScrollTop("ch-1")).toBe(420);

    act(() => {
      result.current.closeFindReplace();
    });
    expect(result.current.findReplaceOpen).toBe(false);
    expect(result.current.searchMatches).toEqual([]);
  });
});
