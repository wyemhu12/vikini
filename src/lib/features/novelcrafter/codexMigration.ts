// /lib/features/novelcrafter/codexMigration.ts
// Idempotent non-destructive migration from legacy dual-model Story Bible to Unified Codex (Phase 4).

import { normalizeCodexEntries } from "./codexLimits";
import {
  MAX_CODEX_DESCRIPTION_CHARS,
  MAX_CODEX_ENTRIES,
  MAX_CODEX_SUMMARY_CHARS,
  type CodexCategory,
  type CodexEntry,
  type CodexMigratedSource,
} from "./codexSchemas";
import { MAX_CHAPTERS } from "./storyConstants";
import type { StoryBible, StoryBibleCharacterCard, StoryBibleWorldElement } from "./storySchemas";

type LegacyBibleFields = Pick<
  StoryBible,
  | "characters"
  | "charactersVisibleToAI"
  | "characterCards"
  | "worldbuilding"
  | "worldbuildingVisibleToAI"
  | "worldElements"
> & {
  codexEntries?: CodexEntry[];
  codexMigrated?: boolean;
};

const HEADING_BLOCK_REGEX = /(?:^|\n)#{2,3}\s+([^\n]+)/g;

export function inferCodexCategoryFromWorldLabel(label: string): CodexCategory {
  const norm = label.normalize("NFC").toLowerCase();
  if (/nhân vật|character|npc|cast|protagonist|villain|hero/.test(norm)) return "character";
  if (/địa điểm|location|place|setting|thành phố|vương quốc|region|city|world/.test(norm)) {
    return "location";
  }
  if (/phe phái|tổ chức|faction|guild|clan|organization|empire|kingdom|sect|môn phái/.test(norm)) {
    return "faction";
  }
  if (/vật phẩm|bảo vật|vũ khí|item|artifact|weapon|relic|object|trang bị/.test(norm)) {
    return "item";
  }
  if (/tuyến truyện|subplot|arc|plotline|mạch phụ/.test(norm)) return "subplot";
  return "lore";
}

function buildEntrySummary(raw: string): string {
  const firstLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return "";
  return firstLine.slice(0, MAX_CODEX_SUMMARY_CHARS);
}

