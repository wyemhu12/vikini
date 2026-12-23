// /lib/features/novelcrafter/conflictDiff.ts
// 2-way conflict diff builder (chapter & story scopes) plus non-destructive conflict resolution transforms.

import {
  buildConflictBackupCard,
  CONFLICT_BACKUP_ACTION_LABEL,
  countChapterWords,
  createChapterSnapshot,
  MAX_CONFLICT_BACKUP_CARDS,
} from "./draftReconciler";
import { computeWordDiff, type WordDiffSegment } from "./feedbackParser";
import {
  MAX_HISTORY_CARDS,
  type NovelcrafterChapter,
  type NovelcrafterHistoryCard,
  type NovelcrafterStoryState,
} from "./types";

export interface ConflictDiffItem {
  id: string;
  kind: "chapter" | "story_bible";
  label: string;
  chapterId?: string;
  localText: string;
  serverText: string;
  localWords: number;
  serverWords: number;
  segments: WordDiffSegment[];
}

function buildDiffItem(
  id: string,
  kind: "chapter" | "story_bible",
  label: string,
  localText: string,
  serverText: string,
  chapterId?: string
): ConflictDiffItem {
  return {
    id,
    kind,
    label,
    ...(chapterId ? { chapterId } : {}),
    localText,
    serverText,
    localWords: countChapterWords(localText),
    serverWords: countChapterWords(serverText),
    segments: computeWordDiff(serverText, localText),
  };
}

function formatChapterForDiff(ch: NovelcrafterChapter): string {
  const parts: string[] = [];
  if (ch.actTitle?.trim()) parts.push(`[Act] ${ch.actTitle.trim()}`);
  parts.push(`# ${ch.title}`);
  if (ch.summary?.trim()) parts.push(`[Summary] ${ch.summary.trim()}`);
  if (ch.scenes.trim()) parts.push(`[Scenes]\n${ch.scenes.trim()}`);
  if (ch.extraInstructions.trim()) parts.push(`[Extra]\n${ch.extraInstructions.trim()}`);
  if (ch.content.trim()) parts.push(ch.content.trim());
  return parts.join("\n\n");
}

function formatCharacterCardsForDiff(state: NovelcrafterStoryState): string {
  const cards = state.storyBible.characterCards;
  if (cards.length === 0) return "";
  const sorted = [...cards].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  );
  const lines = sorted.map((card) => {
    const header = card.role.trim() ? `${card.name} (${card.role.trim()})` : card.name;
    const details: string[] = [];
    if (card.traits.trim()) details.push(card.traits.trim());
    if (card.appearance?.trim()) details.push(`Appearance: ${card.appearance.trim()}`);
    if (card.relationships?.trim()) details.push(`Relations: ${card.relationships.trim()}`);
    if (card.secret?.trim()) details.push(`Secret: ${card.secret.trim()}`);
    const visibility = card.visibleToAI ? "" : " [AI: off]";
    return details.length > 0
      ? `- ${header}${visibility}: ${details.join(" | ")}`
      : `- ${header}${visibility}`;
  });
  return `[CharacterCards]\n${lines.join("\n")}`;
}

function formatWorldElementsForDiff(state: NovelcrafterStoryState): string {
  const elements = state.storyBible.worldElements;
  if (elements.length === 0) return "";
  const sorted = [...elements].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  );
  const lines = sorted.map((el) => {
    const category = el.category.trim() ? ` [${el.category.trim()}]` : "";
    const visibility = el.visibleToAI ? "" : " [AI: off]";
    const desc = el.description.trim();
    return desc
      ? `- ${el.name}${category}${visibility}: ${desc}`
      : `- ${el.name}${category}${visibility}`;
  });
  return `[WorldElements]\n${lines.join("\n")}`;
}

function formatOutlineItemsForDiff(state: NovelcrafterStoryState): string {
  const items = state.storyBible.outlineItems;
  if (items.length === 0) return "";
  const lines = items.map((item) => {
    const summary = item.summary.trim();
    return summary
      ? `- [${item.type}] ${item.title}: ${summary}`
      : `- [${item.type}] ${item.title}`;
  });
  return `[OutlineItems]\n${lines.join("\n")}`;
}

