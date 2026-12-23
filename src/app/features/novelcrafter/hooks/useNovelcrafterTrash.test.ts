import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";

const mockConfirm = vi.fn(async () => true);
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: (...args: unknown[]) => mockConfirm(...(args as [])),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

import { useNovelcrafterTrash } from "./useNovelcrafterTrash";

const STORY_ID = "123e4567-e89b-12d3-a456-426614174000";
const TRASH_ID = "223e4567-e89b-12d3-a456-426614174000";

describe("useNovelcrafterTrash (Phase 8B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("aborts restore without calling POST when saveNow() returns false", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const saveNow = vi.fn(async () => false);
    const syncRestored = vi.fn();

    const { result } = renderHook(() =>
      useNovelcrafterTrash({
        validStoryId: STORY_ID,
        saveNow,
        syncRestoredServerState: syncRestored,
        t: (k) => k,
      })
    );

    let ok = true;
    await act(async () => {
      ok = await result.current.restoreTrashItem(TRASH_ID);
    });
    expect(ok).toBe(false);
    expect(saveNow).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(syncRestored).not.toHaveBeenCalled();
    expect(mockToastError).toHaveBeenCalledWith("novelcrafterTrashRestoreSaveFailed");
  });

  it("returns false and preserves item when archive POST fails, and syncs state on successful restore", async () => {
    const restoredState = createDefaultStoryState("Restored");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, error: { message: "boom" } }), {
          status: 500,
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { state: restoredState } }), {
          status: 200,
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const saveNow = vi.fn(async () => true);
    const syncRestored = vi.fn();
    const { result } = renderHook(() =>
      useNovelcrafterTrash({
        validStoryId: STORY_ID,
        saveNow,
        syncRestoredServerState: syncRestored,
        t: (k) => k,
      })
    );

    let archived = true;
    await act(async () => {
      archived = await result.current.archiveChapterToTrash(restoredState.chapters[0]);
    });
    expect(archived).toBe(false);
    expect(mockToastError).toHaveBeenCalledWith("novelcrafterTrashArchiveFailed");

    let restored = false;
    await act(async () => {
      restored = await result.current.restoreTrashItem(TRASH_ID);
    });
    expect(restored).toBe(true);
    expect(syncRestored).toHaveBeenCalledWith(STORY_ID, restoredState);
    expect(mockToastSuccess).toHaveBeenCalledWith("novelcrafterTrashRestoredToast");
  });
});
