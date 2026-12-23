// /app/features/novelcrafter/hooks/useStoryPersistenceLifecycle.test.ts
import React from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NovelcrafterSyncCoordinator } from "@/lib/features/novelcrafter/storySyncCoordinator";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import { useStoryPersistenceLifecycle } from "./useStoryPersistenceLifecycle";

const mockWriteLocalStoryDraft = vi.fn((..._args: unknown[]) => true);
const mockFlushIdbDraftFireAndForget = vi.fn((..._args: unknown[]) => true);
const mockMarkIdbDraftSynced = vi.fn(async (..._args: unknown[]) => null);
const mockWriteIdbStoryDraft = vi.fn(async (..._args: unknown[]) => ({
  ok: true,
  storage: "idb" as const,
  quotaExceeded: false,
}));
const mockPutStoryStateOnServer = vi.fn();
const mockPatchStoryChapterOnServer = vi.fn();

vi.mock("@/lib/features/novelcrafter/draftStorage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/features/novelcrafter/draftStorage")>();
  return {
    ...actual,
    writeLocalStoryDraft: (...args: unknown[]) => mockWriteLocalStoryDraft(...args),
  };
});

vi.mock("@/lib/features/novelcrafter/indexedDbDraftStore", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/features/novelcrafter/indexedDbDraftStore")>();
  return {
    ...actual,
    flushIdbDraftFireAndForget: (...args: unknown[]) => mockFlushIdbDraftFireAndForget(...args),
    markIdbDraftSynced: (...args: unknown[]) => mockMarkIdbDraftSynced(...args),
    writeIdbStoryDraft: (...args: unknown[]) => mockWriteIdbStoryDraft(...args),
  };
});

vi.mock("./useNovelcrafterCatalog", () => ({
  putStoryStateOnServer: (...args: unknown[]) => mockPutStoryStateOnServer(...args),
  patchStoryChapterOnServer: (...args: unknown[]) => mockPatchStoryChapterOnServer(...args),
  fetchRemoteStoryState: vi.fn(),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
  },
}));

