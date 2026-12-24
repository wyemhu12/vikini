// /app/features/novelcrafter/hooks/useChapterEditorController.ts
"use client";

import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { EditorSelectionRange } from "@/lib/features/novelcrafter/tiptapPosMap";
import type {
  NovelcrafterChapter,
  NovelcrafterFeedbackItem,
} from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import type { ActiveChapterToolMenu } from "../components/ChapterAiToolMenus";
import type { ManuscriptEditorHandle } from "../components/ChapterManuscriptEditor";
import type { ChapterSelectionQuickEditProps } from "../components/ChapterSelectionToolbar";
import {
  createChapterFeedbackActions,
  createChapterStreamActions,
} from "../utils/chapterEditorActions";
import { useBeatsAutoOpen, type BeatsStoryContext } from "./useBeatsAutoOpen";
import type { TriggerNovelcrafterStreamParams } from "./useNovelcrafterStream";

export interface FeedbackPaneControl {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
}

export interface UseChapterEditorControllerOptions {
  chapter: NovelcrafterChapter | null | undefined;
  selection: EditorSelectionRange | null;
  onSelectionChange: (sel: EditorSelectionRange | null) => void;
  isStreaming: boolean;
  isLoadLocked?: boolean;
  onTriggerStream: (params: TriggerNovelcrafterStreamParams) => Promise<void>;
  onUpdateChapter: (chapterId: string, patch: Partial<NovelcrafterChapter>) => void;
  onUpdateFeedbackItems: (
    chapterId: string,
    updater: (items: NovelcrafterFeedbackItem[]) => NovelcrafterFeedbackItem[],
    immediate?: boolean
  ) => void;
  feedbackPane: FeedbackPaneControl;
  feedbackMode?: "inline" | "bottom-sheet";
  beatsContext?: BeatsStoryContext;
  onOpenHistoryPane?: () => void;
  editorHandleRef?: MutableRefObject<ManuscriptEditorHandle | null>;
}

