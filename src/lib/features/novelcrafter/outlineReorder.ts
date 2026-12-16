// /lib/features/novelcrafter/outlineReorder.ts
// Pure immutable reorder helpers for Outline Acts, Chapters, and Scene Beats (Phase 4 Wave 6).

import { groupChaptersByAct, parseSceneBeats, serializeSceneBeats } from "./chapterOutline";
import type { NovelcrafterChapter } from "./types";

export const DND_ACT_PREFIX = "act::" as const;
export const DND_CHAPTER_PREFIX = "ch::" as const;
export const DND_BEAT_PREFIX = "beat::" as const;

export function moveArrayItem<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function reorderChapters(
  chapters: readonly NovelcrafterChapter[],
  activeChapterId: string,
  overChapterId: string,
  targetActTitle?: string | null
): NovelcrafterChapter[] {
  const fromIndex = chapters.findIndex((ch) => ch.id === activeChapterId);
  if (fromIndex < 0) return [...chapters];

  const normalizeActPatch = (ch: NovelcrafterChapter): NovelcrafterChapter => {
    if (targetActTitle === undefined) return ch;
    const trimmed = targetActTitle?.trim() || undefined;
    if ((ch.actTitle?.trim() || undefined) === trimmed) return ch;
    return { ...ch, actTitle: trimmed, updatedAt: Date.now() };
  };

  if (activeChapterId === overChapterId) {
    return chapters.map((ch, i) => (i === fromIndex ? normalizeActPatch(ch) : ch));
  }

  const toIndex = chapters.findIndex((ch) => ch.id === overChapterId);
  if (toIndex < 0) {
    return chapters.map((ch, i) => (i === fromIndex ? normalizeActPatch(ch) : ch));
  }

  const moved = moveArrayItem(chapters, fromIndex, toIndex);
  return moved.map((ch) => (ch.id === activeChapterId ? normalizeActPatch(ch) : ch));
}

export function reorderActs(
  chapters: readonly NovelcrafterChapter[],
  activeActKey: string,
  overActKey: string
): NovelcrafterChapter[] {
  if (!activeActKey || !overActKey || activeActKey === overActKey) {
    return [...chapters];
  }
  const groups = groupChaptersByAct(chapters);
  const findGroupIdx = (key: string) =>
    groups.findIndex((g) => g.key === key || (g.actTitle ?? "unassigned") === key);

  const fromIndex = findGroupIdx(activeActKey);
  const toIndex = findGroupIdx(overActKey);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) {
    return [...chapters];
  }

  const reorderedGroups = moveArrayItem(groups, fromIndex, toIndex);
  return reorderedGroups.flatMap((group) => group.chapters.map((entry) => entry.chapter));
}

export function reorderSceneBeats(scenes: string, oldIndex: number, newIndex: number): string {
  const beats = parseSceneBeats(scenes);
  if (
    oldIndex < 0 ||
    newIndex < 0 ||
    oldIndex >= beats.length ||
    newIndex >= beats.length ||
    oldIndex === newIndex
  ) {
    return scenes;
  }
  return serializeSceneBeats(moveArrayItem(beats, oldIndex, newIndex));
}
