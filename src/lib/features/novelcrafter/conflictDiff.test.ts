// /lib/features/novelcrafter/conflictDiff.test.ts
import { describe, expect, it } from "vitest";
import {
  buildChapterConflictSummary,
  buildStoryConflictSummary,
  resolveChapterConflictKeepLocal,
  resolveChapterConflictSnapshotThenLoadServer,
  resolveConflictKeepLocal,
  resolveConflictSnapshotLocalThenLoadServer,
} from "./conflictDiff";
import { createDefaultStoryState } from "./types";

describe("conflictDiff (TC-P2-06)", () => {
  it("builds 2-way diff items and resolves single-chapter conflict non-destructively", () => {
    const base = createDefaultStoryState("Chương 1");
    const localCh = { ...base.chapters[0], version: 1, content: "Bản cục bộ trên máy A." };
    const serverCh = { ...base.chapters[0], version: 3, content: "Bản máy chủ từ máy B." };

    const diffs = buildChapterConflictSummary(localCh, serverCh);
    expect(diffs).toHaveLength(1);
    expect(diffs[0].localText).toContain("Bản cục bộ");
    expect(diffs[0].serverText).toContain("Bản máy chủ");

    const keepLocal = resolveChapterConflictKeepLocal(localCh, serverCh);
    expect(keepLocal.content).toBe("Bản cục bộ trên máy A.");
    expect(keepLocal.version).toBe(3);

    const snapshotThenServer = resolveChapterConflictSnapshotThenLoadServer(
      localCh,
      serverCh,
      "Bản cục bộ xung đột",
      9000
    );
    expect(snapshotThenServer.content).toBe("Bản máy chủ từ máy B.");
    expect(snapshotThenServer.version).toBe(3);
    expect(snapshotThenServer.snapshots?.[0].content).toBe("Bản cục bộ trên máy A.");
    expect(snapshotThenServer.snapshots?.[0].label).toBe("Bản cục bộ xung đột");
  });

  it("preserves both chapter prose snapshots and Story Bible backup cards on story-wide conflict resolution", () => {
    const local = createDefaultStoryState("Chương 1");
    local.version = 2;
    local.storyBible.synopsis = "Tóm tắt cục bộ";
    local.chapters[0].content = "Văn bản A cục bộ";

    const server = createDefaultStoryState("Chương 1");
    server.version = 5;
    server.storyBible.synopsis = "Tóm tắt máy chủ";
    server.chapters[0].version = 4;
    server.chapters[0].content = "Văn bản B máy chủ";

    const storyDiffs = buildStoryConflictSummary(local, server);
    expect(storyDiffs).toHaveLength(2);

    const kept = resolveConflictKeepLocal(local, server);
    expect(kept.version).toBe(5);
    expect(kept.chapters[0].version).toBe(4);
    expect(kept.chapters[0].content).toBe("Văn bản A cục bộ");

    const merged = resolveConflictSnapshotLocalThenLoadServer(local, server, "Sao lưu", 10_000);
    expect(merged.version).toBe(5);
    expect(merged.chapters[0].content).toBe("Văn bản B máy chủ");
    expect(merged.chapters[0].snapshots?.[0].content).toBe("Văn bản A cục bộ");
    expect(merged.historyCards[0].content).toContain("Tóm tắt cục bộ");
  });

  it("TC-14(b): includes codexEntries and plotMatrix differences in buildStoryConflictSummary", () => {
    const local = createDefaultStoryState("Chương 1");
    local.storyBible.codexEntries = [
      {
        id: "cx-1",
        category: "item",
        name: "Ngọc Bội",
        role: "Tín vật",
        summary: "",
        description: "Phát sáng gần cổng",
        visibleToAI: true,
      },
    ];
    local.plotMatrix = { cells: { "ch-1::cx-1": { tagged: true, note: "Xuất hiện đầu" } } };
    const server = createDefaultStoryState("Chương 1");

    const diffs = buildStoryConflictSummary(local, server);
    const bibleDiff = diffs.find((d) => d.kind === "story_bible");
    expect(bibleDiff).toBeDefined();
    expect(bibleDiff?.localText).toContain("Ngọc Bội");
    expect(bibleDiff?.localText).toContain("Xuất hiện đầu");
    expect(bibleDiff?.localText).toContain("Chương 1 × Ngọc Bội");
    expect(bibleDiff?.localText).not.toContain('{"id":');
    expect(bibleDiff?.localText).not.toContain("ch-1::cx-1");
  });
});
