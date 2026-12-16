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
  if (b.characterCards.length > 0) {
    parts.push(`[CharacterCards] ${JSON.stringify(b.characterCards)}`);
  }
  if (b.worldElements.length > 0) parts.push(`[WorldElements] ${JSON.stringify(b.worldElements)}`);
  if (b.outlineItems.length > 0) parts.push(`[OutlineItems] ${JSON.stringify(b.outlineItems)}`);
  if ((b.codexEntries?.length ?? 0) > 0) {
    parts.push(`[CodexEntries] ${JSON.stringify(b.codexEntries)}`);
  }
  if (Object.keys(state.plotMatrix?.cells ?? {}).length > 0) {
    parts.push(`[PlotMatrix] ${JSON.stringify(state.plotMatrix?.cells)}`);
  }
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
