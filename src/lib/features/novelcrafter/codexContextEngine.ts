// /lib/features/novelcrafter/codexContextEngine.ts
// Unified Codex context resolver: progression <= K temporal guard, 1-hop relation expansion, privateNotes privacy fail-safe.

import { isCodexCardMatchedInContext } from "./codexMatcher";
import { getEffectiveCodexEntries } from "./codexMigration";
import type { CodexCategory, CodexEntry, CodexProgression } from "./codexSchemas";
import type { StoryBible } from "./storySchemas";

export const DEFAULT_MAX_ONE_HOP_ENTRIES = 8 as const;
export const DEFAULT_MAX_ONE_HOP_CHARS = 4_000 as const;

export interface ResolveCodexContextOptions {
  activeContextText?: string;
  activeChapterId?: string;
  chapterIdsOrder?: readonly string[];
  mode?: "ai" | "author_export";
  maxOneHopEntries?: number;
  maxOneHopChars?: number;
}

export interface ResolvedCodexSelection {
  directEntries: CodexEntry[];
  oneHopEntries: CodexEntry[];
  filteredProgressionsByEntryId: Map<string, CodexProgression[]>;
  chapterOrderMap: Map<string, number>;
}

const CATEGORY_LABELS: Record<CodexCategory, string> = {
  character: "Character",
  location: "Location",
  faction: "Faction",
  item: "Item",
  lore: "Lore",
  subplot: "Subplot",
};

function buildChapterOrderMap(chapterIdsOrder?: readonly string[]): Map<string, number> {
  const map = new Map<string, number>();
  if (!chapterIdsOrder) return map;
  for (let i = 0; i < chapterIdsOrder.length; i += 1) {
    const id = chapterIdsOrder[i];
    if (id && !map.has(id)) map.set(id, i);
  }
  return map;
}

export function filterProgressionsByChapterOrder(
  progressions: readonly CodexProgression[] | undefined,
  activeChapterId: string | undefined,
  chapterOrderMap: ReadonlyMap<string, number>,
  mode: "ai" | "author_export" = "ai"
): CodexProgression[] {
  if (!progressions || progressions.length === 0) return [];
  if (mode === "author_export" || !activeChapterId || chapterOrderMap.size === 0) {
    return progressions.toSorted((a, b) => {
      const oa = chapterOrderMap.get(a.chapterId) ?? Number.MAX_SAFE_INTEGER;
      const ob = chapterOrderMap.get(b.chapterId) ?? Number.MAX_SAFE_INTEGER;
      return oa - ob || a.createdAt - b.createdAt;
    });
  }

  const activeOrder = chapterOrderMap.get(activeChapterId);
  if (activeOrder === undefined) return [];

  return progressions
    .filter((prog) => {
      const progOrder = chapterOrderMap.get(prog.chapterId);
      return progOrder !== undefined && progOrder <= activeOrder;
    })
    .sort((a, b) => {
      const oa = chapterOrderMap.get(a.chapterId) ?? 0;
      const ob = chapterOrderMap.get(b.chapterId) ?? 0;
      return oa - ob || a.createdAt - b.createdAt;
    });
}

function estimateCodexEntryChars(
  entry: CodexEntry,
  progressions: readonly CodexProgression[]
): number {
  let len = entry.name.length + entry.role.length + entry.summary.length + entry.description.length;
  len += entry.appearance?.length ?? 0;
  len += entry.relationsText?.length ?? 0;
  for (const p of progressions) len += p.note.length + 24;
  return len;
}

