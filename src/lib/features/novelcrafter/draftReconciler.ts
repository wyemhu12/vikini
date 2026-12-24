// /lib/features/novelcrafter/draftReconciler.ts
// Pure draft snapshot, reconciliation, conflict backup card, word count, and load-lock helpers.

import { MODEL_IDS } from "@/lib/utils/constants";
import type { NovelcrafterSyncCoordinator } from "./storySyncCoordinator";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";
import {
  MAX_CHAPTER_SNAPSHOTS,
  MAX_HISTORY_CARDS,
  MAX_SNAPSHOT_LABEL_CHARS,
  type NovelcrafterChapter,
  type NovelcrafterChapterSnapshot,
  type NovelcrafterHistoryCard,
  type NovelcrafterStoryState,
  type StoryBible,
} from "./types";

export const CONFLICT_BACKUP_ACTION_LABEL = "Local Draft Backup" as const;
export const MAX_CONFLICT_BACKUP_CARD_CHARS = 16_000 as const;
export const MAX_CONFLICT_BACKUP_CARDS = 3 as const;

export interface NovelcrafterLocalDraftEnvelope {
  baseVersion: number;
  dirty: boolean;
  savedAt: number;
  state: NovelcrafterStoryState;
}

const STORY_BIBLE_TEXT_FIELDS: ReadonlyArray<
  keyof Pick<
    StoryBible,
    "braindump" | "genre" | "style" | "synopsis" | "characters" | "worldbuilding" | "outline"
  >
> = ["braindump", "genre", "style", "synopsis", "characters", "worldbuilding", "outline"];

function createSnapshotId(nowMs: number): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `snap-${nowMs}-${Math.random().toString(36).slice(2, 8)}`;
}

export function countChapterWords(text: string): number {
  const trimmed = stripInlineBeatBlocks(text).trim();
  return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
}

export function createChapterSnapshot(
  chapter: Pick<NovelcrafterChapter, "content" | "snapshots">,
  label?: string,
  nowMs: number = Date.now()
): NovelcrafterChapterSnapshot[] {
  const existing = chapter.snapshots ?? [];
  const trimmedLabel = label?.trim().slice(0, MAX_SNAPSHOT_LABEL_CHARS);
  if (existing.length > 0 && existing[0].content === chapter.content) {
    const updatedTop: NovelcrafterChapterSnapshot = {
      ...existing[0],
      ...(trimmedLabel ? { label: trimmedLabel } : {}),
      createdAt: nowMs,
    };
    return [updatedTop, ...existing.slice(1)].slice(0, MAX_CHAPTER_SNAPSHOTS);
  }
  const nextSnapshot: NovelcrafterChapterSnapshot = {
    id: createSnapshotId(nowMs),
    ...(trimmedLabel ? { label: trimmedLabel } : {}),
    content: chapter.content,
    wordCount: countChapterWords(chapter.content),
    createdAt: nowMs,
  };
  return [nextSnapshot, ...existing].slice(0, MAX_CHAPTER_SNAPSHOTS);
}

export function hasUnsavedDraftContent(state: NovelcrafterStoryState): boolean {
  for (const field of STORY_BIBLE_TEXT_FIELDS) {
    if (state.storyBible[field].trim().length > 0) return true;
  }
  if (
    (state.storyBible.codexEntries?.length ?? 0) > 0 ||
    (state.storyBible.characterCards?.length ?? 0) > 0 ||
    (state.storyBible.worldElements?.length ?? 0) > 0 ||
    (state.storyBible.outlineItems?.length ?? 0) > 0 ||
    (state.workshopMessages?.length ?? 0) > 0 ||
    Object.keys(state.plotMatrix?.cells ?? {}).length > 0
  ) {
    return true;
  }
  return state.chapters.some(
    (ch) =>
      ch.content.trim().length > 0 ||
      ch.scenes.trim().length > 0 ||
      (ch.extraInstructions ?? "").trim().length > 0 ||
      (ch.summary ?? "").trim().length > 0
  );
}