describe("useStoryPersistenceLifecycle — unmount cleanup & post-await 429 guard (TC-W2B-13 / TC-P2-09 / NP-3)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockWriteLocalStoryDraft.mockReset().mockReturnValue(true);
    mockFlushIdbDraftFireAndForget.mockReset().mockReturnValue(true);
    mockMarkIdbDraftSynced.mockReset().mockResolvedValue(null);
    mockWriteIdbStoryDraft.mockReset().mockResolvedValue({
      ok: true,
      storage: "idb",
      quotaExceeded: false,
    });
    mockPutStoryStateOnServer.mockReset();
    mockPatchStoryChapterOnServer.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function createParams(storyId = "story-1") {
    const coordinator = new NovelcrafterSyncCoordinator();
    coordinator.seedServerMeta(storyId, { version: 1, updatedAt: 1000 });
    const initialState = { ...createDefaultStoryState(), version: 1, updatedAt: 1100 };
    const latestStateRef: React.MutableRefObject<StoryScopedState> = {
      current: { ownerStoryId: storyId, state: initialState },
    };
    const loadErrorStoryIdRef: React.MutableRefObject<string | null> = { current: null };
    const setStoryState = vi.fn();
    const setSaveStatus = vi.fn();
    const ensureActiveStory = vi.fn(async () => storyId);

    return {
      coordinator,
      initialState,
      latestStateRef,
      loadErrorStoryIdRef,
      setStoryState,
      setSaveStatus,
      ensureActiveStory,
      t: (key: string) => key,
    };
  }

  it("clears draftThrottleTimerRef and saveTimerRef on unmount so no callbacks fire afterward", () => {
    const params = createParams();
    const { result, unmount } = renderHook(() =>
      useStoryPersistenceLifecycle({
        isAuthed: true,
        validStoryId: "story-1",
        coordinator: params.coordinator,
        latestStateRef: params.latestStateRef,
        loadErrorStoryIdRef: params.loadErrorStoryIdRef,
        setStoryState: params.setStoryState,
        setSaveStatus: params.setSaveStatus,
        ensureActiveStory: params.ensureActiveStory,
        t: params.t,
      })
    );

    act(() => {
      result.current.scheduleSave(params.initialState);
    });

    params.setSaveStatus.mockClear();
    mockWriteLocalStoryDraft.mockClear();
    mockFlushIdbDraftFireAndForget.mockClear();
    mockPutStoryStateOnServer.mockClear();

    unmount();

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(mockWriteLocalStoryDraft).not.toHaveBeenCalled();
    expect(mockFlushIdbDraftFireAndForget).not.toHaveBeenCalled();
    expect(mockPutStoryStateOnServer).not.toHaveBeenCalled();
    expect(params.setSaveStatus).not.toHaveBeenCalled();
  });

  it("guards post-await 429 rate_limited after unmount so zero zombie retryTimerRef or state updates occur", async () => {
    const params = createParams();
    let resolvePut!: (val: { status: "rate_limited"; retryAfterSeconds: number }) => void;
    mockPutStoryStateOnServer.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePut = resolve;
        })
    );

    const { result, unmount } = renderHook(() =>
      useStoryPersistenceLifecycle({
        isAuthed: true,
        validStoryId: "story-1",
        coordinator: params.coordinator,
        latestStateRef: params.latestStateRef,
        loadErrorStoryIdRef: params.loadErrorStoryIdRef,
        setStoryState: params.setStoryState,
        setSaveStatus: params.setSaveStatus,
        ensureActiveStory: params.ensureActiveStory,
        t: params.t,
      })
    );

    let savePromise!: Promise<boolean>;
    act(() => {
      savePromise = result.current.saveNow({ isManual: true });
    });

    expect(mockPutStoryStateOnServer).toHaveBeenCalledTimes(1);
    params.setSaveStatus.mockClear();

    unmount();

    await act(async () => {
      resolvePut({ status: "rate_limited", retryAfterSeconds: 4 });
      await savePromise;
    });

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(params.setSaveStatus).not.toHaveBeenCalledWith("unsaved");
    expect(params.setSaveStatus).not.toHaveBeenCalled();
    expect(mockPutStoryStateOnServer).toHaveBeenCalledTimes(1);
  });

  it("remains functional under React 19 Strict Mode double-mount/unmount", async () => {
    const params = createParams();
    mockPutStoryStateOnServer.mockResolvedValue({
      status: "saved",
      savedState: { ...params.initialState, version: 2, updatedAt: 1200 },
    });

    const StrictWrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.StrictMode, null, children);

    const { result } = renderHook(
      () =>
        useStoryPersistenceLifecycle({
          isAuthed: true,
          validStoryId: "story-1",
          coordinator: params.coordinator,
          latestStateRef: params.latestStateRef,
          loadErrorStoryIdRef: params.loadErrorStoryIdRef,
          setStoryState: params.setStoryState,
          setSaveStatus: params.setSaveStatus,
          ensureActiveStory: params.ensureActiveStory,
          t: params.t,
        }),
      { wrapper: StrictWrapper }
    );

    await act(async () => {
      await result.current.saveNow({ isManual: true });
    });

    expect(mockPutStoryStateOnServer).toHaveBeenCalledTimes(1);
    expect(params.setSaveStatus).toHaveBeenCalledWith("saved");
  });

  it("TC-P2-09 (1): merges Story Bible full edit + chapter edit within 3s debounce into PUT /state", async () => {
    const params = createParams();
    params.coordinator.seedServerMeta("story-1", { version: 1, updatedAt: 1000 }, [
      { id: "ch-1", version: 1 },
    ]);
    mockPutStoryStateOnServer.mockResolvedValue({
      status: "saved",
      savedState: { ...params.initialState, version: 2, updatedAt: 1500 },
    });

    const { result } = renderHook(() =>
      useStoryPersistenceLifecycle({
        isAuthed: true,
        validStoryId: "story-1",
        coordinator: params.coordinator,
        latestStateRef: params.latestStateRef,
        loadErrorStoryIdRef: params.loadErrorStoryIdRef,
        setStoryState: params.setStoryState,
        setSaveStatus: params.setSaveStatus,
        ensureActiveStory: params.ensureActiveStory,
        t: params.t,
      })
    );

    const bibleEdit = {
      ...params.initialState,
      storyBible: { ...params.initialState.storyBible, synopsis: "New bible synopsis" },
      updatedAt: 1200,
    };
    const ch1Edit = {
      ...bibleEdit,
      chapters: [{ ...bibleEdit.chapters[0], content: "Ch1 typing", version: 1 }],
      updatedAt: 1300,
    };

    act(() => {
      result.current.scheduleSave(bibleEdit);
    });
    act(() => {
      vi.advanceTimersByTime(500);
      params.latestStateRef.current.state = ch1Edit;
      result.current.scheduleSave(ch1Edit, { immediate: true, dirtyChapterId: "ch-1" });
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockPatchStoryChapterOnServer).not.toHaveBeenCalled();
    expect(mockPutStoryStateOnServer).toHaveBeenCalledTimes(1);
  });

  it("NP-P2-09: re-records dirty scope on 429 and opens chapter-scoped conflictPrompt on PATCH 409", async () => {
    const params = createParams();
    params.coordinator.seedServerMeta("story-1", { version: 1, updatedAt: 1000 }, [
      { id: "ch-1", version: 1 },
    ]);
    mockPatchStoryChapterOnServer.mockResolvedValueOnce({
      status: "rate_limited",
      retryAfterSeconds: 2,
    });

    const { result } = renderHook(() =>
      useStoryPersistenceLifecycle({
        isAuthed: true,
        validStoryId: "story-1",
        coordinator: params.coordinator,
        latestStateRef: params.latestStateRef,
        loadErrorStoryIdRef: params.loadErrorStoryIdRef,
        setStoryState: params.setStoryState,
        setSaveStatus: params.setSaveStatus,
        ensureActiveStory: params.ensureActiveStory,
        t: params.t,
      })
    );

    const edited = {
      ...params.initialState,
      chapters: [{ ...params.initialState.chapters[0], content: "Local ch1 edit", version: 1 }],
      updatedAt: 1300,
    };
    params.latestStateRef.current.state = edited;

    act(() => {
      result.current.scheduleSave(edited, { immediate: true, dirtyChapterId: "ch-1" });
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockPatchStoryChapterOnServer).toHaveBeenCalledTimes(1);
    expect(result.current.pendingDirtyScopeByStoryRef.current.get("story-1")).toEqual({
      kind: "chapter",
      chapterId: "ch-1",
    });

    const serverChapter = {
      ...params.initialState.chapters[0],
      content: "Server newer edit",
      version: 4,
    };
    mockPatchStoryChapterOnServer.mockResolvedValueOnce({
      status: "conflict",
      serverChapter,
      serverStoryVersion: 6,
    });

    await act(async () => {
      vi.advanceTimersByTime(2_100);
      await Promise.resolve();
    });

    expect(mockPatchStoryChapterOnServer).toHaveBeenCalledTimes(2);
    expect(result.current.conflictPrompt).toMatchObject({
      storyId: "story-1",
      scope: "chapter",
      chapterId: "ch-1",
      serverStoryVersion: 6,
    });

    // While conflictPrompt is open, background autosave does not fire
    const callsBefore = mockPatchStoryChapterOnServer.mock.calls.length;
    await act(async () => {
      result.current.scheduleSave(edited, { immediate: true, dirtyChapterId: "ch-1" });
      await Promise.resolve();
    });
    expect(mockPatchStoryChapterOnServer).toHaveBeenCalledTimes(callsBefore);
  });

  it("Audit Run 5 Minor #2: 429 retry timer forwards allowDestructive: true on full PUT retry", async () => {
    const params = createParams();
    mockPutStoryStateOnServer
      .mockResolvedValueOnce({ status: "rate_limited", retryAfterSeconds: 2 })
      .mockResolvedValueOnce({
        status: "saved",
        savedState: { ...params.initialState, version: 2, updatedAt: 2000 },
      });

    const { result } = renderHook(() =>
      useStoryPersistenceLifecycle({
        isAuthed: true,
        validStoryId: "story-1",
        coordinator: params.coordinator,
        latestStateRef: params.latestStateRef,
        loadErrorStoryIdRef: params.loadErrorStoryIdRef,
        setStoryState: params.setStoryState,
        setSaveStatus: params.setSaveStatus,
        ensureActiveStory: params.ensureActiveStory,
        t: params.t,
      })
    );

    const ok = await act(async () =>
      result.current.executeCoordinatorSave("story-1", params.initialState, {
        allowDestructive: true,
      })
    );
    expect(ok).toBe(false);

    await act(async () => {
      vi.advanceTimersByTime(2_100);
      await Promise.resolve();
    });

    expect(mockPutStoryStateOnServer).toHaveBeenCalledTimes(2);
    expect(mockPutStoryStateOnServer.mock.calls[1][3]).toEqual(
      expect.objectContaining({ allowDestructive: true })
    );
  });

  it("TC-A2-02 & TC-A2-04: recordPendingDirtyScope merges chapter->full on saveNow(scope:full) and runs onBeforeFlushRef before cancelling timers", async () => {
    const params = createParams();
    mockPutStoryStateOnServer.mockResolvedValue({
      status: "saved",
      savedState: { ...params.initialState, version: 2, updatedAt: 2000 },
    });
    mockPatchStoryChapterOnServer.mockResolvedValue({
      status: "saved",
      savedState: { ...params.initialState, version: 2, updatedAt: 2000 },
    });

    const events: string[] = [];
    const onBeforeFlushRef: React.MutableRefObject<(() => void) | null> = {
      current: () => {
        events.push("beforeFlush");
        params.initialState = {
          ...params.initialState,
          chapters: params.initialState.chapters.map((ch) =>
            ch.id === params.initialState.activeChapterId
              ? { ...ch, content: "Flushed latest editor text" }
              : ch
          ),
        };
        params.latestStateRef.current.state = params.initialState;
      },
    };

    const { result } = renderHook(() =>
      useStoryPersistenceLifecycle({
        isAuthed: true,
        validStoryId: "story-1",
        coordinator: params.coordinator,
        latestStateRef: params.latestStateRef,
        loadErrorStoryIdRef: params.loadErrorStoryIdRef,
        setStoryState: params.setStoryState,
        setSaveStatus: params.setSaveStatus,
        ensureActiveStory: params.ensureActiveStory,
        t: params.t,
        onBeforeFlushRef,
      })
    );

    const chId = params.initialState.activeChapterId;
    act(() => {
      result.current.recordPendingDirtyScope("story-1", {
        kind: "chapter",
        chapterId: chId,
      });
    });

    // Manual save without skipBeforeFlush runs onBeforeFlushRef and skips PATCH when scope is full
    await act(async () => {
      await result.current.saveNow({ isManual: true, scope: { kind: "full" } });
    });
    expect(events).toEqual(["beforeFlush"]);
    expect(mockPutStoryStateOnServer).toHaveBeenCalledTimes(1);
    expect(mockPatchStoryChapterOnServer).not.toHaveBeenCalled();

    // Passing skipBeforeFlush: true skips onBeforeFlushRef (e.g., imported state replacement)
    mockPutStoryStateOnServer.mockClear();
    events.length = 0;
    await act(async () => {
      await result.current.saveNow({
        isManual: true,
        scope: { kind: "full" },
        skipBeforeFlush: true,
      });
    });
    expect(events).toEqual([]);
    expect(mockPutStoryStateOnServer).toHaveBeenCalledTimes(1);
  });

  it("TC-W2-12 & TC-W2-13: records unflushedScope=full on rate_limited PATCH and refuses saveNow when ownerStoryId mismatches validStoryId", async () => {
    const params = createParams("story-1");
    params.coordinator.seedServerMeta(
      "story-1",
      { version: 1, updatedAt: 1000 },
      params.initialState.chapters
    );
    const chId = params.initialState.activeChapterId;
    let resolvePatch!: (res: { status: "rate_limited"; retryAfterSeconds: number }) => void;
    mockPatchStoryChapterOnServer.mockImplementationOnce(
      () =>
        new Promise<{ status: "rate_limited"; retryAfterSeconds: number }>((resolve) => {
          resolvePatch = resolve;
        })
    );

    const { result } = renderHook(() =>
      useStoryPersistenceLifecycle({
        isAuthed: true,
        validStoryId: "story-1",
        coordinator: params.coordinator,
        latestStateRef: params.latestStateRef,
        loadErrorStoryIdRef: params.loadErrorStoryIdRef,
        setStoryState: params.setStoryState,
        setSaveStatus: params.setSaveStatus,
        ensureActiveStory: params.ensureActiveStory,
        t: params.t,
      })
    );

    let firstSave!: Promise<boolean>;
    act(() => {
      firstSave = result.current.executeCoordinatorSave("story-1", params.initialState, {
        scope: { kind: "chapter", chapterId: chId },
      });
    });
    // Queue full scope while chapter PATCH is in flight
    void params.coordinator.enqueueSave(
      "story-1",
      { ...params.initialState, updatedAt: params.initialState.updatedAt + 50 },
      async () => ({ status: "saved", savedState: params.initialState }),
      { scope: { kind: "full" } }
    );
    resolvePatch({ status: "rate_limited", retryAfterSeconds: 2 });
    await act(async () => {
      await firstSave;
    });
    expect(result.current.pendingDirtyScopeByStoryRef.current.get("story-1")).toEqual({
      kind: "full",
    });

    // TC-W2-13: saveNow must NOT overwrite validStoryId when ownerStoryId is mismatched (still loading)
    mockPutStoryStateOnServer.mockClear();
    mockPatchStoryChapterOnServer.mockClear();
    params.latestStateRef.current = {
      ownerStoryId: null,
      state: createDefaultStoryState("Blank"),
    };
    await act(async () => {
      await result.current.saveNow({ isManual: true });
    });
    expect(mockPutStoryStateOnServer).not.toHaveBeenCalled();
    expect(mockPatchStoryChapterOnServer).not.toHaveBeenCalled();
  });
});
