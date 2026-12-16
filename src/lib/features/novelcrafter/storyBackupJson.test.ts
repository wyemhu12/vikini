// /lib/features/novelcrafter/storyBackupJson.test.ts
import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL } from "@/lib/core/modelRegistry";
import { MODEL_IDS } from "@/lib/utils/constants";
import {
  MAX_BACKUP_FILE_BYTES,
  buildStoryBackupJsonBlob,
  parseAndValidateStoryBackupJson,
  reconcileImportedBackupModels,
} from "./storyBackupJson";
import { createDefaultStoryState } from "./types";

describe("storyBackupJson (TC-10 & Audit Run 5 Minor #1)", () => {
  it("round-trips full story state with Codex, Progressions, WorkshopChat, and PlotMatrix", () => {
    const state = createDefaultStoryState("Chương 1");
    state.storyBible.codexEntries = [
      {
        id: "c-1",
        category: "character",
        name: "Minh Anh",
        role: "Chính",
        summary: "Nữ kiếm sĩ",
        description: "Mô tả chi tiết",
        visibleToAI: true,
        progressions: [
          { id: "p-1", chapterId: state.chapters[0].id, note: "Nhận kiếm", createdAt: 100 },
        ],
        relations: [{ id: "r-1", targetId: "loc-1", label: "Sinh ra tại" }],
      },
    ];
    state.workshopMessages = [
      { id: "w-1", role: "user", content: "Bàn về kết truyện", createdAt: 200 },
    ];
    state.plotMatrix = {
      cells: {
        [`${state.chapters[0].id}::c-1`]: { tagged: true, isPov: true, note: "Mở màn" },
      },
    };

    const exported = buildStoryBackupJsonBlob({
      storyTitle: "Thiên Kiếm",
      storyState: state,
    });
    const parsed = parseAndValidateStoryBackupJson(exported.content);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.envelope.storyTitle).toBe("Thiên Kiếm");
      expect(parsed.envelope.state.storyBible.codexEntries?.[0]?.progressions).toHaveLength(1);
      expect(parsed.envelope.state.workshopMessages).toHaveLength(1);
      expect(parsed.envelope.state.plotMatrix?.cells[`${state.chapters[0].id}::c-1`]?.note).toBe(
        "Mở màn"
      );
      expect(parsed.stats).toEqual({ chapters: 1, codex: 1, words: 0 });
    }
  });

  it("rejects files > 5 MiB, malformed JSON, and invalid schema payloads without throwing", () => {
    const oversized = "x".repeat(MAX_BACKUP_FILE_BYTES + 10);
    expect(parseAndValidateStoryBackupJson(oversized)).toMatchObject({
      ok: false,
      code: "FILE_TOO_LARGE",
    });

    expect(parseAndValidateStoryBackupJson("{bad json")).toMatchObject({
      ok: false,
      code: "INVALID_JSON",
    });

    const invalidSchema = JSON.stringify({
      schemaVersion: 4,
      exportedAt: new Date().toISOString(),
      storyTitle: "Broken",
      state: { ...createDefaultStoryState(), chapters: [] },
    });
    expect(parseAndValidateStoryBackupJson(invalidSchema)).toMatchObject({
      ok: false,
      code: "INVALID_SCHEMA",
    });
  });

  it("reconciles disallowed or unknown models AND always rejects NOVELCRAFTER / IMAGE_STUDIO even when allowlist is empty", () => {
    const state = createDefaultStoryState();
    state.selectedModel = "removed-model";
    state.routing.featureModels = {
      bible: "inherit",
      write: MODEL_IDS.NOVELCRAFTER,
      rewrite: MODEL_IDS.IMAGE_STUDIO,
      feedback: DEFAULT_MODEL,
      expand: "pro-only-model",
      brainstorm: "inherit",
    };

    const restricted = reconcileImportedBackupModels(
      state,
      new Set([DEFAULT_MODEL]),
      DEFAULT_MODEL
    );
    expect(restricted.state.selectedModel).toBe(DEFAULT_MODEL);
    expect(restricted.state.routing.featureModels?.write).toBe("inherit");
    expect(restricted.state.routing.featureModels?.rewrite).toBe("inherit");
    expect(restricted.state.routing.featureModels?.expand).toBe("inherit");
    expect(restricted.state.routing.featureModels?.feedback).toBe(DEFAULT_MODEL);
    expect(restricted.replacedModels).toEqual(
      expect.arrayContaining([
        "removed-model",
        MODEL_IDS.NOVELCRAFTER,
        MODEL_IDS.IMAGE_STUDIO,
        "pro-only-model",
      ])
    );

    // Even when allowedModelIds is empty (unconstrained tier), internal studio sentinels MUST still be rejected
    const unconstrained = reconcileImportedBackupModels(
      { ...state, selectedModel: MODEL_IDS.NOVELCRAFTER },
      new Set(),
      DEFAULT_MODEL
    );
    expect(unconstrained.state.selectedModel).toBe(DEFAULT_MODEL);
    expect(unconstrained.state.routing.featureModels?.write).toBe("inherit");
    expect(unconstrained.state.routing.featureModels?.rewrite).toBe("inherit");
  });
});