function formatCodexEntriesForDiff(state: NovelcrafterStoryState): string {
  const entries = state.storyBible.codexEntries ?? [];
  if (entries.length === 0) return "";
  const sorted = [...entries].sort(
    (a, b) =>
      a.category.localeCompare(b.category) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id)
  );
  const entryNameById = new Map(entries.map((e) => [e.id, e.name]));
  const blocks = sorted.map((entry) => {
    const meta: string[] = [];
    if (entry.role.trim()) meta.push(`Role: ${entry.role.trim()}`);
    if (entry.aliases && entry.aliases.length > 0) {
      meta.push(`Aliases: ${entry.aliases.join(", ")}`);
    }
    meta.push(`AI: ${entry.visibleToAI ? "on" : "off"}`);
    const lines = [`- [${entry.category}] ${entry.name} (${meta.join(" | ")})`];
    if (entry.summary.trim()) lines.push(`  Summary: ${entry.summary.trim()}`);
    if (entry.description.trim()) lines.push(`  Description: ${entry.description.trim()}`);
    if (entry.appearance?.trim()) lines.push(`  Appearance: ${entry.appearance.trim()}`);
    if (entry.privateNotes?.trim()) lines.push(`  PrivateNotes: ${entry.privateNotes.trim()}`);
    if (entry.relations && entry.relations.length > 0) {
      const relText = entry.relations
        .map((r) => `${entryNameById.get(r.targetId) ?? r.targetId} (${r.label})`)
        .join(", ");
      lines.push(`  Relations: ${relText}`);
    }
    if (entry.progressions && entry.progressions.length > 0) {
      const progText = entry.progressions
        .map((p) => p.note.trim())
        .filter(Boolean)
        .join("; ");
      if (progText) lines.push(`  Progressions: ${progText}`);
    }
    return lines.join("\n");
  });
  return `[CodexEntries]\n${blocks.join("\n")}`;
}

function formatPlotMatrixForDiff(state: NovelcrafterStoryState): string {
  const cells = state.plotMatrix?.cells ?? {};
  const keys = Object.keys(cells).sort();
  if (keys.length === 0) return "";

  const chapterLabelById = new Map<string, string>();
  state.chapters.forEach((ch, idx) => {
    chapterLabelById.set(ch.id, ch.title.trim() || `Chapter ${idx + 1}`);
  });

  const entityLabelById = new Map<string, string>();
  for (const entry of state.storyBible.codexEntries ?? []) {
    entityLabelById.set(entry.id, entry.name);
  }
  for (const card of state.storyBible.characterCards) {
    if (!entityLabelById.has(card.id)) entityLabelById.set(card.id, card.name);
  }
  for (const el of state.storyBible.worldElements) {
    if (!entityLabelById.has(el.id)) entityLabelById.set(el.id, el.name);
  }

  const lines: string[] = [];
  for (const key of keys) {
    const cell = cells[key];
    if (!cell || (!cell.tagged && !cell.note?.trim())) continue;
    const sepIdx = key.indexOf("::");
    const chapterId = sepIdx >= 0 ? key.slice(0, sepIdx) : key;
    const entityId = sepIdx >= 0 ? key.slice(sepIdx + 2) : "";
    const chLabel = chapterLabelById.get(chapterId) ?? chapterId;
    const entityLabel = entityId ? (entityLabelById.get(entityId) ?? entityId) : "";
    const pairLabel = entityLabel ? `${chLabel} × ${entityLabel}` : chLabel;
    const tagPart = cell.tagged ? "[Tagged]" : "";
    const notePart = cell.note?.trim() ?? "";
    const detail = [tagPart, notePart].filter(Boolean).join(" ");
    lines.push(`- ${pairLabel}: ${detail}`);
  }
  return lines.length > 0 ? `[PlotMatrix]\n${lines.join("\n")}` : "";
}

function formatBibleForDiff(state: NovelcrafterStoryState): string {
  const b = state.storyBible;
  const parts: string[] = [];
  if (b.braindump.trim()) parts.push(`[Braindump]\n${b.braindump.trim()}`);
  if (b.genre.trim()) parts.push(`[Genre]\n${b.genre.trim()}`);
  if (b.style.trim()) parts.push(`[Style]\n${b.style.trim()}`);
  if (b.synopsis.trim()) parts.push(`[Synopsis]\n${b.synopsis.trim()}`);
  if (b.characters.trim()) parts.push(`[Characters]\n${b.characters.trim()}`);
  if (b.worldbuilding.trim()) parts.push(`[World]\n${b.worldbuilding.trim()}`);
  if (b.outline.trim()) parts.push(`[Outline]\n${b.outline.trim()}`);
  const characterCardsText = formatCharacterCardsForDiff(state);
  if (characterCardsText) parts.push(characterCardsText);
  const worldElementsText = formatWorldElementsForDiff(state);
  if (worldElementsText) parts.push(worldElementsText);
  const outlineItemsText = formatOutlineItemsForDiff(state);
  if (outlineItemsText) parts.push(outlineItemsText);
  const codexText = formatCodexEntriesForDiff(state);
  if (codexText) parts.push(codexText);
  const plotMatrixText = formatPlotMatrixForDiff(state);
  if (plotMatrixText) parts.push(plotMatrixText);
  return parts.join("\n\n");
}

export function buildChapterConflictSummary(
  localChapter: NovelcrafterChapter,
  serverChapter: NovelcrafterChapter
): ConflictDiffItem[] {
  const localText = formatChapterForDiff(localChapter);
  const serverText = formatChapterForDiff(serverChapter);
  if (localText === serverText) return [];
  return [
    buildDiffItem(
      `chapter-${localChapter.id}`,
      "chapter",
      localChapter.title || serverChapter.title,
      localText,
      serverText,
      localChapter.id
    ),
  ];
}