export function buildConflictBackupCard(
  localState: NovelcrafterStoryState,
  remoteState: NovelcrafterStoryState,
  nowMs = Date.now()
): NovelcrafterHistoryCard | null {
  const diffSections: string[] = [];
  for (const field of STORY_BIBLE_TEXT_FIELDS) {
    const localVal = localState.storyBible[field].trim();
    const remoteVal = remoteState.storyBible[field].trim();
    if (localVal && localVal !== remoteVal) {
      diffSections.push(`[Story Bible - ${field}]\n${localVal}`);
    }
  }
  const localCharCards = localState.storyBible.characterCards ?? [];
  const remoteCharCards = remoteState.storyBible.characterCards ?? [];
  if (
    localCharCards.length > 0 &&
    JSON.stringify(localCharCards) !== JSON.stringify(remoteCharCards)
  ) {
    diffSections.push(`[Story Bible - characterCards]\n${JSON.stringify(localCharCards)}`);
  }
  const localWorld = localState.storyBible.worldElements ?? [];
  const remoteWorld = remoteState.storyBible.worldElements ?? [];
  if (localWorld.length > 0 && JSON.stringify(localWorld) !== JSON.stringify(remoteWorld)) {
    diffSections.push(`[Story Bible - worldElements]\n${JSON.stringify(localWorld)}`);
  }
  const localOutline = localState.storyBible.outlineItems ?? [];
  const remoteOutline = remoteState.storyBible.outlineItems ?? [];
  if (localOutline.length > 0 && JSON.stringify(localOutline) !== JSON.stringify(remoteOutline)) {
    diffSections.push(`[Story Bible - outlineItems]\n${JSON.stringify(localOutline)}`);
  }
  const localCodex = localState.storyBible.codexEntries ?? [];
  const remoteCodex = remoteState.storyBible.codexEntries ?? [];
  if (localCodex.length > 0 && JSON.stringify(localCodex) !== JSON.stringify(remoteCodex)) {
    diffSections.push(`[Story Bible - codexEntries]\n${JSON.stringify(localCodex)}`);
  }
  const localMatrix = localState.plotMatrix?.cells ?? {};
  const remoteMatrix = remoteState.plotMatrix?.cells ?? {};
  if (
    Object.keys(localMatrix).length > 0 &&
    JSON.stringify(localMatrix) !== JSON.stringify(remoteMatrix)
  ) {
    diffSections.push(`[Story - plotMatrix]\n${JSON.stringify(localMatrix)}`);
  }
  const remoteChapterMap = new Map(remoteState.chapters.map((c) => [c.id, c]));
  for (const localCh of localState.chapters) {
    const remoteCh = remoteChapterMap.get(localCh.id);
    const localScenes = localCh.scenes.trim();
    const localContent = localCh.content.trim();
    const localExtra = (localCh.extraInstructions ?? "").trim();
    const localSummary = (localCh.summary ?? "").trim();
    if (localScenes && localScenes !== (remoteCh?.scenes.trim() ?? "")) {
      diffSections.push(`[${localCh.title} - Scenes]\n${localScenes}`);
    }
    if (localContent && localContent !== (remoteCh?.content.trim() ?? "")) {
      diffSections.push(`[${localCh.title} - Prose]\n${localContent}`);
    }
    if (localExtra && localExtra !== (remoteCh?.extraInstructions ?? "").trim()) {
      diffSections.push(`[${localCh.title} - Extra Instructions]\n${localExtra}`);
    }
    if (localSummary && localSummary !== (remoteCh?.summary ?? "").trim()) {
      diffSections.push(`[${localCh.title} - Summary]\n${localSummary}`);
    }
  }
  if (diffSections.length === 0) return null;
  return {
    id: `conflict-backup-${nowMs}`,
    feature: "write",
    actionLabel: CONFLICT_BACKUP_ACTION_LABEL,
    subLabel: CONFLICT_BACKUP_ACTION_LABEL,
    content: diffSections.join("\n\n---\n\n").slice(0, MAX_CONFLICT_BACKUP_CARD_CHARS),
    model: localState.selectedModel,
    createdAt: nowMs,
  };
}

