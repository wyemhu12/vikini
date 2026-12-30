// /lib/features/novelcrafter/codexEncryption.server.ts
// Unified Codex 6-category + legacy row encryption/decryption & story content character accounting (Phase 4).

import { parseEncryptedText } from "@/lib/core/brandedTypes";
import { decryptEncryptedText, encryptText } from "@/lib/core/encryption";
import { AppError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import {
  convertLegacyCharacterCardToCodexEntry,
  convertLegacyWorldElementToCodexEntry,
  getEffectiveCodexEntries,
} from "./codexMigration";
import type { CodexCategory, CodexEntry, PlotMatrixData } from "./codexSchemas";
import type {
  NovelcrafterChapter,
  NovelcrafterStoryState,
  StoryBible,
  StoryBibleCharacterCard,
  StoryBibleOutlineItem,
  StoryBibleWorldElement,
} from "./types";

const codexEncLogger = logger.withContext("codexEncryption");

export const GCM_CIPHERTEXT_REGEX = /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/;

export interface NormalizedCodexEntryRow {
  client_entry_id: string;
  entry_type: CodexCategory | "world" | "outline";
  sort_order: number;
  visible_to_ai: boolean;
  always_include: boolean;
  linked_chapter_id: string | null;
  payload_encrypted: string;
}

export function encryptCodexJsonField(value: unknown, fieldName: string): string {
  try {
    const encrypted = encryptText(JSON.stringify(value));
    if (!GCM_CIPHERTEXT_REGEX.test(encrypted)) {
      throw new Error(`Invalid GCM output for ${fieldName}`);
    }
    return encrypted;
  } catch (err: unknown) {
    throw new AppError(
      err instanceof Error ? `Encryption failed for ${fieldName}` : "Story encryption failed",
      500,
      "ENCRYPTION_ERROR"
    );
  }
}

export function decryptCodexJsonField<T>(ciphertext: unknown, fieldName: string): T {
  if (typeof ciphertext !== "string" || !GCM_CIPHERTEXT_REGEX.test(ciphertext)) {
    throw new AppError(
      `Story field "${fieldName}" is not valid GCM ciphertext`,
      500,
      "STORY_STATE_CORRUPTED"
    );
  }
  try {
    return JSON.parse(decryptEncryptedText(parseEncryptedText(ciphertext))) as T;
  } catch (err: unknown) {
    codexEncLogger.warn("Failed to decrypt codex field", {
      fieldName,
      reason: err instanceof Error ? err.name : "unknown",
    });
    throw new AppError(
      `Failed to decrypt story field "${fieldName}"`,
      500,
      "STORY_STATE_CORRUPTED"
    );
  }
}

export function encryptCodexRowsForRpc(storyBible: StoryBible): NormalizedCodexEntryRow[] {
  const effectiveEntries = getEffectiveCodexEntries(storyBible);
  return [
    ...effectiveEntries.map((entry, idx) => ({
      client_entry_id: entry.id,
      entry_type: entry.category,
      sort_order: idx,
      visible_to_ai: entry.visibleToAI,
      always_include: Boolean(entry.alwaysInclude),
      linked_chapter_id: null,
      payload_encrypted: encryptCodexJsonField(entry, `codex.${entry.category}`),
    })),
    ...(storyBible.outlineItems || []).map((item, idx) => ({
      client_entry_id: item.id,
      entry_type: "outline" as const,
      sort_order: idx,
      visible_to_ai: true,
      always_include: false,
      linked_chapter_id: item.linkedChapterId ?? null,
      payload_encrypted: encryptCodexJsonField(item, "codex.outline"),
    })),
  ];
}

function isPhase4CodexPayload(raw: unknown): raw is CodexEntry {
  return Boolean(
    raw &&
    typeof raw === "object" &&
    "category" in raw &&
    typeof (raw as Record<string, unknown>).category === "string"
  );
}

export function decryptCodexRows(rows: readonly NormalizedCodexEntryRow[]): {
  codexEntries: CodexEntry[];
  outlineItems: StoryBibleOutlineItem[];
} {
  const codexEntries: CodexEntry[] = [];
  const outlineItems: StoryBibleOutlineItem[] = [];

  for (const row of rows.toSorted((a, b) => a.sort_order - b.sort_order)) {
    if (row.entry_type === "outline") {
      outlineItems.push(
        decryptCodexJsonField<StoryBibleOutlineItem>(row.payload_encrypted, "codex.outline")
      );
      continue;
    }

    if (row.entry_type === "world") {
      const legacyWorld = decryptCodexJsonField<StoryBibleWorldElement>(
        row.payload_encrypted,
        "codex.world"
      );
      codexEntries.push(convertLegacyWorldElementToCodexEntry(legacyWorld));
      continue;
    }

    if (row.entry_type === "character") {
      const payload = decryptCodexJsonField<Record<string, unknown>>(
        row.payload_encrypted,
        "codex.character"
      );
      if (isPhase4CodexPayload(payload)) {
        codexEntries.push(payload);
      } else {
        codexEntries.push(
          convertLegacyCharacterCardToCodexEntry(payload as unknown as StoryBibleCharacterCard)
        );
      }
      continue;
    }

    codexEntries.push(
      decryptCodexJsonField<CodexEntry>(row.payload_encrypted, `codex.${row.entry_type}`)
    );
  }

  return { codexEntries, outlineItems };
}

function countChapterChars(ch: NovelcrafterChapter): number {
  return (
    ch.title.length +
    ch.scenes.length +
    ch.content.length +
    (ch.summary?.length ?? 0) +
    (ch.extraInstructions?.length ?? 0)
  );
}

function countCodexEntryChars(entry: CodexEntry): number {
  let sum =
    entry.name.length +
    entry.role.length +
    entry.summary.length +
    entry.description.length +
    (entry.appearance?.length ?? 0) +
    (entry.relationsText?.length ?? 0) +
    (entry.privateNotes?.length ?? 0);
  if (entry.aliases) sum += entry.aliases.join(", ").length;
  if (entry.tags) sum += entry.tags.join(", ").length;
  for (const rel of entry.relations ?? []) sum += rel.label.length;
  for (const prog of entry.progressions ?? []) sum += prog.note.length;
  return sum;
}

function countPlotMatrixChars(matrix?: PlotMatrixData): number {
  if (!matrix?.cells) return 0;
  let sum = 0;
  for (const cell of Object.values(matrix.cells)) {
    sum += cell.note?.length ?? 0;
  }
  return sum;
}

/**
 * Counts author-owned story content characters across bible text, Codex entries,
 * outline items, chapters, and plot matrix notes.
 * Deliberately excludes `workshopMessages` so clearing chat history never triggers DESTRUCTIVE_SAVE_REJECTED.
 */
export function computeUnifiedStoryContentChars(state: NovelcrafterStoryState): number {
  const b = state.storyBible;
  let total =
    b.braindump.length +
    b.genre.length +
    b.style.length +
    b.synopsis.length +
    b.characters.length +
    b.worldbuilding.length +
    b.outline.length;

  for (const entry of b.codexEntries ?? []) total += countCodexEntryChars(entry);
  for (const c of b.characterCards || []) {
    total +=
      c.name.length +
      c.role.length +
      c.traits.length +
      (c.appearance?.length ?? 0) +
      (c.relationships?.length ?? 0) +
      (c.secret?.length ?? 0) +
      (c.aliases ? c.aliases.join(", ").length : 0);
  }
  for (const w of b.worldElements || []) {
    total +=
      w.name.length +
      w.category.length +
      w.description.length +
      (w.aliases ? w.aliases.join(", ").length : 0);
  }
  for (const o of b.outlineItems || []) total += o.title.length + o.summary.length;
  for (const ch of state.chapters) total += countChapterChars(ch);
  total += countPlotMatrixChars(state.plotMatrix);
  return total;
}
