// /app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx
"use client";

import React, { useState } from "react";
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
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Check,
  Compass,
  Feather,
  FileText,
  Globe,
  GripVertical,
  Lightbulb,
  ListTree,
  Pencil,
  Plus,
  ScrollText,
  Trash2,
  X,
} from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { buildDndAccessibility } from "./dndAccessibility";
import { cn } from "@/lib/utils/cn";
import { parseSceneBeats } from "@/lib/features/novelcrafter/chapterOutline";
import { countChapterWords } from "@/lib/features/novelcrafter/draftStorage";
import { DND_CHAPTER_PREFIX } from "@/lib/features/novelcrafter/outlineReorder";
import type {
  NovelcrafterChapter,
  NovelcrafterStoryFormat,
} from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import SortableDndItem from "./SortableDndItem";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

export type NovelcrafterBibleSectionId =
  | "braindump"
  | "genre"
  | "style"
  | "synopsis"
  | "outline"
  | "codex";

interface NovelcrafterLeftNavigatorProps {
  activeBibleSection?: NovelcrafterBibleSectionId;
  onJumpToBibleSection: (sectionId: NovelcrafterBibleSectionId, entityId?: string) => void;
  chapters: NovelcrafterChapter[];
  activeChapterId: string;
  onSelectChapter: (chapterId: string) => void;
  onAddChapter: () => void;
  onRenameChapter: (chapterId: string, newTitle: string) => void;
  onDeleteChapter: (chapterId: string) => void;
  onReorderChapters?: (activeId: string, overId: string, targetActTitle?: string | null) => void;
  storyFormat?: NovelcrafterStoryFormat;
  targetChapterWords?: number;
  activeChapterWordCount?: number;
  onOpenBeats?: () => void;
  onOpenTrash?: () => void;
  isInSheet?: boolean;
}

const BIBLE_TOC_ITEMS: ReadonlyArray<{
  id: NovelcrafterBibleSectionId;
  labelKey: TranslationKey;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "braindump", labelKey: "novelcrafterBraindumpLabel", Icon: Lightbulb },
  { id: "genre", labelKey: "novelcrafterGenreLabel", Icon: Compass },
  { id: "style", labelKey: "novelcrafterStyleLabel", Icon: Feather },
  { id: "synopsis", labelKey: "novelcrafterSynopsisLabel", Icon: ScrollText },
  { id: "outline", labelKey: "novelcrafterOutlineLabel", Icon: ListTree },
  { id: "codex", labelKey: "novelcrafterCodexTitle", Icon: Globe },
];