export function reconcileStoryStateWithDraft(
  remoteState: NovelcrafterStoryState,
  localEnvelope: NovelcrafterLocalDraftEnvelope | null,
  nowMs = Date.now()
): {
  state: NovelcrafterStoryState;
  shouldSyncDraftToServer: boolean;
  conflictDetected: boolean;
} {
  if (!localEnvelope || !localEnvelope.dirty) {
    return { state: remoteState, shouldSyncDraftToServer: false, conflictDetected: false };
  }

  // NC-01 Guard: Never let an empty local draft overwrite a non-empty remote story
  if (!hasUnsavedDraftContent(localEnvelope.state) && hasUnsavedDraftContent(remoteState)) {
    return { state: remoteState, shouldSyncDraftToServer: false, conflictDetected: false };
  }

  if (localEnvelope.baseVersion >= remoteState.version) {
    return {
      state: {
        ...localEnvelope.state,
        version: remoteState.version,
        updatedAt: Math.max(localEnvelope.state.updatedAt, remoteState.updatedAt + 1),
      },
      shouldSyncDraftToServer: true,
      conflictDetected: false,
    };
  }

  // Multi-device / multi-tab conflict: baseVersion < remoteState.version
  const backupCard = buildConflictBackupCard(localEnvelope.state, remoteState, nowMs);
  if (!backupCard) {
    return { state: remoteState, shouldSyncDraftToServer: false, conflictDetected: false };
  }

  // Also preserve full local prose per differing chapter as a snapshot so prose > 16 KB is never truncated.
  const localChaptersById = new Map(localEnvelope.state.chapters.map((ch) => [ch.id, ch]));
  const nextChapters: NovelcrafterChapter[] = remoteState.chapters.map((remoteCh) => {
    const localCh = localChaptersById.get(remoteCh.id);
    if (!localCh || !localCh.content.trim() || localCh.content === remoteCh.content) {
      return remoteCh;
    }
    const existingSnaps = remoteCh.snapshots ?? [];
    const backupSnap: NovelcrafterChapterSnapshot = {
      id: `snap-conflict-${nowMs}-${remoteCh.id.slice(0, 12)}`,
      label: `${CONFLICT_BACKUP_ACTION_LABEL} (${localCh.title.slice(0, 48)})`.slice(
        0,
        MAX_SNAPSHOT_LABEL_CHARS
      ),
      content: localCh.content,
      wordCount: countChapterWords(localCh.content),
      createdAt: nowMs,
    };
    return {
      ...remoteCh,
      snapshots: [backupSnap, ...existingSnaps].slice(0, MAX_CHAPTER_SNAPSHOTS),
    };
  });

  const existingBackups: NovelcrafterHistoryCard[] = [];
  const otherCards: NovelcrafterHistoryCard[] = [];
  for (const card of remoteState.historyCards) {
    const isBackup =
      card.actionLabel === CONFLICT_BACKUP_ACTION_LABEL ||
      card.subLabel === CONFLICT_BACKUP_ACTION_LABEL;
    if (isBackup) {
      if (existingBackups.length < MAX_CONFLICT_BACKUP_CARDS - 1) existingBackups.push(card);
    } else {
      otherCards.push(card);
    }
  }

  return {
    state: {
      ...remoteState,
      chapters: nextChapters,
      historyCards: [backupCard, ...existingBackups, ...otherCards].slice(0, MAX_HISTORY_CARDS),
      updatedAt: Math.max(remoteState.updatedAt + 1, nowMs),
    },
    shouldSyncDraftToServer: true,
    conflictDetected: true,
  };
}

export function resolveValidNovelcrafterStoryId(
  selectedConversationId: string | null | undefined,
  stories: ReadonlyArray<{ id: string; model?: string }>,
  coordinator?: NovelcrafterSyncCoordinator
): string | null {
  const trimmed = typeof selectedConversationId === "string" ? selectedConversationId.trim() : "";
  if (!trimmed) return null;
  if (
    stories.some((s) => s.id === trimmed && (!s.model || s.model === MODEL_IDS.NOVELCRAFTER)) ||
    coordinator?.isCandidateNewStoryId(trimmed)
  ) {
    return trimmed;
  }
  return null;
}

export function shouldBlockAutosaveForStory(
  storyId: string | null,
  loadErrorStoryId: string | null
): boolean {
  return Boolean(storyId && loadErrorStoryId && storyId === loadErrorStoryId);
}

export function resolveLoadLockRecoveryAction(
  errorCode?: string | null
): "overwrite_prompt" | "keep_locked" {
  return errorCode === "STORY_STATE_CORRUPTED" ? "overwrite_prompt" : "keep_locked";
}

export function shouldApplyLoadLockRetryResult(params: {
  targetStoryId: string | null;
  currentOwnerStoryId: string | null;
}): boolean {
  return Boolean(
    params.targetStoryId &&
    params.currentOwnerStoryId &&
    params.targetStoryId === params.currentOwnerStoryId
  );
}