export function useChapterEditorController({
  chapter,
  selection,
  isStreaming,
  isLoadLocked = false,
  onTriggerStream,
  onUpdateChapter,
  onUpdateFeedbackItems,
  feedbackPane,
  feedbackMode = "inline",
  beatsContext,
  onOpenHistoryPane,
  editorHandleRef: externalEditorHandleRef,
}: UseChapterEditorControllerOptions) {
  const { t } = useLanguage();
  const internalEditorHandleRef = useRef<ManuscriptEditorHandle | null>(null);
  const editorHandleRef = externalEditorHandleRef ?? internalEditorHandleRef;
  const chapterId = chapter?.id ?? "";
  const chapterContent = chapter?.content ?? "";

  const beats = useBeatsAutoOpen({
    storyId: null,
    isStateSettled: true,
    promotedDraftStoryId: null,
    ...beatsContext,
    chapterId,
    chapterContent,
    isStreaming,
  });
  const [activeMenu, setActiveMenu] = useState<ActiveChapterToolMenu>(null);
  const [activeFeedbackId, setActiveFeedbackId] = useState<string | null>(null);
  const [quickEditOpen, setQuickEditOpen] = useState(false);
  const [quickEditPrompt, setQuickEditPrompt] = useState("");

  useEffect(() => {
    setActiveFeedbackId(null);
    setQuickEditOpen(false);
    setQuickEditPrompt("");
  }, [chapterId]);

  const feedbackItems = useMemo(() => chapter?.feedbackItems ?? [], [chapter?.feedbackItems]);
  const openFeedbackCount = useMemo(
    () => feedbackItems.filter((item) => item.status === "open").length,
    [feedbackItems]
  );

  const prevOpenCountRef = useRef(openFeedbackCount);
  const prevChapterIdRef = useRef(chapterId);
  useEffect(() => {
    if (prevChapterIdRef.current !== chapterId) {
      // Reset baseline on chapter switch so pre-existing open feedback never pops the mobile sheet automatically.
      prevChapterIdRef.current = chapterId;
      prevOpenCountRef.current = openFeedbackCount;
      return;
    }
    const isDesktop = typeof window === "undefined" || window.innerWidth >= 768;
    if (isDesktop && openFeedbackCount > prevOpenCountRef.current && openFeedbackCount > 0) {
      feedbackPane.open();
    }
    prevOpenCountRef.current = openFeedbackCount;
  }, [chapterId, openFeedbackCount, feedbackPane]);

  const activeFeedbackItem = useMemo(
    () => feedbackItems.find((item) => item.id === activeFeedbackId) || null,
    [feedbackItems, activeFeedbackId]
  );

  const feedbackActions = useMemo(
    () =>
      createChapterFeedbackActions({
        chapter,
        selection,
        isStreaming,
        isLoadLocked,
        editorHandleRef,
        feedbackPane,
        feedbackMode,
        activeFeedbackId,
        setActiveFeedbackId,
        onUpdateChapter,
        onUpdateFeedbackItems,
        onTriggerStream,
        t,
      }),
    [
      activeFeedbackId,
      chapter,
      editorHandleRef,
      feedbackMode,
      feedbackPane,
      isLoadLocked,
      isStreaming,
      onTriggerStream,
      onUpdateChapter,
      onUpdateFeedbackItems,
      selection,
      t,
    ]
  );

  const streamActions = useMemo(
    () =>
      createChapterStreamActions({
        selection,
        chapterContent,
        isStreaming,
        isLoadLocked,
        feedbackPane,
        setActiveMenu,
        setQuickEditOpen,
        setQuickEditPrompt,
        onOpenHistoryPane,
        onTriggerStream,
        t,
      }),
    [
      chapterContent,
      feedbackPane,
      isLoadLocked,
      isStreaming,
      onOpenHistoryPane,
      onTriggerStream,
      selection,
      t,
    ]
  );

  const quickEdit: ChapterSelectionQuickEditProps = {
    open: quickEditOpen,
    prompt: quickEditPrompt,
    onToggle: () => {
      if (!selection?.text.trim()) {
        return toast.info(t("novelcrafterSelectTextHint"));
      }
      setQuickEditOpen((prev) => !prev);
    },
    onChangePrompt: setQuickEditPrompt,
    onSubmit: () =>
      streamActions.handleRunRewrite("custom", t("novelcrafterQuickEditBtn"), quickEditPrompt),
  };

  return {
    editorHandleRef,
    beatsOpen: beats.beatsOpen,
    setBeatsOpen: beats.setBeatsOpen,
    noteChapterEdit: beats.lockCurrent,
    activeFeedbackId,
    setActiveFeedbackId,
    activeFeedbackItem,
    feedbackItems,
    openFeedbackCount,
    quickEdit,
    ...feedbackActions,
    handleRunFirstDraft: streamActions.handleRunFirstDraft,
    handleRunRewrite: streamActions.handleRunRewrite,
    handleRunExpand: streamActions.handleRunExpand,
    handleRunLineFeedback: (label: string) =>
      streamActions.handleRunFeedback({ mode: "line_editing", subLabel: label }),
    toolbarProps: {
      activeMenu,
      onSelectMenu: setActiveMenu,
      isStreaming: isStreaming || Boolean(isLoadLocked),
      selectedCharCount: selection?.text.length ?? 0,
      beatsOpen: beats.beatsOpen,
      onToggleBeats: () => beats.setBeatsOpen((p) => !p),
      openFeedbackCount,
      showFeedbackGutter: feedbackPane.isOpen,
      onToggleFeedbackGutter: feedbackPane.toggle,
      onRunFirstDraft: streamActions.handleRunFirstDraft,
      onRunWrite: streamActions.handleRunWrite,
      onRunFeedback: streamActions.handleRunFeedback,
      onRunBrainstorm: streamActions.handleRunBrainstorm,
    },
  };
}

export type ChapterEditorController = ReturnType<typeof useChapterEditorController>;
