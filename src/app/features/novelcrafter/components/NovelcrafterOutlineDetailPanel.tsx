// /app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx
"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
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
import { ArrowDown, ArrowUp, GripVertical, Sparkles, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";
import PromptSourceTooltip from "./PromptSourceTooltip";
import OutlineDetailFooterActions from "./OutlineDetailFooterActions";
import {
  appendSceneBeat,
  parseSceneBeats,
  removeSceneBeatAt,
  resolveChapterOutlineContextChips,
  serializeSceneBeats,
  type OutlineContextChip,
} from "@/lib/features/novelcrafter/chapterOutline";
import { DND_BEAT_PREFIX, reorderSceneBeats } from "@/lib/features/novelcrafter/outlineReorder";
import type { NovelcrafterChapter, StoryBible } from "@/lib/features/novelcrafter/types";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { TriggerNovelcrafterStreamParams } from "../hooks/useNovelcrafterStream";
import AutoGrowTextarea from "./AutoGrowTextarea";
import { buildDndAccessibility } from "./dndAccessibility";
import SortableDndItem from "./SortableDndItem";

export interface NovelcrafterOutlineDetailPanelProps {
  chapter: NovelcrafterChapter;
  chapterIndex: number;
  storyBible: StoryBible;
  isStreaming: boolean;
  isLoadLocked?: boolean;
  onUpdateChapter: (chapterId: string, patch: Partial<NovelcrafterChapter>) => void;
  onTriggerStream: (params: TriggerNovelcrafterStreamParams) => Promise<void> | void;
  onStopStream: () => void;
  onOpenChapter: (chapterId: string) => void;
  onClose: () => void;
  isInSheet?: boolean;
}

/** Right chapter detail panel for the Outline view matching NovelOutline.dc.html (phase 5E). */
export default function NovelcrafterOutlineDetailPanel({
  chapter,
  chapterIndex,
  storyBible,
  isStreaming,
  isLoadLocked = false,
  onUpdateChapter,
  onTriggerStream,
  onStopStream,
  onOpenChapter,
  onClose,
  isInSheet = false,
}: NovelcrafterOutlineDetailPanelProps) {
  const { t } = useLanguage();
  const summaryId = useId();
  const actInputId = useId();
  const aiDisabled = isStreaming || Boolean(isLoadLocked);

  const [titleDraft, setTitleDraft] = useState(chapter.title);
  const titleStateRef = useRef({
    chapterId: chapter.id,
    committedTitle: chapter.title,
    draft: chapter.title,
  });
  titleStateRef.current.draft = titleDraft;
  const onUpdateChapterRef = useRef(onUpdateChapter);
  onUpdateChapterRef.current = onUpdateChapter;

  useEffect(() => {
    const prev = titleStateRef.current;
    if (prev.chapterId !== chapter.id) {
      const trimmedPrev = prev.draft.trim();
      if (trimmedPrev && trimmedPrev !== prev.committedTitle) {
        onUpdateChapterRef.current(prev.chapterId, { title: trimmedPrev });
      }
    }
    titleStateRef.current = {
      chapterId: chapter.id,
      committedTitle: chapter.title,
      draft: chapter.title,
    };
    setTitleDraft(chapter.title);
  }, [chapter.id, chapter.title]);

  const beats = useMemo(() => parseSceneBeats(chapter.scenes), [chapter.scenes]);
  const [beatDrafts, setBeatDrafts] = useState<string[]>(beats);
  const lastCommittedScenesRef = useRef(chapter.scenes);
  const prevChapterIdRef = useRef(chapter.id);
  const beatStateRef = useRef({
    chapterId: chapter.id,
    scenes: chapter.scenes,
    drafts: beats,
  });
  beatStateRef.current.drafts = beatDrafts;

  useEffect(() => {
    const prevId = prevChapterIdRef.current;
    const chapterChanged = prevId !== chapter.id;
    prevChapterIdRef.current = chapter.id;
    if (chapterChanged) {
      const prevBeats = beatStateRef.current;
      const hasBlankDraft = prevBeats.drafts.some((b) => !b.trim());
      if (hasBlankDraft) {
        const cleaned = prevBeats.drafts.map((b) => b.trim()).filter(Boolean);
        const nextScenes = serializeSceneBeats(cleaned);
        if (nextScenes !== prevBeats.scenes) {
          onUpdateChapterRef.current(prevId, { scenes: nextScenes });
        }
      }
      lastCommittedScenesRef.current = chapter.scenes;
      const nextBeats = parseSceneBeats(chapter.scenes);
      beatStateRef.current = { chapterId: chapter.id, scenes: chapter.scenes, drafts: nextBeats };
      setBeatDrafts(nextBeats);
    } else if (chapter.scenes !== lastCommittedScenesRef.current) {
      lastCommittedScenesRef.current = chapter.scenes;
      const nextBeats = parseSceneBeats(chapter.scenes);
      beatStateRef.current = { chapterId: chapter.id, scenes: chapter.scenes, drafts: nextBeats };
      setBeatDrafts(nextBeats);
    } else {
      beatStateRef.current.scenes = chapter.scenes;
    }
  }, [chapter.id, chapter.scenes]);

  useEffect(() => {
    return () => {
      const curTitle = titleStateRef.current;
      const trimmedTitle = curTitle.draft.trim();
      if (trimmedTitle && trimmedTitle !== curTitle.committedTitle) {
        onUpdateChapterRef.current(curTitle.chapterId, { title: trimmedTitle });
      }
      const curBeats = beatStateRef.current;
      if (curBeats.drafts.some((b) => !b.trim())) {
        const cleaned = curBeats.drafts.map((b) => b.trim()).filter(Boolean);
        const nextScenes = serializeSceneBeats(cleaned);
        if (nextScenes !== curBeats.scenes) {
          onUpdateChapterRef.current(curBeats.chapterId, { scenes: nextScenes });
        }
      }
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const commitBeatChange = (idx: number, nextValue: string) => {
    const nextDrafts = beatDrafts.map((item, i) => (i === idx ? nextValue : item));
    setBeatDrafts(nextDrafts);
    if (nextValue.trim()) {
      const nextScenes = serializeSceneBeats(nextDrafts.filter((b) => b.trim().length > 0));
      lastCommittedScenesRef.current = nextScenes;
      if (nextScenes !== chapter.scenes) {
        onUpdateChapter(chapter.id, { scenes: nextScenes });
      }
    }
  };

  const commitBeatBlur = (idx: number) => {
    const currentVal = beatDrafts[idx] ?? "";
    const trimmed = currentVal.trim();
    if (!trimmed) {
      const filtered = beatDrafts
        .filter((_, i) => i !== idx)
        .map((b) => b.trim())
        .filter(Boolean);
      const nextScenes = serializeSceneBeats(filtered);
      lastCommittedScenesRef.current = nextScenes;
      setBeatDrafts(parseSceneBeats(nextScenes));
      if (nextScenes !== chapter.scenes) {
        onUpdateChapter(chapter.id, { scenes: nextScenes });
      }
      return;
    }
    const nextDrafts = beatDrafts
      .map((item, i) => (i === idx ? trimmed : item.trim()))
      .filter(Boolean);
    const nextScenes = serializeSceneBeats(nextDrafts);
    lastCommittedScenesRef.current = nextScenes;
    setBeatDrafts(parseSceneBeats(nextScenes));
    if (nextScenes !== chapter.scenes) {
      onUpdateChapter(chapter.id, { scenes: nextScenes });
    }
  };

  const moveBeat = (oldIdx: number, newIdx: number) => {
    if (
      !Number.isInteger(oldIdx) ||
      !Number.isInteger(newIdx) ||
      newIdx < 0 ||
      newIdx >= beatDrafts.length
    ) {
      return;
    }
    const nextScenes = reorderSceneBeats(chapter.scenes, oldIdx, newIdx);
    if (nextScenes !== chapter.scenes) {
      lastCommittedScenesRef.current = nextScenes;
      setBeatDrafts(parseSceneBeats(nextScenes));
      onUpdateChapter(chapter.id, { scenes: nextScenes });
    }
  };

  const handleBeatDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = Number(String(active.id).replace(DND_BEAT_PREFIX, ""));
    const newIdx = Number(String(over.id).replace(DND_BEAT_PREFIX, ""));
    moveBeat(oldIdx, newIdx);
  };
  const contextChips = useMemo(
    () => resolveChapterOutlineContextChips(chapter, chapterIndex, storyBible),
    [chapter, chapterIndex, storyBible]
  );

  const chapterNumber = chapterIndex + 1;
  const headerMeta = chapter.actTitle?.trim()
    ? `${t("novelcrafterChapterPrefix")} ${chapterNumber} · ${chapter.actTitle.trim()}`
    : `${t("novelcrafterChapterPrefix")} ${chapterNumber}`;

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(chapter.title);
      return;
    }
    if (trimmed !== chapter.title) {
      onUpdateChapter(chapter.id, { title: trimmed });
    }
  };

  const renderChipLabel = (chip: OutlineContextChip): string => {
    if (chip.kind === "synopsis") return t("novelcrafterSynopsisLabel");
    if (chip.kind === "style") return t("novelcrafterStyleLabel");
    if (chip.kind === "genre") return t("novelcrafterGenreLabel");
    if (chip.kind === "previous_chapters") {
      return t("novelcrafterOutlineContextPrevChapters").replace(
        "{count}",
        String(chip.count ?? 0)
      );
    }
    if (chip.label) return chip.label;
    return t("novelcrafterWorldbuildingLabel");
  };

  return (
    <aside
      aria-label={t("novelcrafterOutlineDetailAria").replace("{number}", String(chapterNumber))}
      className={cn(
        "w-full bg-(--surface) flex flex-col min-h-0",
        isInSheet ? "flex-1" : "lg:w-[380px] shrink-0 h-full border-l border-(--line)"
      )}
    >
      <div
        className={cn(
          "px-5 pt-4 pb-3.5 border-b border-(--line) flex flex-col gap-2 shrink-0",
          isInSheet && "pr-12"
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono text-xs text-(--faint) truncate">{headerMeta}</span>
            <NovelcrafterHelpButton topicId="outline_chapter_detail" side="bottom" align="start" />
          </div>
          {!isInSheet && (
            <NovelcrafterActionTooltip content={t("ncTipOutlineCloseDetail")} side="left">
              <button
                type="button"
                onClick={onClose}
                aria-label={t("novelcrafterOutlineCloseDetail")}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-(--faint) hover:text-(--text) hover:bg-(--raised) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </NovelcrafterActionTooltip>
          )}
        </div>

        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          aria-label={t("novelcrafterRenameChapter")}
          className="w-full bg-transparent font-serif text-2xl leading-tight text-(--text) border-b border-transparent hover:border-(--line) focus:border-(--accent) focus:outline-none pb-0.5"
        />

        <div className="flex items-center gap-2 pt-0.5">
          <label htmlFor={actInputId} className="text-xs font-medium text-(--faint) shrink-0">
            {t("novelcrafterChapterActLabel")}
          </label>
          <input
            id={actInputId}
            type="text"
            value={chapter.actTitle ?? ""}
            onChange={(e) => {
              const raw = e.target.value;
              onUpdateChapter(chapter.id, { actTitle: raw.trim() ? raw : undefined });
            }}
            placeholder={t("novelcrafterChapterActPlaceholder")}
            className="flex-1 min-w-0 h-7 rounded-lg border border-(--line) bg-(--bg) px-2 text-xs text-(--text) placeholder:text-(--faint) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4 custom-scrollbar">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={summaryId} className="text-xs font-semibold text-(--text)">
            {t("novelcrafterChapterSummaryLabel")}
          </label>
          <textarea
            id={summaryId}
            rows={3}
            value={chapter.summary ?? ""}
            onChange={(e) => onUpdateChapter(chapter.id, { summary: e.target.value })}
            placeholder={t("novelcrafterChapterSummaryPlaceholder")}
            className="w-full resize-none rounded-xl border border-(--line) bg-(--bg) px-3 py-2 text-sm leading-relaxed text-(--text) placeholder:text-(--faint) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-(--text)">
              {t("novelcrafterChapterBeatsLabel")}
            </span>
            <PromptSourceTooltip
              actionKey="bible:scenes"
              actionMode={beats.length > 0 ? "rewrite" : "generate"}
              bibleTarget="scenes"
              fallbackTooltip={t("ncTipOutlineAiEditBeats")}
              disabled={aiDisabled}
              side="bottom"
            >
              <button
                type="button"
                disabled={aiDisabled}
                onClick={() => {
                  if (aiDisabled) return;
                  void onTriggerStream({
                    feature: "bible",
                    bibleTarget: "scenes",
                    actionMode: beats.length > 0 ? "rewrite" : "generate",
                    subLabel: t("novelcrafterOutlineEditWithAi"),
                  });
                }}
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-(--accent) hover:bg-(--raised) disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                <span>{t("novelcrafterOutlineEditWithAi")}</span>
              </button>
            </PromptSourceTooltip>
          </div>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleBeatDragEnd}
            accessibility={buildDndAccessibility(t, (id) => {
              const idx = Number(String(id).replace(DND_BEAT_PREFIX, ""));
              return t("novelcrafterOutlineBeatInputAria").replace(
                "{number}",
                String(Number.isInteger(idx) ? idx + 1 : 1)
              );
            })}
          >
            <SortableContext
              items={beatDrafts.map((_, idx) => `${DND_BEAT_PREFIX}${idx}`)}
              strategy={verticalListSortingStrategy}
            >
              <ol className="flex flex-col gap-1.5">
                {beatDrafts.map((beat, idx) => (
                  <SortableDndItem
                    key={`${chapter.id}-beat-${idx}`}
                    id={`${DND_BEAT_PREFIX}${idx}`}
                    disabled={beatDrafts.length <= 1}
                  >
                    {({ setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging }) => (
                      <li
                        ref={setNodeRef}
                        className={cn(
                          "nc-dnd-item flex items-start gap-1.5 rounded-xl border border-(--line) bg-(--bg) px-2 py-2",
                          isDragging && "opacity-60 border-(--accent)"
                        )}
                      >
                        {beatDrafts.length > 1 && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <NovelcrafterActionTooltip
                              content={t("ncTipOutlineDragBeat")}
                              side="left"
                            >
                              <button
                                type="button"
                                ref={setActivatorNodeRef}
                                {...attributes}
                                {...listeners}
                                aria-label={t("novelcrafterDndBeatHandle")}
                                className="h-6 w-6 inline-flex items-center justify-center rounded text-(--faint) hover:text-(--text) hover:bg-(--raised) cursor-grab active:cursor-grabbing shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                              >
                                <GripVertical className="h-3.5 w-3.5" />
                              </button>
                            </NovelcrafterActionTooltip>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveBeat(idx, idx - 1)}
                              aria-label={t("ncMoveBeatUpAria").replace(
                                "{number}",
                                String(idx + 1)
                              )}
                              className="h-6 w-6 inline-flex items-center justify-center rounded text-(--faint) hover:text-(--text) hover:bg-(--raised) disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                            >
                              <ArrowUp aria-hidden="true" className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === beatDrafts.length - 1}
                              onClick={() => moveBeat(idx, idx + 1)}
                              aria-label={t("ncMoveBeatDownAria").replace(
                                "{number}",
                                String(idx + 1)
                              )}
                              className="h-6 w-6 inline-flex items-center justify-center rounded text-(--faint) hover:text-(--text) hover:bg-(--raised) disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                            >
                              <ArrowDown aria-hidden="true" className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                        <span aria-hidden="true" className="mt-1 font-mono text-xs text-(--faint)">
                          {idx + 1}
                        </span>
                        <AutoGrowTextarea
                          value={beat}
                          ariaLabel={t("novelcrafterOutlineBeatInputAria").replace(
                            "{number}",
                            String(idx + 1)
                          )}
                          onChange={(val) => commitBeatChange(idx, val)}
                          onBlur={() => commitBeatBlur(idx)}
                          className="flex-1 min-w-0 text-sm text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) rounded-md px-1"
                        />
                        <NovelcrafterActionTooltip
                          content={t("ncTipOutlineDeleteBeat")}
                          side="left"
                        >
                          <button
                            type="button"
                            aria-label={t("novelcrafterOutlineRemoveBeatAria").replace(
                              "{number}",
                              String(idx + 1)
                            )}
                            onClick={() => {
                              const nextScenes = removeSceneBeatAt(chapter.scenes, idx);
                              lastCommittedScenesRef.current = nextScenes;
                              setBeatDrafts(parseSceneBeats(nextScenes));
                              onUpdateChapter(chapter.id, { scenes: nextScenes });
                            }}
                            className="p-1 rounded-md text-(--faint) hover:text-(--danger) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                          >
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        </NovelcrafterActionTooltip>
                      </li>
                    )}
                  </SortableDndItem>
                ))}

                <li>
                  <NovelcrafterActionTooltip content={t("ncTipOutlineAddBeat")} side="top">
                    <button
                      type="button"
                      onClick={() => {
                        const nextScenes = appendSceneBeat(
                          chapter.scenes,
                          t("novelcrafterOutlineDefaultNewBeat")
                        );
                        lastCommittedScenesRef.current = nextScenes;
                        setBeatDrafts(parseSceneBeats(nextScenes));
                        onUpdateChapter(chapter.id, { scenes: nextScenes });
                      }}
                      className="w-full h-9 rounded-xl border border-dashed border-(--line) bg-transparent text-xs font-medium text-(--faint) hover:border-(--accent) hover:text-(--text) inline-flex items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                    >
                      <span>{t("novelcrafterOutlineAddBeat")}</span>
                    </button>
                  </NovelcrafterActionTooltip>
                </li>
              </ol>
            </SortableContext>
          </DndContext>
        </div>

        <div className="rounded-xl bg-(--raised) p-3 flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-(--text)">
              {t("novelcrafterOutlineAiContextTitle")}
            </span>
            <NovelcrafterHelpButton topicId="outline_ai_context" side="bottom" align="start" />
          </div>
          {contextChips.length === 0 ? (
            <span className="text-xs text-(--muted)">{t("novelcrafterOutlineAiContextEmpty")}</span>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {contextChips.map((chip) => (
                <span
                  key={chip.id}
                  className="rounded-md border border-(--line) bg-(--surface) px-2 py-0.5 text-xs text-(--muted)"
                >
                  {renderChipLabel(chip)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <OutlineDetailFooterActions
        chapter={chapter}
        isStreaming={isStreaming}
        aiDisabled={aiDisabled}
        onStopStream={onStopStream}
        onOpenChapter={onOpenChapter}
        onTriggerStream={onTriggerStream}
      />
    </aside>
  );
}