export function resolveCodexContextForChapter(
  storyBible: StoryBible,
  options?: ResolveCodexContextOptions
): ResolvedCodexSelection {
  const entries = getEffectiveCodexEntries(storyBible);
  const mode = options?.mode ?? "ai";
  const maxOneHopEntries = options?.maxOneHopEntries ?? DEFAULT_MAX_ONE_HOP_ENTRIES;
  const maxOneHopChars = options?.maxOneHopChars ?? DEFAULT_MAX_ONE_HOP_CHARS;
  const chapterOrderMap = buildChapterOrderMap(options?.chapterIdsOrder);

  if (mode === "author_export") {
    const progMap = new Map<string, CodexProgression[]>();
    for (const entry of entries) {
      progMap.set(
        entry.id,
        filterProgressionsByChapterOrder(
          entry.progressions,
          options?.activeChapterId,
          chapterOrderMap,
          "author_export"
        )
      );
    }
    return {
      directEntries: entries,
      oneHopEntries: [],
      filteredProgressionsByEntryId: progMap,
      chapterOrderMap,
    };
  }

  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  const directEntries = entries.filter((entry) =>
    isCodexCardMatchedInContext(entry, options?.activeContextText)
  );
  const directIds = new Set(directEntries.map((entry) => entry.id));

  const oneHopEntries: CodexEntry[] = [];
  const oneHopIds = new Set<string>();
  let oneHopChars = 0;

  if (options?.activeContextText !== undefined && maxOneHopEntries > 0 && maxOneHopChars > 0) {
    for (const direct of directEntries) {
      if (direct.relationsVisibleToAI === false) continue;
      for (const rel of direct.relations ?? []) {
        if (oneHopEntries.length >= maxOneHopEntries) break;
        if (directIds.has(rel.targetId) || oneHopIds.has(rel.targetId)) continue;
        const target = entryById.get(rel.targetId);
        if (!target || target.visibleToAI === false) continue;
        const filteredProg = filterProgressionsByChapterOrder(
          target.progressions,
          options?.activeChapterId,
          chapterOrderMap,
          "ai"
        );
        const estChars = estimateCodexEntryChars(target, filteredProg);
        if (oneHopEntries.length > 0 && oneHopChars + estChars > maxOneHopChars) continue;
        oneHopIds.add(target.id);
        oneHopEntries.push(target);
        oneHopChars += estChars;
      }
      if (oneHopEntries.length >= maxOneHopEntries) break;
    }
  }

  const filteredProgressionsByEntryId = new Map<string, CodexProgression[]>();
  for (const entry of [...directEntries, ...oneHopEntries]) {
    filteredProgressionsByEntryId.set(
      entry.id,
      filterProgressionsByChapterOrder(
        entry.progressions,
        options?.activeChapterId,
        chapterOrderMap,
        "ai"
      )
    );
  }

  return { directEntries, oneHopEntries, filteredProgressionsByEntryId, chapterOrderMap };
}

