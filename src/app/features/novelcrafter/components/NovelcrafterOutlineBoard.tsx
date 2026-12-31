// /app/features/novelcrafter/components/NovelcrafterOutlineBoard.tsx
"use client";

import React from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ArrowDown, ArrowUp, GripVertical, Plus } from "lucide-react";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import { cn } from "@/lib/utils/cn";
import type { TranslationKey } from "@/lib/utils/translations";
import type { NovelcrafterChapter } from "@/lib/features/novelcrafter/types";
import { DND_ACT_PREFIX, DND_CHAPTER_PREFIX } from "@/lib/features/novelcrafter/outlineReorder";
import {
  type ChapterOutlineStatus,
  countStoryActs,
  groupChaptersByAct,
  summarizeChapterForOutline,
  summarizeStoryOutline,
} from "@/lib/features/novelcrafter/chapterOutline";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { buildDndAccessibility } from "./dndAccessibility";
import SortableDndItem from "./SortableDndItem";

const STATUS_KEY: Record<ChapterOutlineStatus, TranslationKey> = {
  idea: "novelcrafterOutlineStatusIdea",
  planned: "novelcrafterOutlineStatusPlanned",
  draft: "novelcrafterOutlineStatusDraft",
};

const STATUS_CLASS: Record<ChapterOutlineStatus, string> = {
  idea: "border border-(--line) text-(--faint)",
  planned: "bg-(--raised) text-(--muted)",
  draft: "bg-(--soft) text-(--accent)",
};

interface NovelcrafterOutlineBoardProps {
  chapters: readonly NovelcrafterChapter[];
  activeChapterId: string;
  selectedChapterId?: string;
  onSelectChapter?: (chapterId: string) => void;
  onOpenChapter: (chapterId: string) => void;
  onAddChapter: () => void;
  onReorderChapters?: (activeId: string, overId: string, targetActTitle?: string | null) => void;
  onReorderActs?: (activeActKey: string, overActKey: string) => void;
}