export default function NovelcrafterLeftNavigator({
  activeBibleSection,
  onJumpToBibleSection,
  chapters,
  activeChapterId,
  onSelectChapter,
  onAddChapter,
  onRenameChapter,
  onDeleteChapter,
  onReorderChapters,
  storyFormat,
  targetChapterWords = 3500,
  activeChapterWordCount,
  onOpenBeats,
  onOpenTrash,
  isInSheet = false,
}: NovelcrafterLeftNavigatorProps) {
  const { t } = useLanguage();
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    if (!onReorderChapters || !event.over || event.active.id === event.over.id) return;
    const activeId = String(event.active.id).replace(DND_CHAPTER_PREFIX, "");
    const overId = String(event.over.id).replace(DND_CHAPTER_PREFIX, "");
    const overChapter = chapters.find((ch) => ch.id === overId);
    onReorderChapters(activeId, overId, overChapter?.actTitle ?? null);
  };

  const startEdit = (chapter: NovelcrafterChapter) => {
    setEditingChapterId(chapter.id);
    setEditingTitle(chapter.title);
  };

  const commitEdit = (chapterId: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      onRenameChapter(chapterId, trimmed);
    }
    setEditingChapterId(null);
  };

  const isOneShotView = storyFormat === "one_shot" && chapters.length === 1;
  const oneShotChapter = isOneShotView ? chapters[0] : null;
  const oneShotBeats = oneShotChapter ? parseSceneBeats(oneShotChapter.scenes) : [];
  const oneShotWords =
    oneShotChapter !== null
      ? (activeChapterWordCount ?? countChapterWords(oneShotChapter.content))
      : 0;
  const oneShotProgressPct =
    targetChapterWords > 0
      ? Math.min(100, Math.round((oneShotWords / targetChapterWords) * 100))
      : 0;

  return (
    <aside
      aria-label={t(isOneShotView ? "ncOneShotBeatsTocTitle" : "novelcrafterChaptersTab")}
      className={cn(
        "bg-(--surface) flex flex-col min-h-0",
        isInSheet
          ? "w-full flex-1"
          : "w-full md:w-64 lg:w-[252px] shrink-0 border-r border-(--line) h-full"
      )}
    >
      <h2 className="sr-only">
        {t(isOneShotView ? "ncOneShotBeatsTocTitle" : "novelcrafterChaptersTab")}
      </h2>

      <div className={cn("px-3.5 pt-3.5 pb-2 shrink-0 space-y-2", isInSheet && "pr-12")}>
        {isOneShotView ? (
          <>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-xs font-semibold text-(--text) truncate">
                {t("ncOneShotBeatsTocTitle")}
              </span>
              <span className="rounded-full border border-(--accent)/35 bg-(--soft) px-2 py-0.5 text-xs font-semibold text-(--accent) shrink-0">
                {t("ncOneShotBadge")}
              </span>
            </div>
            <button
              type="button"
              onClick={onAddChapter}
              aria-label={t("novelcrafterAddChapter")}
              className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-(--bg) hover:bg-(--raised) border border-(--line) text-xs font-medium text-(--accent) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t("novelcrafterAddChapter")}</span>
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-semibold text-(--muted) truncate">
                {t("novelcrafterChaptersTab")} ({chapters.length})
              </span>
              <NovelcrafterHelpButton topicId="chapter_navigator" side="bottom" align="start" />
            </div>
            <button
              type="button"
              onClick={onAddChapter}
              aria-label={t("novelcrafterAddChapter")}
              className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-(--bg) hover:bg-(--raised) border border-(--line) text-xs font-medium text-(--accent) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t("novelcrafterAddChapter")}</span>
            </button>
          </>
        )}
      </div>

      {isOneShotView && oneShotChapter ? (
        <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-3 custom-scrollbar min-h-0">
          <div className="rounded-xl border border-(--line) bg-(--bg) p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-(--text) tabular-nums">
                {t("ncOneShotProgressLabel")
                  .replace("{words}", oneShotWords.toLocaleString())
                  .replace("{target}", targetChapterWords.toLocaleString())}
              </span>
              <span className="font-mono text-(--muted) tabular-nums">{oneShotProgressPct}%</span>
            </div>
            <progress
              aria-label={t("novelcrafterGoalProgressLabel")}
              max={100}
              value={oneShotProgressPct}
              className="block w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-(--raised) [&::-webkit-progress-value]:bg-(--accent) [&::-moz-progress-bar]:bg-(--accent)"
            />
          </div>

          {oneShotBeats.length > 0 ? (
            <ol className="space-y-1.5">
              {oneShotBeats.map((beat, idx) => (
                <li key={`${idx}-${beat.slice(0, 12)}`}>
                  <button
                    type="button"
                    onClick={() => onOpenBeats?.()}
                    className="w-full text-left rounded-xl border border-(--line) bg-(--bg)/70 hover:bg-(--raised) hover:border-(--accent)/40 px-2.5 py-2 flex items-start gap-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-(--soft) text-xs font-semibold text-(--accent) tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="text-(--text) leading-snug line-clamp-2">{beat}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <div className="rounded-xl border border-dashed border-(--line) bg-(--bg)/40 p-3 text-center space-y-2">
              <p className="text-xs text-(--muted) leading-relaxed">
                {t("ncOneShotBeatsEmptyHint")}
              </p>
              {onOpenBeats && (
                <button
                  type="button"
                  onClick={onOpenBeats}
                  className="inline-flex items-center gap-1 rounded-lg border border-(--accent)/40 bg-(--soft) px-2.5 py-1 text-xs font-semibold text-(--accent) hover:bg-(--accent)/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  {t("ncOneShotOpenBeatsBtn")}
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-1 custom-scrollbar min-h-0">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            accessibility={buildDndAccessibility(t, (id) => {
              const chId = String(id).replace(DND_CHAPTER_PREFIX, "");
              const ch = chapters.find((c) => c.id === chId);
              return ch?.title || chId;
            })}
          >
            <SortableContext
              items={chapters.map((ch) => `${DND_CHAPTER_PREFIX}${ch.id}`)}
              strategy={verticalListSortingStrategy}
            >
              {chapters.map((chapter, index) => {
                const isSelected = chapter.id === activeChapterId;
                const isEditing = editingChapterId === chapter.id;
                const words = countChapterWords(chapter.content);
                const currentAct = chapter.actTitle?.trim() || "";
                const prevAct = index > 0 ? chapters[index - 1].actTitle?.trim() || "" : "";
                const showActHeader = Boolean(currentAct && currentAct !== prevAct);

                return (
                  <React.Fragment key={chapter.id}>
                    {showActHeader && (
                      <div className="px-2 pt-2.5 pb-1 text-xs font-medium text-(--faint) truncate">
                        {currentAct}
                      </div>
                    )}

                    <SortableDndItem
                      id={`${DND_CHAPTER_PREFIX}${chapter.id}`}
                      disabled={!onReorderChapters || chapters.length <= 1 || isEditing}
                    >
                      {({ setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging }) => (
                        <div
                          ref={setNodeRef}
                          className={cn(
                            "group nc-dnd-item rounded-xl border transition-colors p-2",
                            isSelected
                              ? "bg-(--raised) border-(--line)"
                              : "bg-transparent border-transparent hover:bg-(--raised)/60",
                            isDragging && "opacity-60 border-(--accent)"
                          )}
                        >
                          {isEditing ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editingTitle}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                  if (e.key === "Enter") commitEdit(chapter.id);
                                  if (e.key === "Escape") setEditingChapterId(null);
                                }}
                                autoFocus
                                aria-label={t("novelcrafterRenameChapter")}
                                className="flex-1 min-w-0 bg-(--bg) border border-(--line) rounded-lg px-2 py-1 text-xs text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => commitEdit(chapter.id)}
                                aria-label={t("save")}
                                className="p-1.5 rounded-lg bg-(--accent) text-(--on-accent) focus-visible:ring-2 focus-visible:ring-(--ring)"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingChapterId(null)}
                                aria-label={t("cancel")}
                                className="p-1.5 rounded-lg bg-(--bg) text-(--muted) hover:text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring)"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-1.5">
                              {onReorderChapters && chapters.length > 1 && (
                                <button
                                  type="button"
                                  ref={setActivatorNodeRef}
                                  {...attributes}
                                  {...listeners}
                                  aria-label={t("novelcrafterDndChapterHandle")}
                                  className="h-6 w-6 inline-flex items-center justify-center rounded text-(--faint) hover:text-(--text) hover:bg-(--bg) cursor-grab active:cursor-grabbing shrink-0 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onSelectChapter(chapter.id)}
                                aria-pressed={isSelected}
                                className="flex-1 min-w-0 text-left flex items-start gap-2 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none rounded-lg"
                              >
                                <FileText
                                  className={cn(
                                    "w-4 h-4 mt-0.5 shrink-0",
                                    isSelected ? "text-(--accent)" : "text-(--muted)"
                                  )}
                                />
                                <div className="min-w-0 flex-1">
                                  <p
                                    className={cn(
                                      "text-xs font-semibold truncate",
                                      isSelected ? "text-(--text)" : "text-(--muted)"
                                    )}
                                  >
                                    {index + 1}. {chapter.title}
                                  </p>
                                  <p className="font-mono text-xs text-(--muted)">
                                    {words.toLocaleString()} {t("novelcrafterWordsUnit")}
                                  </p>
                                </div>
                              </button>

                              <div className="flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                                {onReorderChapters && chapters.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={index === 0}
                                      onClick={() => {
                                        const prev = chapters[index - 1];
                                        if (prev) {
                                          onReorderChapters(
                                            chapter.id,
                                            prev.id,
                                            prev.actTitle ?? null
                                          );
                                        }
                                      }}
                                      aria-label={t("ncMoveChapterUpAria").replace(
                                        "{number}",
                                        String(index + 1)
                                      )}
                                      className="h-6 w-6 inline-flex items-center justify-center rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--bg) disabled:opacity-35 disabled:pointer-events-none focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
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
                                            next.actTitle ?? null
                                          );
                                        }
                                      }}
                                      aria-label={t("ncMoveChapterDownAria").replace(
                                        "{number}",
                                        String(index + 1)
                                      )}
                                      className="h-6 w-6 inline-flex items-center justify-center rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--bg) disabled:opacity-35 disabled:pointer-events-none focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                                    >
                                      <ArrowDown aria-hidden="true" className="w-3 h-3" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => startEdit(chapter)}
                                  aria-label={t("novelcrafterRenameChapter")}
                                  className="p-1.5 rounded-lg text-(--muted) hover:text-(--text) hover:bg-(--bg) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteChapter(chapter.id)}
                                  aria-label={t("novelcrafterDeleteChapter")}
                                  className="p-1.5 rounded-lg text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </SortableDndItem>
                  </React.Fragment>
                );
              })}
            </SortableContext>
          </DndContext>
        </div>
      )}

      <div className="shrink-0 border-t border-(--line) bg-(--surface) p-3 space-y-2">
        <button
          type="button"
          onClick={() => onJumpToBibleSection("braindump")}
          className="flex items-center gap-2 text-xs font-semibold text-(--text) hover:text-(--accent) transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none rounded-md py-0.5"
        >
          <BookMarked className="w-4 h-4 text-(--accent) shrink-0" />
          <span>{t("novelcrafterStoryBibleTab")}</span>
        </button>

        <nav aria-label={t("novelcrafterStoryBibleTab")} className="grid grid-cols-1 gap-0.5">
          {BIBLE_TOC_ITEMS.map(({ id, labelKey, Icon }) => {
            const isActive = activeBibleSection === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onJumpToBibleSection(id)}
                className={cn(
                  "w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors text-left focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                  isActive
                    ? "bg-(--soft) text-(--accent) font-semibold"
                    : "text-(--muted) hover:text-(--text) hover:bg-(--raised)"
                )}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t(labelKey)}</span>
              </button>
            );
          })}
        </nav>

        {onOpenTrash && (
          <button
            type="button"
            data-testid="nc-left-trash-btn"
            onClick={onOpenTrash}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border-t border-(--line)/60 pt-2.5 mt-1 text-xs font-medium text-(--muted) hover:text-(--text) hover:bg-(--raised) transition-colors text-left focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t("novelcrafterTrashOpenBtn")}</span>
          </button>
        )}
      </div>
    </aside>
  );
}