function hashShortKey(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function convertLegacyCharacterCardToCodexEntry(card: StoryBibleCharacterCard): CodexEntry {
  const traitsVisible = card.traitsVisibleToAI !== false;
  return {
    id: card.id,
    category: "character",
    name: card.name,
    role: card.role ?? "",
    summary: traitsVisible
      ? buildEntrySummary(card.traits || card.role || "")
      : buildEntrySummary(card.role || ""),
    description: (card.traits ?? "").slice(0, MAX_CODEX_DESCRIPTION_CHARS),
    ...(card.appearance ? { appearance: card.appearance } : {}),
    ...(card.aliases && card.aliases.length > 0 ? { aliases: [...card.aliases] } : {}),
    ...(card.relationships ? { relationsText: card.relationships } : {}),
    ...(card.secret ? { privateNotes: card.secret } : {}),
    visibleToAI: card.visibleToAI !== false,
    ...(typeof card.alwaysInclude === "boolean" ? { alwaysInclude: card.alwaysInclude } : {}),
    ...(typeof card.traitsVisibleToAI === "boolean"
      ? { descriptionVisibleToAI: card.traitsVisibleToAI }
      : {}),
    ...(typeof card.appearanceVisibleToAI === "boolean"
      ? { appearanceVisibleToAI: card.appearanceVisibleToAI }
      : {}),
    ...(typeof card.relationshipsVisibleToAI === "boolean"
      ? { relationsVisibleToAI: card.relationshipsVisibleToAI }
      : {}),
    ...(typeof card.secretVisibleToAI === "boolean"
      ? { privateNotesVisibleToAI: card.secretVisibleToAI }
      : { privateNotesVisibleToAI: false }),
    migratedFrom: "legacy_character_card",
  };
}

export function convertLegacyWorldElementToCodexEntry(el: StoryBibleWorldElement): CodexEntry {
  const category = inferCodexCategoryFromWorldLabel(el.category || el.name);
  return {
    id: el.id,
    category,
    name: el.name,
    role: el.category ?? "",
    summary: buildEntrySummary(el.description || el.category || ""),
    description: (el.description ?? "").slice(0, MAX_CODEX_DESCRIPTION_CHARS),
    ...(el.aliases && el.aliases.length > 0 ? { aliases: [...el.aliases] } : {}),
    visibleToAI: el.visibleToAI !== false,
    ...(typeof el.alwaysInclude === "boolean" ? { alwaysInclude: el.alwaysInclude } : {}),
    migratedFrom: "legacy_world_element",
  };
}

export function parseLegacyFreeTextBlocks(
  rawText: string,
  source: Extract<CodexMigratedSource, "legacy_characters" | "legacy_worldbuilding">,
  visibleToAI: boolean,
  defaultCategory: CodexCategory
): CodexEntry[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const matches = [...trimmed.matchAll(HEADING_BLOCK_REGEX)];
  if (matches.length === 0) {
    const label =
      source === "legacy_characters" ? "Ghi chú nhân vật (Legacy)" : "Ghi chú thế giới (Legacy)";
    return [
      {
        id: `migrated-${source}-${hashShortKey(trimmed)}`,
        category: defaultCategory,
        name: label,
        role: "",
        summary: buildEntrySummary(trimmed),
        description: trimmed.slice(0, MAX_CODEX_DESCRIPTION_CHARS),
        visibleToAI,
        alwaysInclude: true,
        migratedFrom: source,
      },
    ];
  }

  const entries: CodexEntry[] = [];
  const preambleEnd = matches[0].index ?? 0;
  const preamble = trimmed.slice(0, preambleEnd).trim();
  if (preamble) {
    const preambleLabel =
      source === "legacy_characters"
        ? "Ghi chú nhân vật chung (Legacy)"
        : "Ghi chú thế giới chung (Legacy)";
    entries.push({
      id: `migrated-${source}-preamble-${hashShortKey(preamble)}`,
      category: defaultCategory,
      name: preambleLabel,
      role: "",
      summary: buildEntrySummary(preamble),
      description: preamble.slice(0, MAX_CODEX_DESCRIPTION_CHARS),
      visibleToAI,
      alwaysInclude: true,
      migratedFrom: source,
    });
  }

  for (let i = 0; i < matches.length && entries.length < MAX_CHAPTERS; i += 1) {
    const match = matches[i];
    const heading = (match[1] ?? "").trim().slice(0, 150);
    if (!heading) continue;
    const bodyStart = (match.index ?? 0) + match[0].length;
    const bodyEnd =
      i + 1 < matches.length ? (matches[i + 1].index ?? trimmed.length) : trimmed.length;
    const body = trimmed.slice(bodyStart, bodyEnd).trim();
    const category =
      source === "legacy_characters"
        ? "character"
        : inferCodexCategoryFromWorldLabel(`${heading} ${body.slice(0, 120)}`);
    entries.push({
      id: `migrated-${source}-${i + 1}-${hashShortKey(heading)}`,
      category,
      name: heading,
      role: "",
      summary: buildEntrySummary(body || heading),
      description: (body || heading).slice(0, MAX_CODEX_DESCRIPTION_CHARS),
      visibleToAI,
      alwaysInclude: true,
      migratedFrom: source,
    });
  }

  return entries;
}

function mergeCodexEntryLists(base: CodexEntry[], incoming: CodexEntry[]): CodexEntry[] {
  const result = [...base];
  const seenIds = new Set(base.map((entry) => entry.id));
  const seenCategoryNames = new Set(
    base.map((entry) => `${entry.category}::${entry.name.normalize("NFC").toLowerCase()}`)
  );

  for (const candidate of incoming) {
    if (result.length >= MAX_CODEX_ENTRIES) break;
    const catNameKey = `${candidate.category}::${candidate.name.normalize("NFC").toLowerCase()}`;
    if (seenIds.has(candidate.id) || seenCategoryNames.has(catNameKey)) continue;
    seenIds.add(candidate.id);
    seenCategoryNames.add(catNameKey);
    result.push(candidate);
  }
  return result;
}

function convertStructuredLegacyCards(bible: LegacyBibleFields): CodexEntry[] {
  const migrated: CodexEntry[] = [];
  for (const card of bible.characterCards ?? []) {
    migrated.push(convertLegacyCharacterCardToCodexEntry(card));
  }
  for (const el of bible.worldElements ?? []) {
    migrated.push(convertLegacyWorldElementToCodexEntry(el));
  }
  return migrated;
}

function convertAllLegacyFields(bible: LegacyBibleFields): CodexEntry[] {
  const migrated: CodexEntry[] = convertStructuredLegacyCards(bible);
  if ((bible.characters ?? "").trim()) {
    migrated.push(
      ...parseLegacyFreeTextBlocks(
        bible.characters,
        "legacy_characters",
        bible.charactersVisibleToAI !== false,
        "character"
      )
    );
  }
  if ((bible.worldbuilding ?? "").trim()) {
    migrated.push(
      ...parseLegacyFreeTextBlocks(
        bible.worldbuilding,
        "legacy_worldbuilding",
        bible.worldbuildingVisibleToAI !== false,
        "lore"
      )
    );
  }
  return migrated;
}

export function migrateLegacyBibleToUnifiedCodex(bible: StoryBible): StoryBible {
  const legacy = bible as StoryBible & LegacyBibleFields;
  const existingCodex = normalizeCodexEntries(legacy.codexEntries);
  const hasLegacyContent =
    (legacy.characterCards?.length ?? 0) > 0 ||
    (legacy.worldElements?.length ?? 0) > 0 ||
    (legacy.characters ?? "").trim().length > 0 ||
    (legacy.worldbuilding ?? "").trim().length > 0;

  if (legacy.codexMigrated === true && !hasLegacyContent) {
    return {
      ...bible,
      characters: "",
      characterCards: [],
      worldbuilding: "",
      worldElements: [],
      codexEntries: existingCodex,
      codexMigrated: true,
    };
  }

  const migratedFromLegacy = convertAllLegacyFields(legacy);
  const merged = mergeCodexEntryLists(existingCodex, migratedFromLegacy);

  return {
    ...bible,
    characters: "",
    characterCards: [],
    worldbuilding: "",
    worldElements: [],
    codexEntries: merged,
    codexMigrated: true,
  };
}

export function getEffectiveCodexEntries(bible: StoryBible): CodexEntry[] {
  const legacy = bible as StoryBible & LegacyBibleFields;
  const normalizedCodex = normalizeCodexEntries(legacy.codexEntries);
  const hasStructuredLegacy =
    (legacy.characterCards?.length ?? 0) > 0 || (legacy.worldElements?.length ?? 0) > 0;

  if (!hasStructuredLegacy) return normalizedCodex;
  return mergeCodexEntryLists(normalizedCodex, convertStructuredLegacyCards(legacy));
}

export function parseAiTextIntoCodexEntries(
  target: "characters" | "worldbuilding",
  rawText: string,
  existingEntries: readonly CodexEntry[],
  nowMs = Date.now()
): CodexEntry[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [...existingEntries];

  const source: Extract<CodexMigratedSource, "legacy_characters" | "legacy_worldbuilding"> =
    target === "characters" ? "legacy_characters" : "legacy_worldbuilding";
  const defaultCategory: CodexCategory = target === "characters" ? "character" : "lore";
  const parsed = parseLegacyFreeTextBlocks(trimmed, source, true, defaultCategory).map(
    (entry, idx) => ({
      ...entry,
      id: `ai-codex-${nowMs}-${idx + 1}`,
      migratedFrom: undefined,
    })
  );

  return mergeCodexEntryLists([...existingEntries], parsed);
}
