// /lib/features/novelcrafter/codexLimits.ts
// Field-level clamping & normalization for Unified Codex, Workshop Chat, and Plot Matrix (Phase 4).

import {
  CODEX_CATEGORIES,
  CODEX_MIGRATED_SOURCES,
  MAX_CODEX_APPEARANCE_CHARS,
  MAX_CODEX_DESCRIPTION_CHARS,
  MAX_CODEX_ENTRIES,
  MAX_CODEX_PRIVATE_NOTES_CHARS,
  MAX_CODEX_PROGRESSIONS,
  MAX_CODEX_PROGRESSION_NOTE_CHARS,
  MAX_CODEX_RELATIONS,
  MAX_CODEX_SUMMARY_CHARS,
  MAX_CODEX_TAGS,
  MAX_CODEX_TAG_CHARS,
  MAX_PLOT_MATRIX_CELLS,
  MAX_PLOT_MATRIX_NOTE_CHARS,
  MAX_WORKSHOP_MESSAGES,
  MAX_WORKSHOP_MESSAGE_CHARS,
  MAX_WORKSHOP_THINKING_CHARS,
  createEmptyPlotMatrixData,
  type CodexCategory,
  type CodexEntry,
  type CodexMigratedSource,
  type CodexProgression,
  type CodexRelation,
  type PlotMatrixCell,
  type PlotMatrixData,
  type WorkshopChatMessage,
} from "./codexSchemas";
import { MAX_CODEX_ALIASES, MAX_CODEX_ALIAS_CHARS } from "./storyConstants";

function clampString(val: unknown, max: number, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  return val.length > max ? val.slice(0, max) : val;
}

export function claimUniqueId(candidate: string, seenIds: Set<string>, index: number): string {
  if (!seenIds.has(candidate)) {
    seenIds.add(candidate);
    return candidate;
  }
  const base = candidate.slice(0, 88);
  let suffix = index + 1;
  let next = `${base}-${suffix}`;
  while (seenIds.has(next)) {
    suffix += 1;
    next = `${base}-${suffix}`;
  }
  seenIds.add(next);
  return next;
}

function normalizeUniqueChips(
  raw: unknown,
  maxItems: number,
  maxChars: number
): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const result: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && result.length < maxItems; i += 1) {
    const trimmed = clampString(raw[i], maxChars).trim();
    if (!trimmed) continue;
    const key = trimmed.normalize("NFC").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result.length > 0 ? result : undefined;
}

