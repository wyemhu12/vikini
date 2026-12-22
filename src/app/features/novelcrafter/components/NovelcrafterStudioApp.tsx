// /app/features/novelcrafter/components/NovelcrafterStudioApp.tsx
"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import {
  getEffectiveCodexEntries,
  parseAiTextIntoCodexEntries,
} from "@/lib/features/novelcrafter/codexMigration";
import { countChapterWords } from "@/lib/features/novelcrafter/draftReconciler";
import { buildCrossChapterSelection } from "@/lib/features/novelcrafter/crossChapterFeedback";
import { subscribePromptStudioWindowSync } from "@/lib/features/novelcrafter/promptStudioStore";
import type { EditorSelectionRange } from "@/lib/features/novelcrafter/tiptapPosMap";
import type { NovelcrafterBibleTarget } from "@/lib/features/novelcrafter/types";
import { useCommandPaletteStore } from "@/lib/store/commandPaletteStore";
import { useByokStore } from "@/lib/store/byokStore";
import { useLayoutStore } from "@/lib/store/layoutStore";
import { useAllowedModels } from "../../chat/components/hooks/useAllowedModels";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { useTheme } from "../../chat/hooks/useTheme";
import { getShellPaddingClass } from "../../layout/utils/shellNav";
import Sidebar from "../../sidebar/components/Sidebar";
import { useChapterEditorController } from "../hooks/useChapterEditorController";
import { useDirectStreamBridge } from "../hooks/useDirectStreamBridge";
import { useDockedPanes } from "../hooks/useDockedPanes";
import { useInlineAiDiff } from "../hooks/useInlineAiDiff";
import { useNovelcrafterModelGuard } from "../hooks/useNovelcrafterModelGuard";
import { useNovelcrafterStory } from "../hooks/useNovelcrafterStory";
import { useNovelcrafterStream } from "../hooks/useNovelcrafterStream";
import { useStudioLayout } from "../hooks/useStudioLayout";
import { useStudioWorkspaceControls } from "../hooks/useStudioWorkspaceControls";
import { useWritingGoalsAndSprint } from "../hooks/useWritingGoalsAndSprint";
import {
  exportManuscriptWithToast,
  importStoryBackupWithConfirm,
} from "../utils/exportManuscriptAction";
import {
  hasActiveOverlayInDom,
  resolveStudioEscapeAction,
  resolveStudioGlobalShortcut,
} from "../utils/novelcrafterKeyboard";
import type { TriggerNovelcrafterStreamParams } from "../utils/novelcrafterStreamTypes";
import NovelcrafterAiSettingsWorkspace from "./NovelcrafterAiSettingsWorkspace";
import type { NovelcrafterBibleSectionId } from "./NovelcrafterLeftNavigator";
import NovelcrafterModalsHost from "./NovelcrafterModalsHost";
import { NovelcrafterTooltipProvider } from "./NovelcrafterActionTooltip";
import NovelcrafterTopBar from "./NovelcrafterTopBar";
import NovelcrafterViewPanel from "./NovelcrafterViewPanel";
import {
  NovelcrafterViewTabs,
  useNovelcrafterViewIds,
  type NovelcrafterView,
} from "./NovelcrafterViewTabs";
import NovelcrafterWriteStage from "./NovelcrafterWriteStage";
import StudioLoadingSkeleton from "./StudioLoadingSkeleton";