/** Outline view: chapter cards grouped by act (when defined) with drag-and-drop & progress. */
export default function NovelcrafterOutlineBoard({
  chapters,
  activeChapterId,
  selectedChapterId,
  onSelectChapter,
  onOpenChapter,
  onAddChapter,
  onReorderChapters,
  onReorderActs,
}: NovelcrafterOutlineBoardProps) {
  const { t, language } = useLanguage();
  const locale = language === "vi" ? "vi-VN" : "en-US";
  const totals = summarizeStoryOutline(chapters);
  const actCount = countStoryActs(chapters);
  const currentId = selectedChapterId ?? activeChapterId;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const statsLabel =
    actCount > 0
      ? t("novelcrafterOutlineStatsWithActs")
          .replace("{acts}", actCount.toLocaleString(locale))
          .replace("{chapters}", totals.chapterCount.toLocaleString(locale))
          .replace("{words}", totals.wordCount.toLocaleString(locale))
      : t("novelcrafterOutlineStats")
          .replace("{chapters}", totals.chapterCount.toLocaleString(locale))
          .replace("{words}", totals.wordCount.toLocaleString(locale));

  const actGroups = actCount > 0 ? groupChaptersByAct(chapters) : null;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeRaw = String(active.id);
    const overRaw = String(over.id);

    if (activeRaw.startsWith(DND_ACT_PREFIX) && overRaw.startsWith(DND_ACT_PREFIX)) {
      onReorderActs?.(activeRaw.slice(DND_ACT_PREFIX.length), overRaw.slice(DND_ACT_PREFIX.length));
      return;
    }

    if (activeRaw.startsWith(DND_CHAPTER_PREFIX) && overRaw.startsWith(DND_CHAPTER_PREFIX)) {
      const activeCh = activeRaw.slice(DND_CHAPTER_PREFIX.length);
      const overCh = overRaw.slice(DND_CHAPTER_PREFIX.length);
      const targetChapter = chapters.find((ch) => ch.id === overCh);
      onReorderChapters?.(
        activeCh,
        overCh,
        actGroups ? (targetChapter?.actTitle ?? null) : undefined
      );
      return;
    }

    if (
      activeRaw.startsWith(DND_CHAPTER_PREFIX) &&
      overRaw.startsWith(DND_ACT_PREFIX) &&
      actGroups
    ) {
      const activeCh = activeRaw.slice(DND_CHAPTER_PREFIX.length);
      const overActKey = overRaw.slice(DND_ACT_PREFIX.length);
      const targetGroup = actGroups.find((g) => g.key === overActKey);
      const targetLastCh = targetGroup?.chapters[targetGroup.chapters.length - 1]?.chapter;
      if (targetGroup && targetLastCh) {
        onReorderChapters?.(activeCh, targetLastCh.id, targetGroup.actTitle ?? null);
      }
    }
  };

  const renderCard = (chapter: NovelcrafterChapter, index: number) => {
    const info = summarizeChapterForOutline(chapter);
    const active = chapter.id === currentId;
    const summary = chapter.summary?.trim();

    return (
      <SortableDndItem
        key={chapter.id}
        id={`${DND_CHAPTER_PREFIX}${chapter.id}`}
        disabled={!onReorderChapters || chapters.length <= 1}
      >
        {({ setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging }) => (
          <li
            ref={setNodeRef}
            className={cn("nc-dnd-item flex items-stretch gap-1", isDragging && "opacity-60")}
          >
            {onReorderChapters && chapters.length > 1 && (
              <div className="flex flex-col justify-center gap-0.5 shrink-0">
                <NovelcrafterActionTooltip content={t("ncTipOutlineDragChapter")} side="left">
                  <button
                    type="button"
                    ref={setActivatorNodeRef}
                    {...attributes}
                    {...listeners}
                    aria-label={t("novelcrafterDndChapterHandle")}
                    className="h-6 w-6 inline-flex items-center justify-center rounded-lg border border-transparent text-(--faint) hover:text-(--text) hover:bg-(--raised) cursor-grab active:cursor-grabbing shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </button>
                </NovelcrafterActionTooltip>
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => {
                    const prev = chapters[index - 1];
                    if (prev) {
                      onReorderChapters(
                        chapter.id,
                        prev.id,
                        actGroups ? (prev.actTitle ?? null) : undefined
                      );
                    }
                  }}
                  aria-label={t("ncMoveChapterUpAria").replace("{number}", String(index + 1))}
                  className="h-6 w-6 inline-flex items-center justify-center rounded-lg text-(--faint) hover:text-(--text) hover:bg-(--raised) disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  <ArrowUp aria-hidden="true" className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={index === chapters.length - 1}
                  onClick={() => {
                    const next = chapters[index + 1];
                    if (next) {
                      onReorderChapters(
                        chapter.id,
                        next.id,
                        actGroups ? (next.actTitle ?? null) : undefined
                      );
                    }
                  }}
                  aria-label={t("ncMoveChapterDownAria").replace("{number}", String(index + 1))}
                  className="h-6 w-6 inline-flex items-center justify-center rounded-lg text-(--faint) hover:text-(--text) hover:bg-(--raised) disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  <ArrowDown aria-hidden="true" className="w-3 h-3" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() =>
                onSelectChapter ? onSelectChapter(chapter.id) : onOpenChapter(chapter.id)
              }
              onDoubleClick={() => onOpenChapter(chapter.id)}
              aria-current={active ? "true" : undefined}
              className={cn(
                "flex flex-1 min-w-0 flex-col gap-2 rounded-xl border bg-(--surface) p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                active ? "border-(--accent)" : "border-(--line) hover:border-(--accent)"
              )}
            >
              <span className="flex w-full items-center gap-2">
                <span className="font-mono text-xs text-(--faint)">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold text-(--text)">
                  {chapter.title}
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs",
                    STATUS_CLASS[info.status]
                  )}
                >
                  {t(STATUS_KEY[info.status])}
                </span>
              </span>
              <span className="line-clamp-3 text-sm leading-relaxed text-(--muted)">
                {summary || t("novelcrafterOutlineNoSummary")}
              </span>
              <span className="mt-auto text-xs text-(--faint)">
                {t("novelcrafterOutlineChapterMeta")
                  .replace("{scenes}", info.sceneCount.toLocaleString(locale))
                  .replace("{words}", info.wordCount.toLocaleString(locale))}
              </span>
            </button>
          </li>
        )}
      </SortableDndItem>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <p className="text-sm text-(--faint)">{statsLabel}</p>
          <NovelcrafterHelpButton topicId="outline_board" side="bottom" align="start" />
        </div>
        <NovelcrafterActionTooltip content={t("ncTipOutlineAddChapter")} side="bottom">
          <button
            type="button"
            onClick={onAddChapter}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-(--line) px-3 text-sm font-medium text-(--text) transition-colors hover:bg-(--raised) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t("novelcrafterAddChapter")}
          </button>
        </NovelcrafterActionTooltip>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
        accessibility={buildDndAccessibility(t, (id) => {
          const raw = String(id);
          if (raw.startsWith(DND_ACT_PREFIX) && actGroups) {
            const key = raw.slice(DND_ACT_PREFIX.length);
            const grp = actGroups.find((g) => g.key === key);
            return grp?.actTitle || t("novelcrafterOutlineUnassignedAct");
          }
          const chId = raw.replace(DND_CHAPTER_PREFIX, "");
          const ch = chapters.find((c) => c.id === chId);
          return ch?.title || chId;
        })}
      >
        {actGroups ? (
          <SortableContext
            items={actGroups.map((g) => `${DND_ACT_PREFIX}${g.key}`)}
            strategy={rectSortingStrategy}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
              {actGroups.map((group, actIndex) => {
                const groupLabel = group.actTitle || t("novelcrafterOutlineUnassignedAct");
                const groupStats = t("novelcrafterOutlineStats")
                  .replace("{chapters}", group.chapterCount.toLocaleString(locale))
                  .replace("{words}", group.wordCount.toLocaleString(locale));
                return (
                  <SortableDndItem
                    key={group.key}
                    id={`${DND_ACT_PREFIX}${group.key}`}
                    disabled={!onReorderActs || actGroups.length <= 1}
                  >
                    {({ setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging }) => (
                      <section
                        ref={setNodeRef}
                        aria-label={groupLabel}
                        className={cn(
                          "nc-dnd-item flex flex-col gap-2.5 min-w-0",
                          isDragging && "opacity-60"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 px-1">
                          <div className="flex items-center gap-1 min-w-0">
                            {onReorderActs && actGroups.length > 1 && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <NovelcrafterActionTooltip
                                  content={t("ncTipOutlineDragAct")}
                                  side="left"
                                >
                                  <button
                                    type="button"
                                    ref={setActivatorNodeRef}
                                    {...attributes}
                                    {...listeners}
                                    aria-label={t("novelcrafterDndActHandle")}
                                    className="h-6 w-6 inline-flex items-center justify-center rounded text-(--faint) hover:text-(--text) hover:bg-(--raised) cursor-grab active:cursor-grabbing shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                                  >
                                    <GripVertical className="w-3.5 h-3.5" />
                                  </button>
                                </NovelcrafterActionTooltip>
                                <button
                                  type="button"
                                  disabled={actIndex === 0}
                                  onClick={() => {
                                    const prevGroup = actGroups[actIndex - 1];
                                    if (prevGroup) onReorderActs(group.key, prevGroup.key);
                                  }}
                                  aria-label={t("ncMoveActUpAria").replace(
                                    "{number}",
                                    String(actIndex + 1)
                                  )}
                                  className="h-6 w-6 inline-flex items-center justify-center rounded text-(--faint) hover:text-(--text) hover:bg-(--raised) disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                                >
                                  <ArrowUp aria-hidden="true" className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={actIndex === actGroups.length - 1}
                                  onClick={() => {
                                    const nextGroup = actGroups[actIndex + 1];
                                    if (nextGroup) onReorderActs(group.key, nextGroup.key);
                                  }}
                                  aria-label={t("ncMoveActDownAria").replace(
                                    "{number}",
                                    String(actIndex + 1)
                                  )}
                                  className="h-6 w-6 inline-flex items-center justify-center rounded text-(--faint) hover:text-(--text) hover:bg-(--raised) disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                                >
                                  <ArrowDown aria-hidden="true" className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                            <h2 className="text-sm font-semibold text-(--text) truncate">
                              {groupLabel}
                            </h2>
                          </div>
                          <span className="text-xs text-(--faint) shrink-0">{groupStats}</span>
                        </div>
                        <SortableContext
                          items={group.chapters.map(
                            ({ chapter }) => `${DND_CHAPTER_PREFIX}${chapter.id}`
                          )}
                          strategy={verticalListSortingStrategy}
                        >
                          <ol className="flex flex-col gap-2.5">
                            {group.chapters.map(({ chapter, index }) => renderCard(chapter, index))}
                          </ol>
                        </SortableContext>
                      </section>
                    )}
                  </SortableDndItem>
                );
              })}
            </div>
          </SortableContext>
        ) : (
          <SortableContext
            items={chapters.map((ch) => `${DND_CHAPTER_PREFIX}${ch.id}`)}
            strategy={rectSortingStrategy}
          >
            <ol className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
              {chapters.map((chapter, index) => renderCard(chapter, index))}
            </ol>
          </SortableContext>
        )}
      </DndContext>
    </div>
  );
}