export function buildStoryConflictSummary(
  localState: NovelcrafterStoryState,
  serverState: NovelcrafterStoryState
): ConflictDiffItem[] {
  const items: ConflictDiffItem[] = [];

  const localBibleText = formatBibleForDiff(localState);
  const serverBibleText = formatBibleForDiff(serverState);
  if (localBibleText !== serverBibleText) {
    items.push(
      buildDiffItem("story-bible", "story_bible", "Story Bible", localBibleText, serverBibleText)
    );
  }

  const serverById = new Map(serverState.chapters.map((c) => [c.id, c]));
  const localById = new Map(localState.chapters.map((c) => [c.id, c]));

  for (const localCh of localState.chapters) {
    const serverCh = serverById.get(localCh.id);
    const localText = formatChapterForDiff(localCh);
    const serverText = serverCh ? formatChapterForDiff(serverCh) : "";
    if (localText !== serverText) {
      items.push(
        buildDiffItem(
          `chapter-${localCh.id}`,
          "chapter",
          localCh.title || serverCh?.title || localCh.id,
          localText,
          serverText,
          localCh.id
        )
      );
    }
  }

  for (const serverCh of serverState.chapters) {
    if (!localById.has(serverCh.id)) {
      const serverText = formatChapterForDiff(serverCh);
      items.push(
        buildDiffItem(
          `chapter-${serverCh.id}`,
          "chapter",
          serverCh.title,
          "",
          serverText,
          serverCh.id
        )
      );
    }
  }

  return items;
}

export function resolveChapterConflictKeepLocal(
  localChapter: NovelcrafterChapter,
  serverChapter: NovelcrafterChapter
): NovelcrafterChapter {
  const nextSnapshots = localChapter.snapshots ?? serverChapter.snapshots;
  return {
    ...localChapter,
    version: serverChapter.version ?? 1,
    ...(nextSnapshots && nextSnapshots.length > 0 ? { snapshots: nextSnapshots } : {}),
    updatedAt: Math.max(localChapter.updatedAt, serverChapter.updatedAt + 1, Date.now()),
  };
}

export function resolveChapterConflictSnapshotThenLoadServer(
  localChapter: NovelcrafterChapter,
  serverChapter: NovelcrafterChapter,
  snapshotLabel: string,
  nowMs = Date.now()
): NovelcrafterChapter {
  const hasProseDiff = localChapter.content !== serverChapter.content;
  const snapshots = hasProseDiff
    ? createChapterSnapshot(
        { content: localChapter.content, snapshots: serverChapter.snapshots },
        snapshotLabel,
        nowMs
      )
    : serverChapter.snapshots;

  return {
    ...serverChapter,
    ...(snapshots && snapshots.length > 0 ? { snapshots } : {}),
    updatedAt: Math.max(serverChapter.updatedAt + 1, nowMs),
  };
}

export function resolveConflictKeepLocal(
  localState: NovelcrafterStoryState,
  serverState: NovelcrafterStoryState
): NovelcrafterStoryState {
  const serverChById = new Map(serverState.chapters.map((c) => [c.id, c]));
  return {
    ...localState,
    version: serverState.version,
    chapters: localState.chapters.map((ch) => {
      const serverCh = serverChById.get(ch.id);
      return serverCh ? { ...ch, version: serverCh.version ?? 1 } : ch;
    }),
    updatedAt: Math.max(localState.updatedAt, serverState.updatedAt + 1, Date.now()),
  };
}

export function resolveConflictSnapshotLocalThenLoadServer(
  localState: NovelcrafterStoryState,
  serverState: NovelcrafterStoryState,
  snapshotLabel: string,
  nowMs = Date.now()
): NovelcrafterStoryState {
  const localById = new Map(localState.chapters.map((c) => [c.id, c]));

  const nextChapters = serverState.chapters.map((serverCh) => {
    const localCh = localById.get(serverCh.id);
    if (!localCh || localCh.content === serverCh.content) return serverCh;
    const nextSnaps = createChapterSnapshot(
      { content: localCh.content, snapshots: serverCh.snapshots },
      snapshotLabel,
      nowMs
    );
    return { ...serverCh, snapshots: nextSnaps };
  });

  const backupCard = buildConflictBackupCard(localState, serverState, nowMs);
  let nextHistory = serverState.historyCards;
  if (backupCard) {
    const existingBackups: NovelcrafterHistoryCard[] = [];
    const others: NovelcrafterHistoryCard[] = [];
    for (const card of serverState.historyCards) {
      const isBackup =
        card.actionLabel === CONFLICT_BACKUP_ACTION_LABEL ||
        card.subLabel === CONFLICT_BACKUP_ACTION_LABEL;
      if (isBackup) {
        if (existingBackups.length < MAX_CONFLICT_BACKUP_CARDS - 1) existingBackups.push(card);
      } else {
        others.push(card);
      }
    }
    nextHistory = [backupCard, ...existingBackups, ...others].slice(0, MAX_HISTORY_CARDS);
  }

  return {
    ...serverState,
    chapters: nextChapters,
    historyCards: nextHistory,
    updatedAt: Math.max(serverState.updatedAt + 1, nowMs),
  };
}
