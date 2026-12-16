import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildChapterConflictSummary,
  buildStoryConflictSummary,
} from "@/lib/features/novelcrafter/conflictDiff";
import {
  NovelcrafterSyncCoordinator,
  type SaveDirtyScope,
} from "@/lib/features/novelcrafter/storySyncCoordinator";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import {
  executeConflictKeepLocal,
  executeConflictLoadServer,
  executeConflictSnapshotThenLoadServer,
  type ConflictResolutionPromptState,
} from "./storyConflictActions";

const mockWriteIdbStoryDraft = vi.fn(async (..._args: unknown[]) => ({
  ok: true,
  storage: "idb" as const,
  quotaExceeded: false,
}));
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();

vi.mock("@/lib/features/novelcrafter/indexedDbDraftStore", () => ({
  writeIdbStoryDraft: (...args: unknown[]) => mockWriteIdbStoryDraft(...args),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: (...args: unknown[]) => mockToastSuccess(...args),
    info: vi.fn(),
  },
}));

const t = (key: TranslationKey) => key;

describe("storyConflictActions (TC-P2-06)", () => {
  beforeEach(() => {
    mockWriteIdbStoryDraft.mockClear();
    mockToastError.mockClear();
    mockToastSuccess.mockClear();
  });

  function setupChapterConflict() {
    const base = createDefaultStoryState("Chương 1");
    const ch2 = {
      ...base.chapters[0],
      id: "ch-2",
      title: "Chương 2",
      content: "Ch2 intact",
      version: 1,
    };
    const localChapter = {
      ...base.chapters[0],
      content: "Bản viết cục bộ",
      version: 1,
      updatedAt: 2000,
    };
    const serverChapter = {
      ...base.chapters[0],
      content: "Bản mới trên server",
      version: 4,
      updatedAt: 3000,
    };
    const localState = { ...base, version: 5, chapters: [localChapter, ch2], updatedAt: 2000 };
    const coordinator = new NovelcrafterSyncCoordinator();
    coordinator.seedServerMeta("s-1", { version: 5, updatedAt: 1000 }, [
      { id: "ch-1", version: 1 },
      { id: "ch-2", version: 1 },
    ]);

    const prompt: ConflictResolutionPromptState = {
      storyId: "s-1",
      scope: "chapter",
      chapterId: "ch-1",
      chapterTitle: "Chương 1",
      localChapter,
      serverChapter,
      serverStoryVersion: 8,
      diffItems: buildChapterConflictSummary(localChapter, serverChapter),
    };

    const latestStateRef = {
      current: { ownerStoryId: "s-1", state: localState } as StoryScopedState,
    };
    const dirtyStoryIdsRef = { current: new Set(["s-1"]) };
    const pendingDirtyScopeByStoryRef = {
      current: new Map<string, SaveDirtyScope>([["s-1", { kind: "chapter", chapterId: "ch-1" }]]),
    };
    const setConflictPrompt = vi.fn();
    const setStoryState = vi.fn();
    const setSaveStatus = vi.fn();
    const executeCoordinatorSave = vi.fn(async () => true);

    return {
      prompt,
      coordinator,
      latestStateRef,
      dirtyStoryIdsRef,
      pendingDirtyScopeByStoryRef,
      setConflictPrompt,
      setStoryState,
      setSaveStatus,
      executeCoordinatorSave,
    };
  }

  it("executeConflictKeepLocal (chapter scope): seeds server chapter & story meta before PATCH and keeps sibling chapters", async () => {
    const ctx = setupChapterConflict();
    const ok = await executeConflictKeepLocal({
      conflictPrompt: ctx.prompt,
      setConflictPrompt: ctx.setConflictPrompt,
      coordinator: ctx.coordinator,
      latestStateRef: ctx.latestStateRef,
      dirtyStoryIdsRef: ctx.dirtyStoryIdsRef,
      pendingDirtyScopeByStoryRef: ctx.pendingDirtyScopeByStoryRef,
      setStoryState: ctx.setStoryState,
      setSaveStatus: ctx.setSaveStatus,
      executeCoordinatorSave: ctx.executeCoordinatorSave,
      t,
    });

    expect(ok).toBe(true);
    expect(ctx.coordinator.getConfirmedVersion("s-1")).toBe(8);
    expect(ctx.coordinator.getChapterVersion("s-1", "ch-1")).toBe(4);
    expect(ctx.executeCoordinatorSave).toHaveBeenCalledWith(
      "s-1",
      expect.objectContaining({
        version: 8,
        chapters: expect.arrayContaining([
          expect.objectContaining({ id: "ch-1", content: "Bản viết cục bộ", version: 4 }),
          expect.objectContaining({ id: "ch-2", content: "Ch2 intact" }),
        ]),
      }),
      expect.objectContaining({
        isManual: true,
        scope: { kind: "chapter", chapterId: "ch-1" },
      })
    );
    expect(ctx.setConflictPrompt).toHaveBeenCalledWith(null);
  });

  it("executeConflictKeepLocal keeps modal open and shows toast.error when save fails", async () => {
    const ctx = setupChapterConflict();
    ctx.executeCoordinatorSave.mockResolvedValueOnce(false);

    const ok = await executeConflictKeepLocal({
      conflictPrompt: ctx.prompt,
      setConflictPrompt: ctx.setConflictPrompt,
      coordinator: ctx.coordinator,
      latestStateRef: ctx.latestStateRef,
      dirtyStoryIdsRef: ctx.dirtyStoryIdsRef,
      pendingDirtyScopeByStoryRef: ctx.pendingDirtyScopeByStoryRef,
      setStoryState: ctx.setStoryState,
      setSaveStatus: ctx.setSaveStatus,
      executeCoordinatorSave: ctx.executeCoordinatorSave,
      t,
    });

    expect(ok).toBe(false);
    expect(ctx.setConflictPrompt).not.toHaveBeenCalledWith(null);
    expect(mockToastError).toHaveBeenCalledWith("novelcrafterConflictResolveFailed");
  });

  it("executeConflictLoadServer updates IDB dirty=false, clears pending scope, and replaces local state", async () => {
    const ctx = setupChapterConflict();
    const ok = await executeConflictLoadServer({
      conflictPrompt: ctx.prompt,
      setConflictPrompt: ctx.setConflictPrompt,
      coordinator: ctx.coordinator,
      latestStateRef: ctx.latestStateRef,
      dirtyStoryIdsRef: ctx.dirtyStoryIdsRef,
      pendingDirtyScopeByStoryRef: ctx.pendingDirtyScopeByStoryRef,
      setStoryState: ctx.setStoryState,
      setSaveStatus: ctx.setSaveStatus,
      executeCoordinatorSave: ctx.executeCoordinatorSave,
      t,
    });

    expect(ok).toBe(true);
    expect(mockWriteIdbStoryDraft).toHaveBeenCalledWith(
      "s-1",
      expect.objectContaining({
        chapters: expect.arrayContaining([
          expect.objectContaining({ id: "ch-1", content: "Bản mới trên server", version: 4 }),
        ]),
      }),
      expect.objectContaining({ baseVersion: 8, dirty: false })
    );
    expect(ctx.pendingDirtyScopeByStoryRef.current.has("s-1")).toBe(false);
    expect(ctx.dirtyStoryIdsRef.current.has("s-1")).toBe(false);
    expect(ctx.setSaveStatus).toHaveBeenCalledWith("saved");
    expect(ctx.setConflictPrompt).toHaveBeenCalledWith(null);
  });

  it("executeConflictSnapshotThenLoadServer (story scope): preserves local prose in snapshot + synopsis backup and sends full PUT", async () => {
    const base = createDefaultStoryState("Chương 1");
    const localState = {
      ...base,
      version: 3,
      storyBible: { ...base.storyBible, synopsis: "Tóm tắt trên máy" },
      chapters: [{ ...base.chapters[0], content: "Văn bản cục bộ quan trọng", version: 1 }],
    };
    const serverState = {
      ...base,
      version: 7,
      storyBible: { ...base.storyBible, synopsis: "Tóm tắt máy chủ" },
      chapters: [{ ...base.chapters[0], content: "Văn bản máy chủ", version: 3 }],
      updatedAt: 5000,
    };
    const coordinator = new NovelcrafterSyncCoordinator();
    const latestStateRef = {
      current: { ownerStoryId: "s-1", state: localState } as StoryScopedState,
    };
    const dirtyStoryIdsRef = { current: new Set(["s-1"]) };
    const pendingDirtyScopeByStoryRef = { current: new Map<string, SaveDirtyScope>() };
    const setConflictPrompt = vi.fn();
    const setStoryState = vi.fn();
    const setSaveStatus = vi.fn();
    const executeCoordinatorSave = vi.fn(async () => true);

    const ok = await executeConflictSnapshotThenLoadServer({
      conflictPrompt: {
        storyId: "s-1",
        scope: "story",
        localState,
        serverState,
        diffItems: buildStoryConflictSummary(localState, serverState),
      },
      setConflictPrompt,
      coordinator,
      latestStateRef,
      dirtyStoryIdsRef,
      pendingDirtyScopeByStoryRef,
      setStoryState,
      setSaveStatus,
      executeCoordinatorSave,
      t,
    });

    expect(ok).toBe(true);
    expect(coordinator.getConfirmedVersion("s-1")).toBe(7);
    expect(executeCoordinatorSave).toHaveBeenCalledWith(
      "s-1",
      expect.objectContaining({
        version: 7,
        chapters: expect.arrayContaining([
          expect.objectContaining({
            content: "Văn bản máy chủ",
            snapshots: expect.arrayContaining([
              expect.objectContaining({
                content: "Văn bản cục bộ quan trọng",
                label: "novelcrafterSnapshotConflictBackupLabel",
              }),
            ]),
          }),
        ]),
        historyCards: expect.arrayContaining([
          expect.objectContaining({ content: expect.stringContaining("Tóm tắt trên máy") }),
        ]),
      }),
      expect.objectContaining({ isManual: true, scope: { kind: "full" } })
    );
    expect(setConflictPrompt).toHaveBeenCalledWith(null);
  });
});
