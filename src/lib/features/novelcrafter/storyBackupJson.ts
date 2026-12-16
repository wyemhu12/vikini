// /lib/features/novelcrafter/storyBackupJson.ts
// Full Novelcrafter JSON backup exporter, 5 MiB Zod validator, and model reconciliation (Phase 4 Wave 7).

import { z } from "zod";
import { isModelAllowedById } from "@/lib/core/modelAccess";
import { DEFAULT_MODEL, SELECTABLE_MODELS } from "@/lib/core/modelRegistry";
import { MODEL_IDS } from "@/lib/utils/constants";
import { getEffectiveCodexEntries } from "./codexMigration";
import { countChapterWords } from "./draftStorage";
import { sanitizeExportFilename } from "./manuscriptExporter";
import { NovelcrafterStoryStateSchema } from "./storySchemas";
import { NOVELCRAFTER_FEATURE_SLOTS, type NovelcrafterStoryState } from "./types";

export const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB hard cap

export const StoryBackupEnvelopeSchema = z.object({
  schemaVersion: z.literal(4),
  exportedAt: z.string().min(1).max(64),
  storyTitle: z.string().max(200),
  state: NovelcrafterStoryStateSchema,
});
export type StoryBackupEnvelope = z.infer<typeof StoryBackupEnvelopeSchema>;

export interface StoryBackupStats {
  chapters: number;
  codex: number;
  words: number;
}

export function computeBackupStats(state: NovelcrafterStoryState): StoryBackupStats {
  return {
    chapters: state.chapters.length,
    codex: getEffectiveCodexEntries(state.storyBible).length,
    words: state.chapters.reduce((sum, ch) => sum + countChapterWords(ch.content), 0),
  };
}

export function buildStoryBackupJsonBlob(params: {
  storyTitle: string;
  storyState: NovelcrafterStoryState;
}): { blob: Blob; filename: string; content: string; stats: StoryBackupStats } {
  const cleanTitle = params.storyTitle.trim() || "Novelcrafter Story";
  const envelope: StoryBackupEnvelope = {
    schemaVersion: 4,
    exportedAt: new Date().toISOString(),
    storyTitle: cleanTitle,
    state: params.storyState,
  };
  const content = JSON.stringify(envelope, null, 2);
  return {
    blob: new Blob([content], { type: "application/json;charset=utf-8" }),
    filename: sanitizeExportFilename(cleanTitle, "json"),
    content,
    stats: computeBackupStats(params.storyState),
  };
}

export function parseAndValidateStoryBackupJson(
  rawText: string
):
  | { ok: true; envelope: StoryBackupEnvelope; stats: StoryBackupStats }
  | { ok: false; code: "FILE_TOO_LARGE" | "INVALID_JSON" | "INVALID_SCHEMA"; message: string } {
  const byteLength = new TextEncoder().encode(rawText).byteLength;
  if (byteLength > MAX_BACKUP_FILE_BYTES) {
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      message: "Backup file exceeds 5 MiB limit",
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      code: "INVALID_JSON",
      message: "Invalid JSON syntax",
    };
  }

  const validated = StoryBackupEnvelopeSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      ok: false,
      code: "INVALID_SCHEMA",
      message: validated.error.issues[0]?.message || "Invalid backup schema",
    };
  }

  return {
    ok: true,
    envelope: validated.data,
    stats: computeBackupStats(validated.data.state),
  };
}

function isAllowedBackupModelId(modelId: string, allowedModelIds: ReadonlySet<string>): boolean {
  const trimmed = modelId.trim();
  if (!trimmed) return false;
  if (trimmed === MODEL_IDS.NOVELCRAFTER || trimmed === MODEL_IDS.IMAGE_STUDIO) {
    return false;
  }
  return isModelAllowedById(trimmed, allowedModelIds);
}

/**
 * Reconciles imported backup models against user allowlist; explicitly rejects internal studio sentinels
 * and resets unavailable featureModels slots to "inherit" (Audit Run 5 Minor #1).
 */
export function reconcileImportedBackupModels(
  state: NovelcrafterStoryState,
  allowedModelIds: ReadonlySet<string>,
  fallbackModelId: string
): { state: NovelcrafterStoryState; replacedModels: string[] } {
  const replacedSet = new Set<string>();

  const firstAllowedSelectable =
    SELECTABLE_MODELS.find((m) => isAllowedBackupModelId(m.id, allowedModelIds))?.id ??
    DEFAULT_MODEL;
  const safeFallback = isAllowedBackupModelId(fallbackModelId, allowedModelIds)
    ? fallbackModelId
    : firstAllowedSelectable;

  let nextSelectedModel = state.selectedModel;
  if (!isAllowedBackupModelId(state.selectedModel, allowedModelIds)) {
    replacedSet.add(state.selectedModel);
    nextSelectedModel = safeFallback;
  }

  const prevFeatureModels = state.routing.featureModels;
  let nextFeatureModels = prevFeatureModels;
  if (prevFeatureModels) {
    const updatedSlots = { ...prevFeatureModels };
    let changed = false;
    for (const slot of NOVELCRAFTER_FEATURE_SLOTS) {
      const slotVal = prevFeatureModels[slot];
      if (slotVal && slotVal !== "inherit" && !isAllowedBackupModelId(slotVal, allowedModelIds)) {
        replacedSet.add(slotVal);
        updatedSlots[slot] = "inherit";
        changed = true;
      }
    }
    if (changed) {
      nextFeatureModels = updatedSlots;
    }
  }

  const replacedModels = Array.from(replacedSet);
  if (replacedModels.length === 0) {
    return { state, replacedModels: [] };
  }

  return {
    state: {
      ...state,
      selectedModel: nextSelectedModel,
      routing: {
        ...state.routing,
        ...(nextFeatureModels ? { featureModels: nextFeatureModels } : {}),
      },
    },
    replacedModels,
  };
}
