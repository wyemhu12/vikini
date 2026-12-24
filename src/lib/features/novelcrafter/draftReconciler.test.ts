// /lib/features/novelcrafter/draftReconciler.test.ts
import { describe, expect, it } from "vitest";
import {
  buildConflictBackupCard,
  CONFLICT_BACKUP_ACTION_LABEL,
  countChapterWords,
  createChapterSnapshot,
  hasUnsavedDraftContent,
  reconcileStoryStateWithDraft,
  resolveLoadLockRecoveryAction,
  shouldApplyLoadLockRetryResult,
  shouldBlockAutosaveForStory,
} from "./draftReconciler";
import { createDefaultStoryState } from "./types";

describe("draftReconciler (A4)", () => {
  it("deduplicates unchanged chapter snapshot content and caps snapshots at 15", () => {
    const ch = {
      content: "Một câu ngắn.",
      snapshots: [
        { id: "s1", label: "Ban đầu", content: "Một câu ngắn.", wordCount: 3, createdAt: 100 },
      ],
    };
    const deduped = createChapterSnapshot(ch, "Cập nhật tên", 200);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].label).toBe("Cập nhật tên");
    expect(deduped[0].createdAt).toBe(200);

    let snaps = deduped;
    for (let i = 2; i <= 16; i++) {
      snaps = createChapterSnapshot(
        { content: `Bản thảo ${i}`, snapshots: snaps },
        `Bản ${i}`,
        i * 100
      );
    }
    expect(snaps).toHaveLength(15);
    expect(snaps[0].label).toBe("Bản 16");
    expect(countChapterWords("  Một  hai   ba ")).toBe(3);
  });

  it("protects non-empty remote story from empty local draft and builds backup cards on conflict", () => {
    const emptyLocal = createDefaultStoryState("Chương 1");
    const populatedRemote = {
      ...createDefaultStoryState("Chương 1"),
      version: 2,
      chapters: [{ ...emptyLocal.chapters[0], content: "Nội dung trên server" }],
    };

    expect(hasUnsavedDraftContent(emptyLocal)).toBe(false);
    expect(hasUnsavedDraftContent(populatedRemote)).toBe(true);

    const guardRes = reconcileStoryStateWithDraft(populatedRemote, {
      baseVersion: 2,
      dirty: true,
      savedAt: 100,
      state: emptyLocal,
    });
    expect(guardRes.state.chapters[0].content).toBe("Nội dung trên server");
    expect(guardRes.shouldSyncDraftToServer).toBe(false);

    const dirtyLocal = {
      ...emptyLocal,
      chapters: [{ ...emptyLocal.chapters[0], content: "Bản cục bộ chưa đồng bộ" }],
    };
    const conflictRes = reconcileStoryStateWithDraft(
      populatedRemote,
      { baseVersion: 1, dirty: true, savedAt: 200, state: dirtyLocal },
      500
    );
    expect(conflictRes.conflictDetected).toBe(true);
    expect(conflictRes.state.historyCards[0].actionLabel).toBe(CONFLICT_BACKUP_ACTION_LABEL);
    expect(buildConflictBackupCard(dirtyLocal, populatedRemote, 500)?.content).toContain(
      "Bản cục bộ chưa đồng bộ"
    );
  });

  it("evaluates load-lock and retry owner guards accurately", () => {
    expect(shouldBlockAutosaveForStory("s1", "s1")).toBe(true);
    expect(shouldBlockAutosaveForStory("s1", "s2")).toBe(false);
    expect(resolveLoadLockRecoveryAction("STORY_STATE_CORRUPTED")).toBe("overwrite_prompt");
    expect(resolveLoadLockRecoveryAction("NETWORK")).toBe("keep_locked");
    expect(shouldApplyLoadLockRetryResult({ targetStoryId: "s1", currentOwnerStoryId: "s1" })).toBe(
      true
    );
    expect(shouldApplyLoadLockRetryResult({ targetStoryId: "s1", currentOwnerStoryId: "s2" })).toBe(
      false
    );
  });

  it("TC-14(a)(b): detects unsaved codexEntries, workshopMessages, plotMatrix and backs up codex conflicts", () => {
    const empty = createDefaultStoryState("Chương 1");
    const withCodex = {
      ...empty,
      storyBible: {
        ...empty.storyBible,
        codexEntries: [
          {
            id: "cx-1",
            category: "location" as const,
            name: "Hoàng Thành",
            role: "Capital",
            summary: "",
            description: "Bị vây hãm",
            visibleToAI: true,
          },
        ],
      },
    };
    expect(hasUnsavedDraftContent(withCodex)).toBe(true);

    const withWorkshop = {
      ...empty,
      workshopMessages: [
        { id: "m1", role: "user" as const, content: "Hỏi ý tưởng", createdAt: 10 },
      ],
    };
    expect(hasUnsavedDraftContent(withWorkshop)).toBe(true);

    const withMatrix = {
      ...empty,
      plotMatrix: { cells: { "ch-1::cx-1": { tagged: true } } },
    };
    expect(hasUnsavedDraftContent(withMatrix)).toBe(true);

    const backup = buildConflictBackupCard(withCodex, { ...empty, version: 3 }, 900);
    expect(backup?.content).toContain("codexEntries");
    expect(backup?.content).toContain("Hoàng Thành");
  });

  it("preserves full local chapter prose (>16KB) as a conflict ChapterSnapshot", () => {
    const empty = createDefaultStoryState("Chương dài");
    const longProse =
      "Đây là một đoạn văn bản rất dài để kiểm tra snapshot không bị cắt cụt. ".repeat(400);
    expect(longProse.length).toBeGreaterThan(16_000);

    const remote = {
      ...empty,
      version: 4,
      chapters: [{ ...empty.chapters[0], content: "Phiên bản trên máy chủ" }],
    };
    const local = {
      ...empty,
      chapters: [{ ...empty.chapters[0], content: longProse }],
    };

    const res = reconcileStoryStateWithDraft(
      remote,
      { baseVersion: 2, dirty: true, savedAt: 300, state: local },
      1000
    );
    expect(res.conflictDetected).toBe(true);
    const conflictSnap = res.state.chapters[0].snapshots?.[0];
    expect(conflictSnap).toBeDefined();
    expect(conflictSnap?.content).toBe(longProse);
    expect(conflictSnap?.content.length).toBe(longProse.length);
    expect(conflictSnap?.label).toContain(CONFLICT_BACKUP_ACTION_LABEL);
  });
});