export default function NovelcrafterStudioApp() {
  const { data: session, status } = useSession();
  const isAuthed = status === "authenticated";
  useTheme();
  const { t, language } = useLanguage();
  const layout = useStudioLayout();
  const isMobileLayout = layout.viewportWidth < 768;
  const panes = useDockedPanes(layout.config);
  const appRootRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    appRootRef.current?.style.setProperty("--nc-kb-offset", `${layout.keyboardOffsetPx}px`);
  }, [layout.keyboardOffsetPx]);

  useEffect(() => subscribePromptStudioWindowSync(), []);

  const {
    allowedModelIds,
    loading: modelsLoading,
    isResolved: modelsResolved,
  } = useAllowedModels(isAuthed);
  const beforeFlushRef = useRef<(() => void) | null>(null);
  const story = useNovelcrafterStory(isAuthed, beforeFlushRef);
  const { handleSelectModel } = useNovelcrafterModelGuard({
    selectedModel: story.storyState.selectedModel,
    setSelectedModel: story.setSelectedModel,
    isLoadingState: story.isLoadingState,
    allowedModelIds,
    modelsLoading,
    modelsResolved,
    t,
  });

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const sidebarCollapsed = useLayoutStore((s) => s.panelCollapsedBySection.novelcrafter);
  const togglePanel = useLayoutStore((s) => s.togglePanel);
  const openPalette = useCommandPaletteStore((s) => s.open);
  const router = useRouter();
  const [view, setView] = useState<NovelcrafterView>("write");
  const viewIds = useNovelcrafterViewIds();
  const [aiSettingsTab, setAiSettingsTab] = useState<null | "defaults" | "studio">(null);
  const [quickCheckOpen, setQuickCheckOpen] = useState(false);
  const [historyRevealNonce, setHistoryRevealNonce] = useState(0);
  const [activeBibleSection, setActiveBibleSection] =
    useState<NovelcrafterBibleSectionId>("braindump");
  const [bibleJumpRequest, setBibleJumpRequest] = useState<{
    section: NovelcrafterBibleSectionId;
    entityId?: string | null;
    nonce: number;
  } | null>(null);
  const [renamingStoryId, setRenamingStoryId] = useState<string | null>(null);
  const [renameStoryTitle, setRenameStoryTitle] = useState("");
  const [selection, setSelection] = useState<EditorSelectionRange | null>(null);
  const isLoadLocked = Boolean(story.validStoryId && story.loadErrorStoryId === story.validStoryId);

  // Controls declared BEFORE stream & bridge so getFreshChapterProse flushes cleanly with zero TOCTOU.
  const controls = useStudioWorkspaceControls(story.activeChapter.id);
  beforeFlushRef.current = () => {
    controls.getFreshChapterProse();
  };

  const committedChapterWords = useMemo(
    () => countChapterWords(story.activeChapter?.content || ""),
    [story.activeChapter?.content]
  );
  const chapterWordCount = controls.liveWordCount ?? committedChapterWords;
  const storyWordCount = useMemo(
    () =>
      story.storyState.chapters.reduce(
        (sum, ch) =>
          sum +
          (ch.id === story.activeChapter.id ? chapterWordCount : countChapterWords(ch.content)),
        0
      ),
    [chapterWordCount, story.activeChapter.id, story.storyState.chapters]
  );

  const goals = useWritingGoalsAndSprint({
    storyId: story.validStoryId || "draft",
    chapterId: story.activeChapter.id,
    chapterWordCount,
    storyWordCount,
  });
  const { recordWordsDelta } = goals;
  const prevCommittedWordsRef = useRef({
    chId: story.activeChapter.id,
    words: committedChapterWords,
  });
  useEffect(() => {
    const prev = prevCommittedWordsRef.current;
    if (prev.chId === story.activeChapter.id && committedChapterWords > prev.words) {
      recordWordsDelta(committedChapterWords - prev.words);
    }
    prevCommittedWordsRef.current = { chId: story.activeChapter.id, words: committedChapterWords };
  }, [committedChapterWords, recordWordsDelta, story.activeChapter.id]);

  const triggerStreamRef = useRef<
    ((params: TriggerNovelcrafterStreamParams) => Promise<void>) | null
  >(null);
  const stopStreamRef = useRef<(() => void) | null>(null);
  const isEditorMounted =
    view === "write" && aiSettingsTab === null && !story.isLoadingState && !isLoadLocked;
  const inlineDiff = useInlineAiDiff({
    storyId: story.validStoryId || "draft",
    activeChapterId: story.activeChapter.id,
    isEditorMounted,
    getEditor: () => controls.editorHandleRef.current?.getEditor() ?? null,
    onMarkSyncedMarkdown: (nextMd) => controls.editorHandleRef.current?.markSyncedMarkdown(nextMd),
    onCommitMarkdown: (chId, nextMd, added) => {
      story.updateChapter(chId, { content: nextMd });
      if (added > 0) goals.recordWordsDelta(added);
    },
    onTriggerStream: (params) => triggerStreamRef.current?.(params) ?? Promise.resolve(),
    onStopStream: () => stopStreamRef.current?.(),
  });

  const {
    isDirectStreamingToChapter,
    handleStreamStarted,
    handleStreamTokenChunk,
    handleStreamTerminated,
  } = useDirectStreamBridge({
    selectedConversationId: story.validStoryId,
    latestStateRef: story.latestStateRef,
    applyDirectStoryState: story.applyDirectStoryState,
    updateChapterFeedbackItems: story.updateChapterFeedbackItems,
    inlineDiffHandlers: {
      isEditorActive: () =>
        view === "write" && Boolean(controls.editorHandleRef.current?.getEditor()),
      startDiffSession: inlineDiff.startDiffSession,
      appendStreamFullContent: inlineDiff.appendStreamFullContent,
      finishStreamSession: inlineDiff.finishStreamSession,
    },
  });

  const chapterIdsOrder = useMemo(
    () => story.storyState.chapters.map((c) => c.id),
    [story.storyState.chapters]
  );

  const stream = useNovelcrafterStream({
    selectedConversationId: story.validStoryId,
    ensureStoryConversation: () => story.ensureActiveStory(),
    selectedModel: story.storyState.selectedModel,
    allowedModelIds,
    routing: story.storyState.routing,
    storyBible: story.storyState.storyBible,
    activeChapterId: story.activeChapter.id,
    chapterIdsOrder,
    chapterTitle: story.activeChapter.title,
    chapterScenes: story.activeChapter.scenes,
    chapterExtraInstructions: story.activeChapter.extraInstructions,
    chapterSummary: story.activeChapter.summary ?? "",
    chapterProse: story.activeChapter.content,
    getFreshChapterProse: () =>
      controls.getFreshChapterProse() ??
      story.latestStateRef.current.state.chapters.find((c) => c.id === story.activeChapter.id)
        ?.content ??
      story.activeChapter.content,
    previousChapterProseTail: story.previousChapterProseTail,
    previousChapterSummaries: story.previousChapterSummaries,
    streamCutoffWarning: t("novelcrafterStreamCutoffWarning"),
    createStoryFailedMessage: t("novelcrafterStreamFailed"),
    streamGenericErrorMessage: t("novelcrafterStreamFailed"),
    onStreamStarted: handleStreamStarted,
    onStreamTokenChunk: handleStreamTokenChunk,
    onStreamTerminated: handleStreamTerminated,
    onCardCompleted: story.prependHistoryCard,
  });

  triggerStreamRef.current = stream.triggerStream;
  stopStreamRef.current = stream.stopStream;

  const feedbackPane = useMemo(
    () => ({
      isOpen: !controls.focusMode && panes.isOpen("feedback"),
      open: () => {
        controls.setFocusMode(false);
        panes.open("feedback");
      },
      close: () => panes.close("feedback"),
      toggle: () => {
        controls.setFocusMode(false);
        panes.toggle("feedback");
      },
    }),
    [controls, panes]
  );

  const openHistoryPane = useCallback(() => {
    controls.setFocusMode(false);
    panes.open("history");
    setHistoryRevealNonce((n) => n + 1);
  }, [controls, panes]);

  const handleSelectChapter = useCallback(
    (chapterId: string) => {
      controls.getFreshChapterProse();
      setSelection(null);
      story.selectChapter(chapterId);
    },
    [controls, story]
  );

  // Defense-in-depth: never let a stale text selection leak across chapter switches.
  useEffect(() => {
    setSelection(null);
  }, [story.activeChapter.id]);

  const handleOpenQuickCheck = useCallback(() => {
    controls.getFreshChapterProse();
    setQuickCheckOpen(true);
  }, [controls]);

  const editor = useChapterEditorController({
    chapter: story.activeChapter,
    selection,
    onSelectionChange: setSelection,
    isStreaming: stream.isStreaming,
    isLoadLocked,
    onTriggerStream: stream.triggerStream,
    onUpdateChapter: story.updateChapter,
    onUpdateFeedbackItems: story.updateChapterFeedbackItems,
    feedbackPane,
    feedbackMode: layout.feedbackMode,
    onOpenHistoryPane: openHistoryPane,
    editorHandleRef: controls.editorHandleRef,
    beatsContext: {
      storyId: story.validStoryId,
      isStateSettled: story.isStateSettled,
      promotedDraftStoryId: story.promotedDraftStoryId,
      disableAutoOpen: isMobileLayout,
    },
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (aiSettingsTab !== null) return;
      const shortcut = resolveStudioGlobalShortcut(e);
      if (shortcut && view === "write") {
        e.preventDefault();
        if (shortcut === "toggle_focus_mode") controls.toggleFocusMode();
        else if (shortcut === "open_find") controls.openFindReplace(false);
        else if (shortcut === "open_replace") controls.openFindReplace(true);
        return;
      }
      if (e.key !== "Escape") return;
      const action = resolveStudioEscapeAction({
        key: e.key,
        defaultPrevented: e.defaultPrevented,
        isStreaming: stream.isStreaming,
        hasInlineDiff: inlineDiff.isInlineReviewPending,
        hasOpenOverlay: hasActiveOverlayInDom(),
        isFindReplaceOpen: controls.findReplaceOpen,
        isFocusMode: controls.focusMode && view === "write",
        hasOpenDrawer:
          mobileSidebarOpen ||
          (layout.navigatorMode === "drawer" && panes.isOpen("navigator")) ||
          (layout.historyMode === "drawer" && panes.isOpen("history")),
      });
      if (action === "discard_inline_diff") {
        e.preventDefault();
        inlineDiff.discard();
      } else if (action === "close_find_replace") {
        e.preventDefault();
        controls.closeFindReplace();
      } else if (action === "exit_focus_mode") {
        e.preventDefault();
        controls.setFocusMode(false);
      } else if (action === "close_drawer") {
        e.preventDefault();
        if (mobileSidebarOpen) setMobileSidebarOpen(false);
        else {
          panes.close("navigator");
          panes.close("history");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    aiSettingsTab,
    controls,
    inlineDiff,
    layout.historyMode,
    layout.navigatorMode,
    mobileSidebarOpen,
    panes,
    stream.isStreaming,
    view,
  ]);

  const previewSource = useMemo(() => {
    const crossSel = buildCrossChapterSelection({
      chapters: story.storyState.chapters,
      scope: "all",
      rangeStart: 1,
      rangeEnd: story.storyState.chapters.length,
    });
    return {
      storyBible: story.storyState.storyBible,
      activeChapterId: story.activeChapter.id,
      chapterIdsOrder,
      chapter: {
        title: story.activeChapter.title,
        content: story.activeChapter.content,
        scenes: story.activeChapter.scenes,
        summary: story.activeChapter.summary ?? "",
        extraInstructions: story.activeChapter.extraInstructions ?? "",
      },
      previousChapterProseTail: story.previousChapterProseTail,
      previousChapterSummaries: story.previousChapterSummaries,
      crossChapterSummaries:
        crossSel.summarizedItems.length >= 2 ? crossSel.summarizedItems : undefined,
    };
  }, [
    chapterIdsOrder,
    story.storyState.storyBible,
    story.storyState.chapters,
    story.activeChapter,
    story.previousChapterProseTail,
    story.previousChapterSummaries,
  ]);

  const masterGem = useMemo(
    () => story.gems.find((g) => g.id === story.storyState.routing.masterGemId) || null,
    [story.gems, story.storyState.routing.masterGemId]
  );
  const masterPersona = useMemo(
    () => story.personas.find((p) => p.id === story.storyState.routing.masterPersonaId) || null,
    [story.personas, story.storyState.routing.masterPersonaId]
  );

  const handleAppendToChapter = useCallback(
    (text: string) => {
      const cleanCurrent = story.activeChapter.content.replace(/\s+$/, "");
      const cleanText = text
        .trim()
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n");
      if (!cleanText) return;
      story.updateChapter(story.activeChapter.id, {
        content: cleanCurrent.length > 0 ? `${cleanCurrent}\n\n${cleanText}` : cleanText,
      });
    },
    [story]
  );

  const handleReplaceSelection = useCallback(
    (text: string) => {
      const cleanText = text
        .trim()
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n");
      if (!selection) return handleAppendToChapter(cleanText);
      const replaced =
        controls.editorHandleRef.current?.replaceSelectionInEditor(cleanText, selection) ?? false;
      if (!replaced) {
        const current = story.activeChapter.content;
        story.updateChapter(story.activeChapter.id, {
          content: current.slice(0, selection.start) + cleanText + current.slice(selection.end),
        });
      }
      setSelection(null);
    },
    [controls.editorHandleRef, handleAppendToChapter, selection, story]
  );

  const handleApplyToBible = useCallback(
    (target: NovelcrafterBibleTarget, text: string) => {
      if (target === "scenes") {
        story.updateChapter(story.activeChapter.id, { scenes: text });
      } else if (target === "chapter_summary") {
        story.updateChapter(story.activeChapter.id, { summary: text });
      } else if (target === "draft") {
        handleAppendToChapter(text);
      } else if (target === "characters" || target === "worldbuilding") {
        const merged = parseAiTextIntoCodexEntries(
          target,
          text,
          getEffectiveCodexEntries(story.storyState.storyBible)
        );
        story.updateStoryBible({
          codexEntries: merged,
          codexMigrated: true,
          characterCards: [],
          worldElements: [],
          characters: "",
          worldbuilding: "",
        });
      } else {
        story.updateStoryBible({ [target]: text });
      }
    },
    [handleAppendToChapter, story]
  );

  const jumpToBibleSection = useCallback(
    (sec: NovelcrafterBibleSectionId, entityId?: string) => {
      controls.setFocusMode(false);
      setActiveBibleSection(sec);
      setView("bible");
      setBibleJumpRequest({ section: sec, entityId: entityId ?? null, nonce: Date.now() });
      if (layout.navigatorMode === "drawer") panes.close("navigator");
    },
    [controls, layout.navigatorMode, panes]
  );

  useEffect(() => {
    if (status === "unauthenticated") void signIn();
  }, [status]);

  if (status === "loading") return <StudioLoadingSkeleton variant="full" />;
  if (!isAuthed) return null;

  const currentTitle = story.currentStory?.title || t("novelcrafterDefaultStoryTitle");
  const isFocusActive = controls.focusMode && view === "write";
  const isLeftInline = layout.navigatorMode === "inline" && !isFocusActive;
  const isRightInline = layout.historyMode === "inline" && !isFocusActive;
  const showLeftPane = !isFocusActive && panes.isOpen("navigator");
  const showRightPane = !isFocusActive && panes.isOpen("history");
  const toggleTopPane = (pane: "navigator" | "history") => {
    controls.setFocusMode(false);
    if (view === "write") return panes.toggle(pane);
    setView("write");
    panes.open(pane);
  };
  const returnToWrite = (opts?: { clearSelection?: boolean; openBeats?: boolean }) => {
    if (opts?.clearSelection) setSelection(null);
    if (opts?.openBeats) editor.setBeatsOpen(true);
    setView("write");
  };

  return (
    <NovelcrafterTooltipProvider delayDuration={150}>
      <div
        ref={appRootRef}
        className="h-dvh w-full text-(--text) overflow-hidden relative font-sans bg-(--bg) flex"
      >
        <a
          href="#nc-manuscript"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-(--z-banner) focus:px-3 focus:py-1.5 focus:rounded-lg focus:bg-(--accent) focus:text-(--on-accent) focus:text-xs focus:font-semibold"
        >
          {t("skipToMainContent")}
        </a>
        {aiSettingsTab === null && <h1 className="sr-only">{t("novelcrafterStudio")}</h1>}
        {!isFocusActive && (
          <Sidebar
            conversations={story.stories}
            selectedConversationId={story.validStoryId}
            onSelectConversation={(id) => {
              controls.getFreshChapterProse();
              story.setSelectedConversationId(id);
              setMobileSidebarOpen(false);
            }}
            onNewChat={() => router.push("/")}
            sectionActionLabel={t("novelcrafterNewStory")}
            onSectionAction={() => {
              controls.getFreshChapterProse();
              void story.handleCreateStory();
            }}
            conversationsLabel={t("yourStories")}
            onDeleteConversation={(id) => void story.handleDeleteStory(id)}
            onRenameChat={(id) => {
              const f = story.stories.find((s) => s.id === id);
              setRenamingStoryId(id);
              setRenameStoryTitle(f?.title || "");
            }}
            onLogout={() => {
              useByokStore.getState().reset();
              void signOut({ callbackUrl: "/auth/signin" });
            }}
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => togglePanel("novelcrafter")}
            onOpenCommandPalette={openPalette}
            session={session}
            isCreatingChat={story.creatingConversation}
          />
        )}

        <div
          className={`flex-1 h-full flex flex-col min-w-0 relative z-10 transition-[padding] duration-300 ${isFocusActive ? "" : getShellPaddingClass(sidebarCollapsed)} pr-[var(--sar,0px)]`}
        >
          <div className="flex-1 min-h-0 flex flex-col pt-[var(--sat,0px)] pl-[var(--sal,0px)] md:p-0">
            {aiSettingsTab !== null ? (
              <NovelcrafterAiSettingsWorkspace
                storyTitle={currentTitle}
                selectedModel={story.storyState.selectedModel}
                allowedModelIds={allowedModelIds}
                routing={story.storyState.routing}
                gems={story.gems}
                personas={story.personas}
                onUpdateRouting={story.updateRouting}
                onUpdateFeaturePersonaSlot={story.updateFeaturePersonaSlot}
                onUpdateFeatureModelSlot={story.updateFeatureModelSlot}
                initialTab={aiSettingsTab}
                onClose={() => setAiSettingsTab(null)}
                previewSource={previewSource}
                testRunContext={{
                  conversationId: story.validStoryId,
                  ensureStoryConversation: story.ensureActiveStory,
                  selectedModel: story.storyState.selectedModel,
                  allowedModelIds,
                  routing: story.storyState.routing,
                  storyBible: story.storyState.storyBible,
                  activeChapter: story.activeChapter,
                  chapters: story.storyState.chapters,
                  previousChapterProseTail: story.previousChapterProseTail,
                  previousChapterSummaries: story.previousChapterSummaries,
                }}
              />
            ) : (
              <>
                {!isFocusActive && (
                  <NovelcrafterTopBar
                    storyTitle={currentTitle}
                    viewTabs={
                      <NovelcrafterViewTabs
                        value={view}
                        onChange={(nextView) => {
                          controls.getFreshChapterProse();
                          setView(nextView);
                        }}
                        ids={viewIds}
                      />
                    }
                    onRenameTitle={(newTitle) =>
                      story.validStoryId &&
                      void story.handleRenameStory(story.validStoryId, newTitle)
                    }
                    selectedModel={story.storyState.selectedModel}
                    onSelectModel={handleSelectModel}
                    allowedModelIds={allowedModelIds}
                    masterGem={masterGem}
                    masterPersona={masterPersona}
                    saveStatus={story.saveStatus}
                    chapterWordCount={chapterWordCount}
                    historyCount={story.storyState.historyCards.length}
                    onRetrySave={() => void story.saveNow({ isManual: true })}
                    onOpenRoutingModal={() => {
                      controls.getFreshChapterProse();
                      setAiSettingsTab("defaults");
                    }}
                    onOpenPromptStudio={() => {
                      controls.getFreshChapterProse();
                      setAiSettingsTab("studio");
                    }}
                    onOpenQuickCheck={handleOpenQuickCheck}
                    onExportManuscript={(options) => {
                      controls.getFreshChapterProse();
                      void exportManuscriptWithToast({
                        storyTitle: currentTitle,
                        storyState: story.latestStateRef.current.state,
                        options,
                        language,
                        t,
                      });
                    }}
                    onImportBackupFile={(file) =>
                      void importStoryBackupWithConfirm({
                        file,
                        allowedModelIds,
                        fallbackModelId: story.storyState.selectedModel,
                        onApplyImportedState: async (next) => {
                          inlineDiff.discard();
                          controls.editorHandleRef.current?.discardPendingChanges();
                          story.applyDirectStoryState(next, {
                            skipSave: true,
                            dirtyScope: { kind: "full" },
                          });
                          controls.bumpExternalSyncRevision();
                          await story.saveNow({
                            isManual: true,
                            allowDestructive: true,
                            scope: { kind: "full" },
                            skipBeforeFlush: true,
                          });
                        },
                        onRenameTitle: (title) =>
                          story.validStoryId
                            ? story.handleRenameStory(story.validStoryId, title)
                            : undefined,
                        t,
                      })
                    }
                    isMobileLayout={isMobileLayout}
                    onOpenSidebar={() => setMobileSidebarOpen(true)}
                    showLeftPane={view === "write" && showLeftPane}
                    onToggleLeftPane={() => toggleTopPane("navigator")}
                    showRightPane={view === "write" && showRightPane}
                    onToggleRightPane={() => toggleTopPane("history")}
                    renamingStoryId={renamingStoryId}
                    renameStoryTitle={renameStoryTitle}
                    onChangeRenameStoryTitle={setRenameStoryTitle}
                    onCloseRenameStoryModal={() => setRenamingStoryId(null)}
                    onConfirmRenameStory={() => {
                      if (!renamingStoryId || !renameStoryTitle.trim()) return;
                      void story.handleRenameStory(renamingStoryId, renameStoryTitle.trim());
                      setRenamingStoryId(null);
                    }}
                  />
                )}

                {isLoadLocked && (
                  <div
                    role="alert"
                    className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-(--danger)/30 bg-(--danger)/10 px-4 py-2 text-xs text-(--danger)"
                  >
                    <span className="inline-flex items-center gap-2 font-medium">
                      <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
                      {t("novelcrafterLoadStoryFailed")}
                    </span>
                    <button
                      type="button"
                      onClick={story.retryLoadStory}
                      className="rounded-lg border border-(--danger)/40 bg-(--surface) px-3 py-1 text-xs font-semibold text-(--danger) hover:bg-(--danger)/15 transition-colors"
                    >
                      {t("novelcrafterRetryLoad")}
                    </button>
                  </div>
                )}

                {story.isLoadingState ? (
                  <StudioLoadingSkeleton variant="workspace" />
                ) : (
                  <NovelcrafterViewPanel
                    view={view}
                    ids={viewIds}
                    story={story}
                    bibleNav={{ section: activeBibleSection, jump: bibleJumpRequest }}
                    isStreaming={stream.isStreaming}
                    isLoadLocked={isLoadLocked}
                    onTriggerStream={stream.triggerStream}
                    onStopStream={stream.stopStream}
                    onReturnToWrite={returnToWrite}
                  >
                    <NovelcrafterWriteStage
                      storyId={story.validStoryId || "draft"}
                      chapters={story.storyState.chapters}
                      activeChapter={story.activeChapter}
                      storyBible={story.storyState.storyBible}
                      activeBibleSection={activeBibleSection}
                      onJumpToBibleSection={jumpToBibleSection}
                      onSelectChapter={handleSelectChapter}
                      onAddChapter={story.addChapter}
                      onUpdateChapter={story.updateChapter}
                      onBatchUpdateChapters={story.batchUpdateChaptersContent}
                      onDeleteChapter={(chapterId) => void story.deleteChapter(chapterId)}
                      onReorderChapters={story.reorderChapters}
                      onCreateSnapshot={story.createSnapshotForChapter}
                      onRestoreSnapshot={story.restoreChapterSnapshot}
                      onDeleteSnapshot={story.deleteChapterSnapshot}
                      editor={editor}
                      controls={controls}
                      goals={goals}
                      inlineDiff={inlineDiff}
                      wordCount={chapterWordCount}
                      feedbackPane={feedbackPane}
                      feedbackMode={layout.feedbackMode}
                      selection={selection}
                      onSelectionChange={setSelection}
                      isLeftInline={isLeftInline}
                      isRightInline={isRightInline}
                      showLeftPane={showLeftPane}
                      showRightPane={showRightPane}
                      onOpenPane={(pane) => {
                        controls.setFocusMode(false);
                        panes.open(pane);
                      }}
                      onClosePane={(pane) => panes.close(pane)}
                      historyRevealNonce={historyRevealNonce}
                      historyCards={story.storyState.historyCards}
                      isStreaming={stream.isStreaming}
                      isDirectStreamingToChapter={isDirectStreamingToChapter}
                      isLoadLocked={isLoadLocked}
                      onTriggerStream={stream.triggerStream}
                      onStopStream={stream.stopStream}
                      onAppendToChapter={handleAppendToChapter}
                      onReplaceSelection={handleReplaceSelection}
                      onApplyToBible={handleApplyToBible}
                      onDeleteCard={story.deleteHistoryCard}
                      onClearAllCards={() => void story.clearHistoryCards()}
                      selectedModel={story.storyState.selectedModel}
                      allowedModelIds={allowedModelIds}
                      routing={story.storyState.routing}
                      gems={story.gems}
                      personas={story.personas}
                      onOpenAiSettings={() => {
                        controls.getFreshChapterProse();
                        setAiSettingsTab("defaults");
                      }}
                      onOpenQuickCheck={handleOpenQuickCheck}
                      validStoryId={story.validStoryId}
                      ensureStoryConversation={story.ensureActiveStory}
                      latestStateRef={story.latestStateRef}
                      previousChapterSummaries={story.previousChapterSummaries}
                      workshopMessages={story.storyState.workshopMessages ?? []}
                      onAppendWorkshopMessage={story.appendWorkshopMessage}
                      onClearWorkshopMessages={() => void story.clearWorkshopMessages()}
                      onUpsertCodexEntry={story.upsertCodexEntry}
                    />
                  </NovelcrafterViewPanel>
                )}
              </>
            )}
          </div>
        </div>

        <NovelcrafterModalsHost
          destructivePrompt={story.destructivePrompt}
          onConfirmDestructiveSave={() => void story.confirmDestructiveSave()}
          onReloadAfterDestructiveRejection={() => void story.reloadAfterDestructiveRejection()}
          conflictPrompt={story.conflictPrompt}
          isResolvingConflict={story.isResolvingConflict}
          onConflictKeepLocal={() => void story.confirmConflictKeepLocal()}
          onConflictSnapshotThenLoadServer={() =>
            void story.confirmConflictSnapshotThenLoadServer()
          }
          onConflictLoadServer={() => void story.confirmConflictLoadServer()}
          quickCheckOpen={quickCheckOpen}
          onQuickCheckOpenChange={setQuickCheckOpen}
          selectedConversationId={story.validStoryId}
          ensureStoryConversation={() => story.ensureActiveStory()}
          activeChapter={story.activeChapter}
          chapters={story.storyState.chapters}
          storyBible={story.storyState.storyBible}
          selectedModel={story.storyState.selectedModel}
          allowedModelIds={allowedModelIds}
          getFreshChapterProse={() =>
            controls.getFreshChapterProse() ??
            story.latestStateRef.current.state.chapters.find((c) => c.id === story.activeChapter.id)
              ?.content ??
            story.activeChapter.content
          }
          onSelectChapter={handleSelectChapter}
          isFeedbackDisabled={stream.isStreaming || isLoadLocked}
          onReturnToWrite={returnToWrite}
          onRunFeedback={editor.toolbarProps.onRunFeedback}
        />
      </div>
    </NovelcrafterTooltipProvider>
  );
}
