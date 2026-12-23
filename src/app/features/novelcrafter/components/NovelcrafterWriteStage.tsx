// /app/features/novelcrafter/components/NovelcrafterWriteStage.tsx
"use client";

import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { CatalogItemSummary } from "@/lib/features/novelcrafter/aiInheritanceTable";
import { appendSceneBeat, parseSceneBeats } from "@/lib/features/novelcrafter/chapterOutline";
import type { CodexEntry, WorkshopChatMessage } from "@/lib/features/novelcrafter/codexSchemas";
import type { SearchOptions } from "@/lib/features/novelcrafter/findReplaceEngine";
import type {
  ParsedStoryBlueprint,
  WizardSeedConfig,
} from "@/lib/features/novelcrafter/storyWizardPrompts";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import type { EditorSelectionRange } from "@/lib/features/novelcrafter/tiptapPosMap";
import type {
  NovelcrafterBibleTarget,
  NovelcrafterChapter,
  NovelcrafterHistoryCard,
  NovelcrafterRoutingConfig,
  NovelcrafterStoryFormat,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type {
  ChapterEditorController,
  FeedbackPaneControl,
} from "../hooks/useChapterEditorController";
import type { useInlineAiDiff } from "../hooks/useInlineAiDiff";
import { useManuscriptTypography } from "../hooks/useManuscriptTypography";
import { useBatchChapterSummarizer } from "../hooks/useBatchChapterSummarizer";
import { useNovelcrafterVoiceBridge } from "../hooks/useNovelcrafterVoiceBridge";
import { useWorkshopChatStream } from "../hooks/useWorkshopChatStream";
import type { useStudioWorkspaceControls } from "../hooks/useStudioWorkspaceControls";
import type { useWritingGoalsAndSprint } from "../hooks/useWritingGoalsAndSprint";
import type { TriggerNovelcrafterStreamParams } from "../utils/novelcrafterStreamTypes";
import ChapterAiToolbar from "./ChapterAiToolbar";
import ChapterEditorWorkspace from "./ChapterEditorWorkspace";
import NovelcrafterAiComposer from "./NovelcrafterAiComposer";
import NovelcrafterLeftNavigator, {
  type NovelcrafterBibleSectionId,
} from "./NovelcrafterLeftNavigator";
import { NovelcrafterMobileAiDock, NovelcrafterMobileBeatBar } from "./NovelcrafterMobileAiDock";
import NovelcrafterMobileAiSheet from "./NovelcrafterMobileAiSheet";
import NovelcrafterMobileUtilityBar from "./NovelcrafterMobileUtilityBar";
import NovelcrafterRightPane from "./NovelcrafterRightPane";

const VikiniLiveOverlay = lazy(() =>
  import("../../live/components/VikiniLiveOverlay").then((m) => ({ default: m.VikiniLiveOverlay }))
);

interface NovelcrafterWriteStageProps {
  storyId: string;
  chapters: NovelcrafterChapter[];
  activeChapter: NovelcrafterChapter;
  storyBible: StoryBible;
  activeBibleSection: NovelcrafterBibleSectionId;
  onJumpToBibleSection: (section: NovelcrafterBibleSectionId, entityId?: string) => void;
  onSelectChapter: (chapterId: string) => void;
  onAddChapter: () => void;
  onUpdateChapter: (chapterId: string, patch: Partial<NovelcrafterChapter>) => void;
  onBatchUpdateChapters: (updates: Record<string, string>) => void;
  onDeleteChapter: (chapterId: string) => void;
  onReorderChapters?: (activeId: string, overId: string, targetActTitle?: string | null) => void;
  onCreateSnapshot: (chapterId: string, label?: string) => void;
  onRestoreSnapshot: (chapterId: string, snapshotId: string) => void;
  onDeleteSnapshot: (chapterId: string, snapshotId: string) => void;
  editor: ChapterEditorController;
  controls: ReturnType<typeof useStudioWorkspaceControls>;
  goals: ReturnType<typeof useWritingGoalsAndSprint>;
  inlineDiff?: ReturnType<typeof useInlineAiDiff>;
  wordCount: number;
  feedbackPane: FeedbackPaneControl;
  feedbackMode: "inline" | "bottom-sheet";
  selection: EditorSelectionRange | null;
  onSelectionChange: (sel: EditorSelectionRange | null) => void;
  isLeftInline: boolean;
  isRightInline: boolean;
  showLeftPane: boolean;
  showRightPane: boolean;
  onOpenPane: (pane: "navigator" | "history") => void;
  onClosePane: (pane: "navigator" | "history") => void;
  historyRevealNonce?: number;
  historyCards: NovelcrafterHistoryCard[];
  isStreaming: boolean;
  isDirectStreamingToChapter: boolean;
  isLoadLocked: boolean;
  onTriggerStream: (params: TriggerNovelcrafterStreamParams) => Promise<void>;
  onStopStream: () => void;
  onAppendToChapter: (text: string) => void;
  onReplaceSelection: (text: string) => void;
  onApplyToBible: (target: NovelcrafterBibleTarget, text: string) => void;
  onDeleteCard: (cardId: string) => void;
  onClearAllCards: () => void;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  gems: readonly CatalogItemSummary[];
  personas: readonly CatalogItemSummary[];
  onOpenAiSettings: () => void;
  onOpenQuickCheck?: () => void;
  validStoryId: string | null;
  ensureStoryConversation: () => Promise<string | null>;
  latestStateRef: React.MutableRefObject<StoryScopedState>;
  previousChapterProseTail?: string;
  previousChapterSummaries: string;
  workshopMessages: readonly WorkshopChatMessage[];
  onAppendWorkshopMessage: (msg: WorkshopChatMessage) => void;
  onDeleteWorkshopMessage?: (messageId: string) => void;
  onReplaceWorkshopMessages?: (nextMessages: WorkshopChatMessage[]) => void;
  onClearWorkshopMessages: () => void;
  onUpsertCodexEntry: (entry: CodexEntry) => void;
  storyFormat?: NovelcrafterStoryFormat;
  onApplyWizardBlueprint?: (blueprint: ParsedStoryBlueprint, config: WizardSeedConfig) => void;
  onOpenTrash?: () => void;
}

export default function NovelcrafterWriteStage({
  storyId,
  chapters,
  activeChapter,
  storyBible,
  activeBibleSection,
  onJumpToBibleSection,
  onSelectChapter,
  onAddChapter,
  onUpdateChapter,
  onBatchUpdateChapters,
  onDeleteChapter,
  onReorderChapters,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  editor,
  controls,
  goals,
  inlineDiff,
  wordCount,
  feedbackPane,
  feedbackMode,
  selection,
  onSelectionChange,
  isLeftInline,
  isRightInline,
  showLeftPane,
  showRightPane,
  onOpenPane,
  onClosePane,
  historyRevealNonce = 0,
  historyCards,
  isStreaming,
  isDirectStreamingToChapter,
  isLoadLocked,
  onTriggerStream,
  onStopStream,
  onAppendToChapter,
  onReplaceSelection,
  onApplyToBible,
  onDeleteCard,
  onClearAllCards,
  selectedModel,
  allowedModelIds,
  routing,
  gems,
  personas,
  onOpenAiSettings,
  onOpenQuickCheck,
  validStoryId,
  ensureStoryConversation,
  latestStateRef,
  previousChapterProseTail = "",
  previousChapterSummaries,
  workshopMessages,
  onAppendWorkshopMessage,
  onDeleteWorkshopMessage,
  onReplaceWorkshopMessages,
  onClearWorkshopMessages,
  onUpsertCodexEntry,
  storyFormat,
  onApplyWizardBlueprint,
  onOpenTrash,
}: NovelcrafterWriteStageProps) {
  const { t } = useLanguage();
  const { typography, updateTypography } = useManuscriptTypography();
  const [snapshotsModalOpen, setSnapshotsModalOpen] = useState(false);
  const [mobileAiSheetOpen, setMobileAiSheetOpen] = useState(false);
  const scrollRafIdRef = useRef<number | null>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (scrollRafIdRef.current !== null) {
        cancelAnimationFrame(scrollRafIdRef.current);
        scrollRafIdRef.current = null;
      }
      if (scrollTimerRef.current !== null) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, []);

  const workshop = useWorkshopChatStream({
    selectedConversationId: validStoryId,
    ensureStoryConversation,
    latestStateRef,
    selectedModel,
    allowedModelIds,
    routing,
    storyBible,
    chapters,
    activeChapter,
    previousChapterSummaries,
    existingMessages: workshopMessages,
    onAppendMessage: onAppendWorkshopMessage,
    streamGenericErrorMessage: t("novelcrafterStreamFailed"),
    getFreshChapterProse: () =>
      editor.editorHandleRef.current?.flushPendingChanges() ?? activeChapter.content,
  });

  const voiceBridge = useNovelcrafterVoiceBridge({
    storyId,
    validStoryId,
    chapters,
    activeChapter,
    storyBible,
    editorHandleRef: editor.editorHandleRef,
    latestStateRef,
    isLoadLocked: Boolean(isLoadLocked),
    onAppendWorkshopMessage,
  });

  const batchSummarizer = useBatchChapterSummarizer({
    storyId: validStoryId,
    ensureStoryConversation,
    chapters,
    storyBible,
    selectedModel,
    allowedModelIds,
    routing,
    onUpdateChapter,
  });

  const handlePushWorkshopToBeats = (text: string) => {
    const clean = text.replace(/\s+/g, " ").trim().slice(0, 600);
    if (clean) {
      onUpdateChapter(activeChapter.id, { scenes: appendSceneBeat(activeChapter.scenes, clean) });
    }
  };

  const handleInsertWorkshopToDraft = (text: string) => {
    editor.editorHandleRef.current?.flushPendingChanges();
    if (!inlineDiff?.startStaticInsertSession?.({ chapterId: activeChapter.id, markdown: text })) {
      onAppendToChapter(text);
    }
  };

  const hasActiveSelection = Boolean(selection && selection.text.length > 0);
  const sceneBeats = useMemo(() => parseSceneBeats(activeChapter.scenes), [activeChapter.scenes]);

  const utilityControls = {
    storyId,
    chapterId: activeChapter.id,
    activeFormats: controls.activeFormats,
    onApplyFormat: (
      fmt: Parameters<NonNullable<typeof editor.editorHandleRef.current>["applyFormat"]>[0]
    ) => editor.editorHandleRef.current?.applyFormat(fmt),
    onInsertBeat: () => editor.editorHandleRef.current?.insertBeatBlock(),
    typography,
    onChangeTypography: updateTypography,
    beatsOpen: editor.beatsOpen,
    onToggleBeats: () => editor.setBeatsOpen((p) => !p),
    snapshotsCount: (activeChapter.snapshots ?? []).length,
    onOpenSnapshotsModal: () => setSnapshotsModalOpen(true),
    findReplaceOpen: controls.findReplaceOpen,
    onToggleFindReplace: controls.toggleFindReplace,
    goals,
    focusMode: controls.focusMode,
    onToggleFocusMode: controls.toggleFocusMode,
    dictationControls: voiceBridge.dictationControls,
  };

  const renderNavigator = (isInSheet: boolean) => (
    <NovelcrafterLeftNavigator
      activeBibleSection={activeBibleSection}
      onJumpToBibleSection={onJumpToBibleSection}
      chapters={chapters}
      activeChapterId={activeChapter.id}
      onSelectChapter={(chId) => {
        editor.editorHandleRef.current?.flushPendingChanges();
        onSelectionChange(null);
        onSelectChapter(chId);
        if (isInSheet) onClosePane("navigator");
      }}
      onAddChapter={onAddChapter}
      onRenameChapter={(chapterId, title) => onUpdateChapter(chapterId, { title })}
      onDeleteChapter={onDeleteChapter}
      onReorderChapters={onReorderChapters}
      storyFormat={storyFormat}
      targetChapterWords={storyBible.targetChapterWords}
      activeChapterWordCount={wordCount}
      onOpenBeats={() => {
        editor.setBeatsOpen(true);
        if (isInSheet) onClosePane("navigator");
      }}
      onOpenTrash={
        onOpenTrash
          ? () => {
              if (isInSheet) onClosePane("navigator");
              onOpenTrash();
            }
          : undefined
      }
      isInSheet={isInSheet}
    />
  );

  const renderHistory = (isInSheet: boolean) => (
    <NovelcrafterRightPane
      storyId={validStoryId}
      isOneShotUi={storyFormat === "one_shot" && chapters.length === 1}
      historyCards={historyCards}
      historyRevealNonce={historyRevealNonce}
      activeChapter={activeChapter}
      chapters={chapters}
      storyBible={storyBible}
      previousChapterSummaries={previousChapterSummaries}
      isStreamingHistory={isStreaming}
      hasActiveSelection={hasActiveSelection}
      isLoadLocked={isLoadLocked}
      onAppendToChapter={onAppendToChapter}
      onReplaceSelection={onReplaceSelection}
      onApplyToBible={onApplyToBible}
      onDeleteCard={onDeleteCard}
      onClearAllCards={onClearAllCards}
      isInSheet={isInSheet}
      workshopMessages={workshopMessages}
      isWorkshopStreaming={workshop.isStreaming}
      workshopStreamingText={workshop.streamingText}
      workshopStreamingThinking={workshop.streamingThinking}
      onSendWorkshopMessage={workshop.sendMessage}
      onStopWorkshopStream={workshop.stopStream}
      onClearWorkshopMessages={onClearWorkshopMessages}
      onDeleteWorkshopMessage={onDeleteWorkshopMessage}
      onReplaceWorkshopMessages={onReplaceWorkshopMessages}
      onUpsertCodexEntry={onUpsertCodexEntry}
      onPushToBeats={handlePushWorkshopToBeats}
      onInsertToDraft={handleInsertWorkshopToDraft}
      onOpenLiveBrainstorm={voiceBridge.openLiveBrainstorm}
      composer={
        <NovelcrafterAiComposer
          isStreaming={isStreaming}
          hasActiveSelection={hasActiveSelection}
          selectedText={selection?.text}
          selectionRange={
            selection ? { from: selection.pmFrom, to: selection.pmTo, text: selection.text } : null
          }
          selectedModel={selectedModel}
          allowedModelIds={allowedModelIds}
          routing={routing}
          gems={gems}
          personas={personas}
          onTriggerStream={onTriggerStream}
          onStopStream={onStopStream}
          onOpenAiSettings={() => {
            if (isInSheet) onClosePane("history");
            onOpenAiSettings();
          }}
        />
      }
    />
  );

  const renderDrawer = (pane: "navigator" | "history") => {
    const isNav = pane === "navigator";
    return (
      <Sheet
        open={!controls.focusMode && (isNav ? showLeftPane : showRightPane)}
        onOpenChange={(open) => (open ? onOpenPane(pane) : onClosePane(pane))}
      >
        <SheetContent
          side={isNav ? "left" : "responsive"}
          size={isNav ? undefined : "full"}
          className="p-0 flex flex-col overflow-hidden"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>
              {t(isNav ? "novelcrafterChaptersTab" : "novelcrafterHistoryTitle")}
            </SheetTitle>
            <SheetDescription>
              {t(isNav ? "novelcrafterNavigatorSheetDesc" : "novelcrafterHistorySheetDesc")}
            </SheetDescription>
          </SheetHeader>
          {isNav ? renderNavigator(true) : renderHistory(true)}
        </SheetContent>
      </Sheet>
    );
  };

  const handleSelectChapterAndScrollMatch = (
    chapterId: string,
    matchIndex: number,
    query: string,
    opts: SearchOptions
  ) => {
    if (scrollRafIdRef.current !== null) {
      cancelAnimationFrame(scrollRafIdRef.current);
      scrollRafIdRef.current = null;
    }
    if (scrollTimerRef.current !== null) {
      clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = null;
    }
    if (chapterId !== activeChapter.id) {
      editor.editorHandleRef.current?.flushPendingChanges();
      onSelectChapter(chapterId);
      scrollRafIdRef.current = requestAnimationFrame(() => {
        scrollRafIdRef.current = null;
        scrollTimerRef.current = setTimeout(() => {
          scrollTimerRef.current = null;
          editor.editorHandleRef.current?.scrollToSearchMatchIndex(query, matchIndex, opts);
        }, 50);
      });
      return;
    }
    editor.editorHandleRef.current?.scrollToSearchMatchIndex(query, matchIndex, opts);
  };

  return (
    <>
      {!controls.focusMode && (
        <div className="hidden md:block shrink-0">
          <ChapterAiToolbar
            {...editor.toolbarProps}
            chapters={chapters}
            onSelectChapter={onSelectChapter}
            onBatchSummarizeMissing={(ids) => void batchSummarizer.summarizeMissing(ids)}
            isBatchSummarizing={batchSummarizer.isRunning}
            batchSummarizeProgress={batchSummarizer.progress}
            onStopBatchSummarize={batchSummarizer.stop}
            onStopStream={onStopStream}
            onOpenQuickCheck={onOpenQuickCheck}
            utilityControls={utilityControls}
          />
        </div>
      )}

      {!controls.focusMode && (
        <NovelcrafterMobileUtilityBar
          {...utilityControls}
          disabled={isStreaming || Boolean(isLoadLocked)}
        />
      )}

      {!controls.focusMode && (
        <NovelcrafterMobileBeatBar
          beats={sceneBeats}
          onToggleBeats={() => editor.setBeatsOpen(!editor.beatsOpen)}
        />
      )}

      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {!controls.focusMode &&
          (isLeftInline ? showLeftPane && renderNavigator(false) : renderDrawer("navigator"))}

        <ChapterEditorWorkspace
          chapter={activeChapter}
          chapters={chapters}
          controller={editor}
          feedbackPane={feedbackPane}
          onUpdateChapter={onUpdateChapter}
          onBatchUpdateChapters={onBatchUpdateChapters}
          onSelectChapterAndScrollMatch={handleSelectChapterAndScrollMatch}
          snapshotsModalOpen={snapshotsModalOpen}
          onCloseSnapshotsModal={() => setSnapshotsModalOpen(false)}
          onCreateSnapshot={onCreateSnapshot}
          onRestoreSnapshot={onRestoreSnapshot}
          onDeleteSnapshot={onDeleteSnapshot}
          selection={selection}
          onSelectionChange={onSelectionChange}
          typography={typography}
          onActiveFormatsChange={controls.setActiveFormats}
          onLocalWordCountChange={controls.setLiveWordCount}
          wordCount={wordCount}
          goals={goals}
          inlineDiff={inlineDiff}
          externalSyncRevision={controls.externalSyncRevision}
          onBumpExternalSyncRevision={controls.bumpExternalSyncRevision}
          findReplaceOpen={controls.findReplaceOpen}
          findReplaceShowReplace={controls.findReplaceShowReplace}
          onToggleFindReplaceRow={controls.toggleReplaceRow}
          onCloseFindReplace={controls.closeFindReplace}
          searchMatches={controls.searchMatches}
          onChangeSearchMatches={controls.setSearchMatches}
          saveChapterScrollTop={controls.saveChapterScrollTop}
          getSavedChapterScrollTop={controls.getSavedChapterScrollTop}
          isStreaming={isStreaming}
          isDirectStreamingToChapter={isDirectStreamingToChapter}
          isLoadLocked={isLoadLocked}
          onTriggerStream={onTriggerStream}
          onStopStream={onStopStream}
          storyBible={storyBible}
          validStoryId={validStoryId}
          selectedModel={selectedModel}
          allowedModelIds={allowedModelIds}
          routing={routing}
          previousChapterProseTail={previousChapterProseTail}
          previousChapterSummaries={previousChapterSummaries}
          ensureStoryConversation={ensureStoryConversation}
          onApplyWizardBlueprint={onApplyWizardBlueprint}
          onJumpToBibleSection={onJumpToBibleSection}
          feedbackMode={feedbackMode}
          focusMode={controls.focusMode}
          onExitFocusMode={() => controls.setFocusMode(false)}
        />

        {!controls.focusMode &&
          (isRightInline ? showRightPane && renderHistory(false) : renderDrawer("history"))}
      </div>

      {!controls.focusMode && (
        <NovelcrafterMobileAiDock
          isStreaming={isStreaming}
          historyCount={historyCards.length}
          onRunAutoWrite={() => {
            if (isStreaming || isLoadLocked) return;
            void onTriggerStream({
              feature: "write",
              writeMode: "auto",
              inlineTarget: { kind: "write" },
              subLabel: t("novelcrafterWriteAuto"),
            });
          }}
          onStopStream={onStopStream}
          onRunRewriteSelection={() =>
            editor.handleRunRewrite("rephrase", t("novelcrafterRewriteRephrase"))
          }
          onRunBrainstorm={() => {
            onOpenPane("history");
            editor.toolbarProps.onRunBrainstorm(
              "plot_twists",
              t("novelcrafterMobileBrainstormAria")
            );
          }}
          onOpenHistoryDrawer={() => onOpenPane("history")}
          onOpenAiSheet={() => setMobileAiSheetOpen(true)}
        />
      )}

      <NovelcrafterMobileAiSheet
        open={mobileAiSheetOpen}
        onOpenChange={setMobileAiSheetOpen}
        isStreaming={isStreaming || Boolean(isLoadLocked)}
        selection={selection}
        selectedModel={selectedModel}
        allowedModelIds={allowedModelIds}
        routing={routing}
        gems={gems}
        personas={personas}
        openFeedbackCount={editor.openFeedbackCount}
        chapters={chapters}
        onSelectChapter={onSelectChapter}
        onTriggerStream={onTriggerStream}
        onStopStream={onStopStream}
        onRunFirstDraft={editor.toolbarProps.onRunFirstDraft}
        onRunWrite={editor.toolbarProps.onRunWrite}
        onRunFeedback={editor.toolbarProps.onRunFeedback}
        onRunBrainstorm={editor.toolbarProps.onRunBrainstorm}
        onToggleFeedbackGutter={editor.toolbarProps.onToggleFeedbackGutter}
        onOpenQuickCheck={onOpenQuickCheck}
        onOpenAiSettings={onOpenAiSettings}
      />

      {voiceBridge.liveBrainstormOpen && (
        <Suspense fallback={null}>
          <VikiniLiveOverlay
            open={voiceBridge.liveBrainstormOpen}
            onOpenChange={voiceBridge.handleLiveOpenChange}
            contextType="novelcrafter_workshop"
            conversationId={validStoryId}
            workshopContext={voiceBridge.workshopContext}
            onOpenSettings={onOpenAiSettings}
            onSaveTranscript={voiceBridge.handleSaveWorkshopTranscript}
          />
        </Suspense>
      )}
    </>
  );
}