function serializeCodexEntryBlock(
  entry: CodexEntry,
  progressions: readonly CodexProgression[],
  entryNameById: ReadonlyMap<string, string>,
  chapterOrderMap: ReadonlyMap<string, number>,
  includedIds: ReadonlySet<string>,
  mode: "ai" | "author_export",
  isOneHop: boolean
): string {
  const includeAll = mode === "author_export";
  const categoryBadge =
    entry.category === "character" ? "" : ` [${CATEGORY_LABELS[entry.category]}]`;
  const roleBadge = entry.role ? ` (${entry.role})` : "";
  const hopBadge = isOneHop ? " [1-hop related]" : "";
  const headerParts = [`### ${entry.name}${categoryBadge}${roleBadge}${hopBadge}`];

  if (entry.aliases && entry.aliases.length > 0) {
    headerParts.push(`Aliases: ${entry.aliases.join(", ")}`);
  }
  if (entry.tags && entry.tags.length > 0) {
    headerParts.push(`Tags: ${entry.tags.join(", ")}`);
  }
  const showDesc =
    (includeAll || entry.descriptionVisibleToAI !== false) && Boolean(entry.description.trim());
  const trimmedSummary = entry.summary.trim();
  if (
    trimmedSummary &&
    trimmedSummary !== entry.description.trim() &&
    (includeAll || entry.descriptionVisibleToAI !== false)
  ) {
    headerParts.push(`Summary: ${trimmedSummary}`);
  }
  if ((includeAll || entry.appearanceVisibleToAI !== false) && entry.appearance?.trim()) {
    headerParts.push(`Appearance: ${entry.appearance.trim()}`);
  }
  if (showDesc) {
    headerParts.push(
      entry.category === "character"
        ? `Traits: ${entry.description.trim()}`
        : `Details: ${entry.description.trim()}`
    );
  }
  if (includeAll || entry.relationsVisibleToAI !== false) {
    const structuredRels = (entry.relations ?? [])
      .filter((rel) =>
        includeAll
          ? entryNameById.has(rel.targetId)
          : includedIds.has(rel.targetId) && entryNameById.has(rel.targetId)
      )
      .map((rel) => {
        const targetName = entryNameById.get(rel.targetId);
        if (!targetName) return "";
        return rel.label ? `${targetName} (${rel.label})` : targetName;
      })
      .filter(Boolean);
    const relLine = [structuredRels.join("; "), entry.relationsText?.trim() ?? ""]
      .filter(Boolean)
      .join(" | ");
    if (relLine) headerParts.push(`Relationships: ${relLine}`);
  }
  // Fail-safe privacy guard: only include privateNotes when explicitly toggled true (or author_export)
  if ((includeAll || entry.privateNotesVisibleToAI === true) && entry.privateNotes?.trim()) {
    headerParts.push(`Secret: ${entry.privateNotes.trim()}`);
  }
  if (progressions.length > 0) {
    const progLines = progressions.map((p) => {
      const idx = chapterOrderMap.get(p.chapterId);
      const chTag = idx !== undefined ? `Ch.${idx + 1}` : p.chapterId;
      return `- [${chTag}]: ${p.note.trim()}`;
    });
    headerParts.push(`Progressions:\n${progLines.join("\n")}`);
  }

  return headerParts.join("\n");
}

export function serializeUnifiedCodexEntries(
  storyBible: StoryBible,
  options?: ResolveCodexContextOptions
): {
  charactersText: string;
  worldbuildingText: string;
  outlineText: string;
} {
  const mode = options?.mode ?? "ai";
  const allEntries = getEffectiveCodexEntries(storyBible);
  const entryNameById = new Map(allEntries.map((e) => [e.id, e.name]));
  const { directEntries, oneHopEntries, filteredProgressionsByEntryId, chapterOrderMap } =
    resolveCodexContextForChapter(storyBible, options);

  const oneHopIdSet = new Set(oneHopEntries.map((e) => e.id));
  const combined = [...directEntries, ...oneHopEntries];
  const includedIds = new Set(combined.map((e) => e.id));

  const charBlocks: string[] = [];
  const worldBlocks: string[] = [];
  for (const entry of combined) {
    const progs = filteredProgressionsByEntryId.get(entry.id) ?? [];
    const block = serializeCodexEntryBlock(
      entry,
      progs,
      entryNameById,
      chapterOrderMap,
      includedIds,
      mode,
      oneHopIdSet.has(entry.id)
    );
    if (entry.category === "character") charBlocks.push(block);
    else worldBlocks.push(block);
  }

  const charactersText = [...charBlocks, storyBible.characters.trim()].filter(Boolean).join("\n\n");
  const worldbuildingText = [...worldBlocks, storyBible.worldbuilding.trim()]
    .filter(Boolean)
    .join("\n\n");

  const structuredOutline = (storyBible.outlineItems || [])
    .map((item) =>
      item.type === "act"
        ? `## ${item.title}\n${item.summary.trim()}`
        : `### ${item.title}\n${item.summary.trim()}`
    )
    .join("\n\n");

  const outlineText = [structuredOutline, storyBible.outline.trim()].filter(Boolean).join("\n\n");
  return { charactersText, worldbuildingText, outlineText };
}