export function normalizeCodexRelations(raw: unknown): CodexRelation[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const result: CodexRelation[] = [];
  const seen = new Set<string>();
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length && result.length < MAX_CODEX_RELATIONS; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const targetId = clampString(obj.targetId, 100).trim();
    if (!targetId) continue;
    const label = clampString(obj.label, 120).trim();
    const dedupKey = `${targetId}::${label.toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const rawId = clampString(obj.id, 100, `rel-${i + 1}`).trim() || `rel-${i + 1}`;
    const id = claimUniqueId(rawId, seenIds, i);
    result.push({ id, targetId, label });
  }
  return result.length > 0 ? result : undefined;
}

export function normalizeCodexProgressions(raw: unknown): CodexProgression[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const result: CodexProgression[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length && result.length < MAX_CODEX_PROGRESSIONS; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const chapterId = clampString(obj.chapterId, 100).trim();
    const note = clampString(obj.note, MAX_CODEX_PROGRESSION_NOTE_CHARS).trim();
    if (!chapterId || !note) continue;
    const rawId = clampString(obj.id, 100, `prog-${i + 1}`).trim() || `prog-${i + 1}`;
    const id = claimUniqueId(rawId, seenIds, i);
    const createdAt =
      typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt) && obj.createdAt >= 0
        ? Math.floor(obj.createdAt)
        : 0;
    result.push({ id, chapterId, note, createdAt });
  }
  return result.length > 0 ? result : undefined;
}

function normalizeCategory(raw: unknown): CodexCategory {
  if (typeof raw === "string" && (CODEX_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as CodexCategory;
  }
  return "lore";
}

export function normalizeCodexEntries(raw: unknown): CodexEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: CodexEntry[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length && entries.length < MAX_CODEX_ENTRIES; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const name = clampString(obj.name, 150).trim();
    if (!name) continue;

    const rawId = clampString(obj.id, 100, `codex-${i + 1}`).trim() || `codex-${i + 1}`;
    const id = claimUniqueId(rawId, seenIds, i);

    const aliases = normalizeUniqueChips(obj.aliases, MAX_CODEX_ALIASES, MAX_CODEX_ALIAS_CHARS);
    const tags = normalizeUniqueChips(obj.tags, MAX_CODEX_TAGS, MAX_CODEX_TAG_CHARS);
    const relations = normalizeCodexRelations(obj.relations);
    const progressions = normalizeCodexProgressions(obj.progressions);
    const migratedFrom =
      typeof obj.migratedFrom === "string" &&
      (CODEX_MIGRATED_SOURCES as readonly string[]).includes(obj.migratedFrom)
        ? (obj.migratedFrom as CodexMigratedSource)
        : undefined;

    entries.push({
      id,
      category: normalizeCategory(obj.category),
      name,
      role: clampString(obj.role, 150),
      summary: clampString(obj.summary, MAX_CODEX_SUMMARY_CHARS),
      description: clampString(obj.description, MAX_CODEX_DESCRIPTION_CHARS),
      ...(typeof obj.appearance === "string" && obj.appearance.length > 0
        ? { appearance: clampString(obj.appearance, MAX_CODEX_APPEARANCE_CHARS) }
        : {}),
      ...(aliases ? { aliases } : {}),
      ...(tags ? { tags } : {}),
      ...(relations ? { relations } : {}),
      ...(typeof obj.relationsText === "string" && obj.relationsText.length > 0
        ? { relationsText: clampString(obj.relationsText, 2_000) }
        : {}),
      ...(typeof obj.privateNotes === "string" && obj.privateNotes.length > 0
        ? { privateNotes: clampString(obj.privateNotes, MAX_CODEX_PRIVATE_NOTES_CHARS) }
        : {}),
      visibleToAI: obj.visibleToAI !== false,
      ...(typeof obj.alwaysInclude === "boolean" ? { alwaysInclude: obj.alwaysInclude } : {}),
      ...(typeof obj.descriptionVisibleToAI === "boolean"
        ? { descriptionVisibleToAI: obj.descriptionVisibleToAI }
        : {}),
      ...(typeof obj.appearanceVisibleToAI === "boolean"
        ? { appearanceVisibleToAI: obj.appearanceVisibleToAI }
        : {}),
      ...(typeof obj.relationsVisibleToAI === "boolean"
        ? { relationsVisibleToAI: obj.relationsVisibleToAI }
        : {}),
      ...(typeof obj.privateNotesVisibleToAI === "boolean"
        ? { privateNotesVisibleToAI: obj.privateNotesVisibleToAI }
        : {}),
      ...(progressions ? { progressions } : {}),
      ...(typeof obj.isPovCharacter === "boolean" ? { isPovCharacter: obj.isPovCharacter } : {}),
      ...(migratedFrom ? { migratedFrom } : {}),
    });
  }
  return entries;
}

export function normalizeWorkshopChatMessages(
  raw: unknown,
  now = Date.now()
): WorkshopChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const parsed: WorkshopChatMessage[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    if (obj.role !== "user" && obj.role !== "assistant") continue;
    const content = clampString(obj.content, MAX_WORKSHOP_MESSAGE_CHARS);
    if (!content.trim() && obj.role === "user") continue;

    const rawId = clampString(obj.id, 100, `ws-${i + 1}`).trim() || `ws-${i + 1}`;
    const id = claimUniqueId(rawId, seenIds, i);
    const thinking =
      typeof obj.thinking === "string" && obj.thinking.trim()
        ? clampString(obj.thinking, MAX_WORKSHOP_THINKING_CHARS)
        : undefined;
    const contextSummary = normalizeUniqueChips(obj.contextSummary, 10, 160);
    const createdAt =
      typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt) && obj.createdAt >= 0
        ? Math.floor(obj.createdAt)
        : now;

    parsed.push({
      id,
      role: obj.role,
      content,
      ...(thinking ? { thinking } : {}),
      ...(typeof obj.model === "string" && obj.model.trim()
        ? { model: clampString(obj.model, 100).trim() }
        : {}),
      ...(typeof obj.routedModel === "string" && obj.routedModel.trim()
        ? { routedModel: clampString(obj.routedModel, 150).trim() }
        : {}),
      ...(contextSummary ? { contextSummary } : {}),
      createdAt,
    });
  }
  return parsed.length > MAX_WORKSHOP_MESSAGES ? parsed.slice(-MAX_WORKSHOP_MESSAGES) : parsed;
}

export function normalizePlotMatrixData(raw: unknown): PlotMatrixData {
  if (!raw || typeof raw !== "object") return createEmptyPlotMatrixData();
  const root = raw as Record<string, unknown>;
  const rawCells = root.cells;
  if (!rawCells || typeof rawCells !== "object" || Array.isArray(rawCells)) {
    return createEmptyPlotMatrixData();
  }

  const cells: Record<string, PlotMatrixCell> = {};
  let count = 0;
  for (const [key, val] of Object.entries(rawCells as Record<string, unknown>)) {
    if (count >= MAX_PLOT_MATRIX_CELLS) break;
    const trimmedKey = key.trim().slice(0, 220);
    if (!trimmedKey || !trimmedKey.includes("::") || !val || typeof val !== "object") continue;
    const obj = val as Record<string, unknown>;
    const note =
      typeof obj.note === "string" ? clampString(obj.note, MAX_PLOT_MATRIX_NOTE_CHARS).trim() : "";
    const tagged = obj.tagged === true ? true : undefined;
    const isPov = obj.isPov === true ? true : undefined;
    if (!tagged && !isPov && !note) continue;
    cells[trimmedKey] = {
      ...(tagged ? { tagged } : {}),
      ...(isPov ? { isPov } : {}),
      ...(note ? { note } : {}),
    };
    count += 1;
  }
  return { cells };
}
