// /app/features/novelcrafter/components/ChapterEditorWorkspace.tsx
"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2, MessageSquareQuote } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { analyzeChapterHealth } from "@/lib/features/novelcrafter/chapterHealth";
import { appendSceneBeat, parseSceneBeats } from "@/lib/features/novelcrafter/chapterOutline";
import type { SearchOptions } from "@/lib/features/novelcrafter/findReplaceEngine";
import type { ManuscriptTypography } from "@/lib/features/novelcrafter/manuscriptTypography";
import type { SearchDecorationMatch } from "@/lib/features/novelcrafter/tiptapDecorationsPlugin";
import type { EditorSelectionRange } from "@/lib/features/novelcrafter/tiptapPosMap";
import type {
  ParsedStoryBlueprint,
  WizardSeedConfig,
} from "@/lib/features/novelcrafter/storyWizardPrompts";
import type {
  NovelcrafterChapter,
  NovelcrafterFeedbackItem,
  NovelcrafterRoutingConfig,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import { useNovelcrafterStreamStore } from "@/lib/features/novelcrafter/novelcrafterStreamStore";
import { cn } from "@/lib/utils/cn";
import type {
  ChapterEditorController,
  FeedbackPaneControl,
} from "../hooks/useChapterEditorController";
import { useBeatByBeatDrafter } from "../hooks/useBeatByBeatDrafter";
import type { useInlineAiDiff } from "../hooks/useInlineAiDiff";
import type { ActiveManuscriptFormats } from "../hooks/useTiptapManuscriptEditor";
import type { useWritingGoalsAndSprint } from "../hooks/useWritingGoalsAndSprint";
import type { TriggerNovelcrafterStreamParams } from "../utils/novelcrafterStreamTypes";
import {
  MANUSCRIPT_SHEET_CLASS,
  MANUSCRIPT_SHEET_PADDING_CLASS,
} from "../utils/manuscriptSheetClasses";
import ChapterDraftBeatsCard from "./ChapterDraftBeatsCard";
import ChapterEmptyStateActions from "./ChapterEmptyStateActions";
import ChapterFeedbackGutter from "./ChapterFeedbackGutter";
import ChapterFindReplaceBar from "./ChapterFindReplaceBar";
import { ChapterHealthBar, ChapterPolishSheet } from "./ChapterHealthPolishPanel";
import ChapterSnapshotsModal from "./ChapterSnapshotsModal";

const ChapterManuscriptEditor = dynamic(() => import("./ChapterManuscriptEditor"), {
  ssr: false,
  loading: () => (
    <div className="min-h-[360px] space-y-3 py-4" aria-hidden="true">
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-5 w-full" />
      <Skeleton className="h-5 w-5/6" />
      <Skeleton className="h-5 w-2/3" />
    </div>
  ),
});
import BeatProgressStrip from "./BeatProgressStrip";
import FocusModeStatusBar from "./FocusModeStatusBar";
import NextBeatChoicesCard from "./NextBeatChoicesCard";
import type { NovelcrafterBibleSectionId } from "./NovelcrafterLeftNavigator";
import StoryGuidedWizardCard from "./StoryGuidedWizardCard";

interface ChapterEditorWorkspaceProps {
  chapter: NovelcrafterChapter;
  chapters: ReadonlyArray<NovelcrafterChapter>;
  controller: ChapterEditorController;
  feedbackPane: FeedbackPaneControl;
  onUpdateChapter: (chapterId: string, patch: Partial<NovelcrafterChapter>) => void;
  onBatchUpdateChapters: (updates: Record<string, string>) => void;
  onSelectChapterAndScrollMatch: (
    chapterId: string,
    matchIndex: number,
    query: string,
    opts: SearchOptions
  ) => void;
  snapshotsModalOpen: boolean;
  onCloseSnapshotsModal: () => void;
  onCreateSnapshot?: (chapterId: string, label?: string) => void;
  onRestoreSnapshot?: (chapterId: string, snapshotId: string) => void;
  onDeleteSnapshot?: (chapterId: string, snapshotId: string) => void;
  selection: EditorSelectionRange | null;
  onSelectionChange: (sel: EditorSelectionRange | null) => void;
  typography: ManuscriptTypography;
  onActiveFormatsChange?: (formats: ActiveManuscriptFormats) => void;
  onLocalWordCountChange?: (words: number) => void;
  wordCount: number;
  goals: ReturnType<typeof useWritingGoalsAndSprint>;
  inlineDiff?: ReturnType<typeof useInlineAiDiff>;
  externalSyncRevision: number;
  onBumpExternalSyncRevision: () => void;
  findReplaceOpen: boolean;
  findReplaceShowReplace: boolean;
  onToggleFindReplaceRow: () => void;
  onCloseFindReplace: () => void;
  searchMatches: readonly SearchDecorationMatch[];
  onChangeSearchMatches: (matches: SearchDecorationMatch[]) => void;
  saveChapterScrollTop: (chapterId: string, scrollTop: number) => void;
  getSavedChapterScrollTop: (chapterId: string) => number;
  isStreaming: boolean;
  isDirectStreamingToChapter: boolean;
  isLoadLocked?: boolean;
  onTriggerStream: (params: TriggerNovelcrafterStreamParams) => Promise<void>;
  onStopStream: () => void;
  storyBible: StoryBible;
  validStoryId?: string | null;
  selectedModel?: string;
  allowedModelIds?: ReadonlySet<string>;
  routing?: NovelcrafterRoutingConfig;
  previousChapterProseTail?: string;
  previousChapterSummaries?: string;
  ensureStoryConversation?: () => Promise<string | null>;
  onApplyWizardBlueprint?: (blueprint: ParsedStoryBlueprint, config: WizardSeedConfig) => void;
  onJumpToBibleSection?: (section: NovelcrafterBibleSectionId, entityId?: string) => void;
  feedbackMode?: "inline" | "bottom-sheet";
  focusMode?: boolean;
  onExitFocusMode?: () => void;
}

export default function ChapterEditorWorkspace({
  chapter,
  chapters,
  controller,
  feedbackPane,
  onUpdateChapter,
  onBatchUpdateChapters,
  onSelectChapterAndScrollMatch,
  snapshotsModalOpen,
  onCloseSnapshotsModal,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  selection,
  onSelectionChange,
  typography,
  onActiveFormatsChange,
  onLocalWordCountChange,
  wordCount,
  goals,
  inlineDiff,
  externalSyncRevision,
  onBumpExternalSyncRevision,
  findReplaceOpen,
  findReplaceShowReplace,
  onToggleFindReplaceRow,
  onCloseFindReplace,
  searchMatches,
  onChangeSearchMatches,
  saveChapterScrollTop,
  getSavedChapterScrollTop,
  isStreaming,
  isDirectStreamingToChapter,
  isLoadLocked = false,
  onTriggerStream,
  onStopStream,
  storyBible,
  validStoryId = null,
  selectedModel = "gemini-2.5-flash",
  allowedModelIds,
  routing,
  previousChapterProseTail = "",
  previousChapterSummaries = "",
  ensureStoryConversation,
  onApplyWizardBlueprint,
  onJumpToBibleSection,
  feedbackMode = "inline",
  focusMode = false,
  onExitFocusMode,
}: ChapterEditorWorkspaceProps) {
  const { t } = useLanguage();
  const isGutterFeedbackStreaming = useNovelcrafterStreamStore(
    (s) =>
      s.isStreaming &&
      s.streamingMeta?.feature === "feedback" &&
      s.streamingMeta?.feedbackMode !== "cross_chapter"
  );
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [titleDraft, setTitleDraft] = useState(chapter.title);
  const [wizardDismissed, setWizardDismissed] = useState(false);
  const [wizardForcedOpen, setWizardForcedOpen] = useState(false);
  const [polishSheetOpen, setPolishSheetOpen] = useState(false);
  const defaultRouting: NovelcrafterRoutingConfig = useMemo(
    () => ({
      masterGemId: null,
      masterPersonaId: null,
      featurePersonas: {
        bible: "inherit",
        write: "inherit",
        rewrite: "inherit",
        feedback: "inherit",
        expand: "inherit",
        brainstorm: "inherit",
      },
    }),
    []
  );
  const effectiveRouting = routing ?? defaultRouting;
  const chapterBeats = useMemo(() => parseSceneBeats(chapter.scenes), [chapter.scenes]);
  const healthReport = useMemo(() => analyzeChapterHealth(chapter.content), [chapter.content]);
  const getFreshProse = () =>
    controller.editorHandleRef.current?.flushPendingChanges() ?? chapter.content;
  const beatDrafter = useBeatByBeatDrafter({
    storyId: validStoryId,
    ensureStoryConversation,
    chapter,
    storyBible,
    selectedModel,
    allowedModelIds,
    routing: effectiveRouting,
    previousChapterProseTail,
    previousChapterSummaries,
    getFreshChapterProse: getFreshProse,
    onUpdateChapter,
    onBumpExternalSyncRevision,
    onCreateSnapshot,
    disabled: isStreaming || Boolean(isLoadLocked),
  });
  const isFreshEmptyStory =
    Boolean(onApplyWizardBlueprint) &&
    chapters.length === 1 &&
    !chapter.content.trim() &&
    !chapter.scenes.trim() &&
    !storyBible.braindump.trim() &&
    !storyBible.synopsis.trim() &&
    !storyBible.outline.trim() &&
    (storyBible.codexEntries?.length ?? 0) === 0;
  const showWizard =
    !focusMode &&
    !isLoadLocked &&
    Boolean(onApplyWizardBlueprint) &&
    (wizardForcedOpen || (isFreshEmptyStory && !wizardDismissed));

  useEffect(() => {
    setWizardDismissed(false);
    setWizardForcedOpen(false);
  }, [validStoryId]);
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

  useEffect(() => {
    return () => {
      const cur = titleStateRef.current;
      const trimmed = cur.draft.trim();
      if (trimmed && trimmed !== cur.committedTitle) {
        onUpdateChapterRef.current(cur.chapterId, { title: trimmed });
      }
    };
  }, []);

  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = getSavedChapterScrollTop(chapter.id);
  }, [chapter.id, getSavedChapterScrollTop]);

  const handleTitleBlur = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) return setTitleDraft(chapter.title);
    if (trimmed !== chapter.title) onUpdateChapter(chapter.id, { title: trimmed });
  };

  const renderGutter = (isInSheet: boolean) => (
    <ChapterFeedbackGutter
      feedbackItems={controller.feedbackItems as NovelcrafterFeedbackItem[]}
      chapterContent={chapter.content}
      activeFeedbackId={controller.activeFeedbackId}
      isStreaming={isStreaming}
      onSelectFeedback={controller.jumpToFeedbackQuote}
      onAcceptSuggestion={controller.handleAcceptSuggestion}
      onDismissFeedback={controller.handleDismissFeedback}
      onRateFeedback={(itemId, rating) => {
        controller.handleRateFeedback(itemId, rating);
      }}
      onReplyFeedback={controller.handleReplyFeedback}
      onResolveAll={controller.handleResolveAllFeedback}
      onClearAll={controller.handleClearAllFeedback}
      onStopStream={onStopStream}
      onClose={feedbackPane.close}
      isInSheet={isInSheet}
    />
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-(--surface)">
      {focusMode && onExitFocusMode && (
        <FocusModeStatusBar
          chapterTitle={chapter.title}
          wordCount={wordCount}
          goalProgress={goals.primaryGoalProgress}
          sprintActive={goals.sprintStatus === "running" || goals.sprintStatus === "paused"}
          sprintRemainingSeconds={goals.remainingSeconds}
          onExitFocusMode={onExitFocusMode}
        />
      )}

      <ChapterFindReplaceBar
        open={findReplaceOpen}
        showReplace={findReplaceShowReplace}
        onToggleReplace={onToggleFindReplaceRow}
        onClose={onCloseFindReplace}
        activeChapterId={chapter.id}
        chapters={chapters}
        getEditorPlainText={() => controller.editorHandleRef.current?.getPlainTextForSearch() ?? ""}
        onHighlightMatches={onChangeSearchMatches}
        onScrollToMatchIndex={(q, idx, opts) =>
          controller.editorHandleRef.current?.scrollToSearchMatchIndex(q, idx, opts)
        }
        onReplaceCurrentMatch={(q, rep, idx, opts) =>
          controller.editorHandleRef.current?.replaceSearchMatchInEditor(q, rep, idx, opts) ?? false
        }
        onReplaceAllInCurrentChapter={(q, rep, opts) =>
          controller.editorHandleRef.current?.replaceAllInEditor(q, rep, opts) ?? 0
        }
        onBatchUpdateChapters={onBatchUpdateChapters}
        onBumpExternalSyncRevision={onBumpExternalSyncRevision}
        onJumpToChapterMatch={onSelectChapterAndScrollMatch}
      />

      <div
        className={cn(
          "flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden",
          focusMode
            ? "bg-(--bg)"
            : "mx-2 md:mx-4 my-2 md:my-3 rounded-2xl border border-(--line) bg-(--surface)/35 shadow-xs"
        )}
      >
        <div
          ref={scrollContainerRef}
          data-testid="nc-write-scroll-container"
          onScroll={(e) => saveChapterScrollTop(chapter.id, e.currentTarget.scrollTop)}
          className="flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-col pb-[calc(var(--nc-kb-offset,0px)+2rem)]"
        >
          {isDirectStreamingToChapter && !inlineDiff?.isInlineReviewPending && (
            <div className={cn(MANUSCRIPT_SHEET_PADDING_CLASS, "mt-4 shrink-0")}>
              <div
                className={cn(
                  MANUSCRIPT_SHEET_CLASS,
                  "px-3.5 py-2 rounded-xl border border-(--accent)/40 bg-(--accent)/10 flex items-center justify-between gap-2 text-xs font-medium text-(--accent)"
                )}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">{t("novelcrafterDirectStreamingBanner")}</span>
                </span>
                <button
                  type="button"
                  onClick={onStopStream}
                  className="px-2.5 py-0.5 rounded-md bg-(--danger) text-(--danger-foreground) font-semibold shrink-0 whitespace-nowrap"
                >
                  {t("stopBtn")}
                </button>
              </div>
            </div>
          )}

          {!isDirectStreamingToChapter &&
            isGutterFeedbackStreaming &&
            !feedbackPane.isOpen &&
            !focusMode && (
              <div className={cn(MANUSCRIPT_SHEET_PADDING_CLASS, "mt-4 shrink-0")}>
                <div
                  data-testid="feedback-closed-gutter-banner"
                  role="status"
                  aria-live="polite"
                  className={cn(
                    MANUSCRIPT_SHEET_CLASS,
                    "px-3.5 py-2 rounded-xl border border-(--accent)/40 bg-(--accent)/10 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-(--accent)"
                  )}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Loader2
                      aria-hidden="true"
                      className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none shrink-0"
                    />
                    <span className="truncate">{t("novelcrafterFeedbackRunningBanner")}</span>
                  </span>
                  <div className="inline-flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={feedbackPane.open}
                      className="px-2.5 py-0.5 rounded-md border border-(--accent)/40 bg-(--surface) text-(--accent) hover:bg-(--raised) font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                    >
                      {t("novelcrafterFeedbackViewProgressBtn")}
                    </button>
                    <button
                      type="button"
                      onClick={onStopStream}
                      className="px-2.5 py-0.5 rounded-md bg-(--danger) text-(--danger-foreground) hover:bg-(--danger-hover) font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                    >
                      {t("stopBtn")}
                    </button>
                  </div>
                </div>
              </div>
            )}

          {showWizard && onApplyWizardBlueprint ? (
            <StoryGuidedWizardCard
              storyBible={storyBible}
              conversationId={validStoryId}
              selectedModel={selectedModel}
              allowedModelIds={allowedModelIds}
              routing={routing}
              ensureActiveStory={ensureStoryConversation}
              onApplyBlueprint={(blueprint, config) => {
                setWizardForcedOpen(false);
                setWizardDismissed(true);
                onApplyWizardBlueprint(blueprint, config);
              }}
              onDismiss={() => {
                setWizardForcedOpen(false);
                setWizardDismissed(true);
              }}
            />
          ) : (
            <>
              <div className={cn(MANUSCRIPT_SHEET_PADDING_CLASS, "pt-6 pb-2.5 shrink-0")}>
                <div className={focusMode ? "w-full mx-auto max-w-3xl" : MANUSCRIPT_SHEET_CLASS}>
                  <input
                    type="text"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onBlur={handleTitleBlur}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                    aria-label={t("novelcrafterRenameChapter")}
                    className="w-full bg-transparent text-[1.375rem] md:text-[1.625rem] font-semibold leading-[1.3] tracking-[-0.015em] text-(--text) placeholder:text-(--muted) border-b border-transparent hover:border-(--line) focus:border-(--accent) focus:outline-none pb-1 transition-colors"
                  />
                </div>
              </div>

              {!focusMode && (
                <div className={cn(MANUSCRIPT_SHEET_PADDING_CLASS, "pb-2.5 shrink-0")}>
                  <div className={cn(MANUSCRIPT_SHEET_CLASS, "space-y-2")}>
                    <BeatProgressStrip
                      beats={chapterBeats}
                      wordCount={wordCount}
                      targetChapterWords={storyBible.targetChapterWords ?? 3500}
                      completedCountOverride={beatDrafter.completedCount}
                      activeBeatIndex={beatDrafter.activeBeatIndex}
                      isRunning={beatDrafter.isRunning}
                      isAutoSummarizing={beatDrafter.isAutoSummarizing}
                      autoSummarize={beatDrafter.autoSummarize}
                      onToggleAutoSummarize={() => beatDrafter.setAutoSummarize((v) => !v)}
                      onDraftBeat={(idx) => void beatDrafter.draftSingleBeat(idx)}
                      onDraftAllRemaining={(idx) => void beatDrafter.draftAllRemainingBeats(idx)}
                      onStop={beatDrafter.stop}
                      onOpenBeats={() => controller.setBeatsOpen(true)}
                      disabled={isStreaming || Boolean(isLoadLocked)}
                    />
                    <ChapterHealthBar
                      report={healthReport}
                      onOpenPolish={() => setPolishSheetOpen(true)}
                      disabled={isStreaming || beatDrafter.isRunning || Boolean(isLoadLocked)}
                    />
                  </div>
                </div>
              )}

              {!focusMode && (
                <ChapterDraftBeatsCard
                  isOpen={controller.beatsOpen}
                  onClose={() => controller.setBeatsOpen(false)}
                  scenes={chapter.scenes}
                  onChangeScenes={(val) => {
                    controller.noteChapterEdit();
                    onUpdateChapter(chapter.id, { scenes: val });
                  }}
                  extraInstructions={chapter.extraInstructions ?? ""}
                  onChangeExtraInstructions={(val) => {
                    controller.noteChapterEdit();
                    onUpdateChapter(chapter.id, { extraInstructions: val });
                  }}
                  summary={chapter.summary ?? ""}
                  onChangeSummary={(val) => {
                    controller.noteChapterEdit();
                    onUpdateChapter(chapter.id, { summary: val });
                  }}
                  canSummarizeChapter={Boolean(chapter.content.trim() || chapter.scenes.trim())}
                  onSummarizeChapter={() => {
                    if (isStreaming || isLoadLocked) return;
                    void onTriggerStream({
                      feature: "bible",
                      bibleTarget: "chapter_summary",
                      actionMode: (chapter.summary ?? "").trim() ? "rewrite" : "generate",
                      subLabel: t("novelcrafterSummarizeChapterBtn"),
                    });
                  }}
                  isStreaming={isStreaming || Boolean(isLoadLocked)}
                  onGenerateBeats={() => {
                    if (isStreaming || isLoadLocked) return;
                    void onTriggerStream({
                      feature: "bible",
                      bibleTarget: "scenes",
                      actionMode: "generate",
                      subLabel: t("novelcrafterGenerateBeatsBtn"),
                    });
                  }}
                  onRewriteBeats={() => {
                    if (isStreaming || isLoadLocked) return;
                    void onTriggerStream({
                      feature: "bible",
                      bibleTarget: "scenes",
                      actionMode: "rewrite",
                      subLabel: t("novelcrafterRewriteBeatsBtn"),
                    });
                  }}
                />
              )}

              {!focusMode &&
                chapter.content.trim().length === 0 &&
                !isStreaming &&
                !isLoadLocked && (
                  <ChapterEmptyStateActions
                    disabled={isStreaming || Boolean(isLoadLocked)}
                    onAutoWriteOpening={() => {
                      if (isStreaming || isLoadLocked) return;
                      void onTriggerStream({
                        feature: "write",
                        writeMode: "auto",
                        inlineTarget: { kind: "write" },
                        subLabel: t("novelcrafterEmptyActionAutoWrite"),
                      });
                    }}
                    onSuggestThreeOpenings={() => {
                      if (isStreaming || isLoadLocked) return;
                      controller.toolbarProps.onRunWrite({
                        mode: "openings_3",
                        subLabel: t("novelcrafterEmptyActionOpenings3"),
                      });
                    }}
                    onOpenWizard={
                      onApplyWizardBlueprint ? () => setWizardForcedOpen(true) : undefined
                    }
                  />
                )}

              {!focusMode &&
                feedbackPane.isOpen &&
                controller.activeFeedbackItem?.status === "open" &&
                controller.activeFeedbackItem.quote && (
                  <div className={cn(MANUSCRIPT_SHEET_PADDING_CLASS, "pb-2 shrink-0")}>
                    <button
                      type="button"
                      onClick={() =>
                        controller.activeFeedbackItem &&
                        controller.jumpToFeedbackQuote(controller.activeFeedbackItem)
                      }
                      className={cn(
                        MANUSCRIPT_SHEET_CLASS,
                        "text-left rounded-xl bg-(--warning)/15 border-l-2 border-(--warning) px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-(--text) hover:bg-(--warning)/20 transition-colors"
                      )}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0 truncate">
                        <MessageSquareQuote className="w-3.5 h-3.5 text-(--warning) shrink-0" />
                        <span className="font-semibold text-(--warning)">
                          [{controller.activeFeedbackItem.category}]
                        </span>
                        <span className="truncate italic">
                          &ldquo;{controller.activeFeedbackItem.quote}&rdquo;
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-(--accent) shrink-0">
                        {t("novelcrafterExcerptLocatorJump")}
                      </span>
                    </button>
                  </div>
                )}

              <div className={cn(MANUSCRIPT_SHEET_PADDING_CLASS, "pb-10 flex flex-col")}>
                <div className={focusMode ? "w-full mx-auto max-w-3xl" : undefined}>
                  <ChapterManuscriptEditor
                    editorRef={controller.editorHandleRef}
                    chapterId={chapter.id}
                    content={chapter.content}
                    externalSyncRevision={externalSyncRevision}
                    readOnly={
                      isDirectStreamingToChapter || beatDrafter.isRunning || Boolean(isLoadLocked)
                    }
                    typography={typography}
                    feedbackItems={controller.feedbackItems}
                    activeFeedbackId={controller.activeFeedbackId}
                    storyBible={storyBible}
                    selection={selection}
                    searchMatches={searchMatches}
                    onChangeContent={(next) => {
                      controller.noteChapterEdit();
                      onUpdateChapter(chapter.id, { content: next });
                    }}
                    onLocalWordCountChange={onLocalWordCountChange}
                    onSelectionChange={onSelectionChange}
                    onActiveFormatsChange={onActiveFormatsChange}
                    onFeedbackMarkClick={controller.selectFeedbackById}
                    onOpenCodexEntity={(_kind, entityId) =>
                      onJumpToBibleSection?.("codex", entityId)
                    }
                    onTriggerStream={onTriggerStream}
                    onStopStream={onStopStream}
                    inlineDiff={inlineDiff}
                    bubble={{
                      disabled: isStreaming || Boolean(isLoadLocked),
                      onRewrite: (mode, label) => controller.handleRunRewrite(mode, label),
                      onDescribe: (senses, label) =>
                        controller.handleRunExpand("describe", label, senses),
                      onExpand: (label) => controller.handleRunExpand("expand", label),
                      onFeedback: controller.handleRunLineFeedback,
                      quickEdit: controller.quickEdit,
                    }}
                    placeholder={t("novelcrafterChapterEditorPlaceholder")}
                    ariaLabel={chapter.title}
                    scrollContainerRef={scrollContainerRef}
                    feedbackMode={feedbackMode}
                  />
                  {!focusMode &&
                    !isStreaming &&
                    !beatDrafter.isRunning &&
                    !isLoadLocked &&
                    wordCount > 0 && (
                      <div className="pt-4">
                        <NextBeatChoicesCard
                          storyId={validStoryId}
                          ensureStoryConversation={ensureStoryConversation}
                          chapter={chapter}
                          storyBible={storyBible}
                          selectedModel={selectedModel}
                          allowedModelIds={allowedModelIds}
                          routing={effectiveRouting}
                          getFreshChapterProse={getFreshProse}
                          disabled={isStreaming || beatDrafter.isRunning || Boolean(isLoadLocked)}
                          onPickChoice={(choice) => {
                            const nextScenes = appendSceneBeat(chapter.scenes, choice.beat);
                            onUpdateChapter(chapter.id, { scenes: nextScenes });
                            const nextIndex = parseSceneBeats(nextScenes).length - 1;
                            if (nextIndex >= 0) {
                              void beatDrafter.draftSingleBeat(nextIndex, nextScenes);
                            }
                          }}
                        />
                      </div>
                    )}
                </div>
              </div>
            </>
          )}
        </div>

        {!focusMode && feedbackPane.isOpen && feedbackMode === "inline" && renderGutter(false)}
        {feedbackMode === "bottom-sheet" && (
          <Sheet
            open={!focusMode && feedbackPane.isOpen}
            onOpenChange={(open) => (open ? feedbackPane.open() : feedbackPane.close())}
          >
            <SheetContent side="bottom" size="half" className="p-0 flex flex-col overflow-hidden">
              <SheetHeader className="sr-only">
                <SheetTitle>{t("novelcrafterFeedbackDrawerTitle")}</SheetTitle>
                <SheetDescription>{t("novelcrafterFeedbackSheetDesc")}</SheetDescription>
              </SheetHeader>
              {renderGutter(true)}
            </SheetContent>
          </Sheet>
        )}
      </div>

      <ChapterSnapshotsModal
        isOpen={snapshotsModalOpen}
        onClose={onCloseSnapshotsModal}
        chapterTitle={chapter.title}
        currentContent={chapter.content}
        snapshots={chapter.snapshots ?? []}
        onCreateSnapshot={(label) => onCreateSnapshot?.(chapter.id, label)}
        onRestoreSnapshot={(snapId) => onRestoreSnapshot?.(chapter.id, snapId)}
        onDeleteSnapshot={(snapId) => onDeleteSnapshot?.(chapter.id, snapId)}
      />

      <ChapterPolishSheet
        open={polishSheetOpen}
        onOpenChange={setPolishSheetOpen}
        storyId={validStoryId}
        ensureStoryConversation={ensureStoryConversation}
        chapter={chapter}
        storyBible={storyBible}
        selectedModel={selectedModel}
        allowedModelIds={allowedModelIds}
        routing={effectiveRouting}
        getFreshChapterProse={getFreshProse}
        onUpdateChapter={onUpdateChapter}
        onBumpExternalSyncRevision={onBumpExternalSyncRevision}
        onCreateSnapshot={onCreateSnapshot}
      />
    </div>
  );
}
