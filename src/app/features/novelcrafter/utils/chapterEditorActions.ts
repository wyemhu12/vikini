// /app/features/novelcrafter/utils/chapterEditorActions.ts
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import {
  applyFeedbackSuggestionToText,
  buildFeedbackReplyInstruction,
} from "@/lib/features/novelcrafter/feedbackParser";
import type { EditorSelectionRange } from "@/lib/features/novelcrafter/tiptapPosMap";
import type { CrossChapterSummaryItem } from "@/lib/features/novelcrafter/streamSchemas";
import type {
  NovelcrafterBrainstormCategory,
  NovelcrafterChapter,
  NovelcrafterDescribeSense,
  NovelcrafterDevelopmentalCriterion,
  NovelcrafterExpandMode,
  NovelcrafterFeedbackItem,
  NovelcrafterFeedbackMode,
  NovelcrafterRewriteMode,
  NovelcrafterToneShift,
  NovelcrafterWriteMode,
} from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import type { TranslationKey } from "@/lib/utils/translations";
import type { ActiveChapterToolMenu } from "../components/ChapterAiToolMenus";
import type { ManuscriptEditorHandle } from "../components/ChapterManuscriptEditor";
import type { TriggerNovelcrafterStreamParams } from "../hooks/useNovelcrafterStream";

type TranslateFn = (key: TranslationKey) => string;

export interface ChapterFeedbackPane {
  open: () => void;
  close: () => void;
}

export interface ChapterFeedbackActionDeps {
  chapter: NovelcrafterChapter | null | undefined;
  selection: EditorSelectionRange | null;
  isStreaming: boolean;
  isLoadLocked: boolean;
  editorHandleRef: MutableRefObject<ManuscriptEditorHandle | null>;
  feedbackPane: ChapterFeedbackPane;
  feedbackMode: "inline" | "bottom-sheet";
  activeFeedbackId: string | null;
  setActiveFeedbackId: Dispatch<SetStateAction<string | null>>;
  onUpdateChapter: (chapterId: string, patch: Partial<NovelcrafterChapter>) => void;
  onUpdateFeedbackItems: (
    chapterId: string,
    updater: (items: NovelcrafterFeedbackItem[]) => NovelcrafterFeedbackItem[],
    immediate?: boolean
  ) => void;
  onTriggerStream: (params: TriggerNovelcrafterStreamParams) => Promise<void>;
  t: TranslateFn;
}

export function createChapterFeedbackActions(deps: ChapterFeedbackActionDeps) {
  const {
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
  } = deps;

  return {
    selectFeedbackById: (id: string) => {
      setActiveFeedbackId(id);
      feedbackPane.open();
      if (editorHandleRef.current?.scrollToFeedback(id) === false) {
        toast.info(t("novelcrafterQuoteModifiedBadge"));
      }
    },

    jumpToFeedbackQuote: (item: NovelcrafterFeedbackItem) => {
      setActiveFeedbackId(item.id);
      if (feedbackMode === "bottom-sheet") {
        feedbackPane.close();
      }
      if (!item.quote) {
        return;
      }
      if (editorHandleRef.current?.scrollToFeedback(item.id) === false) {
        toast.info(t("novelcrafterQuoteModifiedBadge"));
      }
    },

    handleAcceptSuggestion: (item: NovelcrafterFeedbackItem) => {
      if (!chapter) {
        return;
      }
      const replaced =
        editorHandleRef.current?.replaceQuoteInEditor(item.quote, item.suggestion) ?? false;
      if (replaced) {
        onUpdateFeedbackItems(
          chapter.id,
          (items) => items.map((f) => (f.id === item.id ? { ...f, status: "resolved" } : f)),
          true
        );
        return toast.success(t("novelcrafterCardAppliedToast"));
      }
      const result = applyFeedbackSuggestionToText(chapter.content, item.quote, item.suggestion);
      if (!result.applied) {
        return toast.info(t("novelcrafterQuoteModifiedBadge"));
      }
      onUpdateChapter(chapter.id, {
        content: result.updatedContent,
        feedbackItems: (chapter.feedbackItems ?? []).map((f) =>
          f.id === item.id ? { ...f, status: "resolved" } : f
        ),
      });
      toast.success(t("novelcrafterCardAppliedToast"));
    },

    handleDismissFeedback: (itemId: string) => {
      if (!chapter) {
        return;
      }
      onUpdateFeedbackItems(
        chapter.id,
        (items) => items.map((f) => (f.id === itemId ? { ...f, status: "resolved" } : f)),
        true
      );
      if (activeFeedbackId === itemId) {
        setActiveFeedbackId(null);
      }
    },

    handleRateFeedback: (itemId: string, rating?: "up" | "down") => {
      if (!chapter) {
        return;
      }
      onUpdateFeedbackItems(
        chapter.id,
        (items) =>
          items.map((f) => {
            if (f.id !== itemId) return f;
            if (rating === undefined) {
              const rest = { ...f };
              delete rest.rating;
              return rest;
            }
            return { ...f, rating };
          }),
        true
      );
    },

    handleReplyFeedback: (item: NovelcrafterFeedbackItem, replyText: string) => {
      if (!chapter || isStreaming || isLoadLocked) {
        return;
      }
      const { instruction, reply } = buildFeedbackReplyInstruction(item.comment, replyText);
      onUpdateFeedbackItems(
        chapter.id,
        (items) => items.map((f) => (f.id === item.id ? { ...f, userReply: reply } : f)),
        true
      );
      void onTriggerStream({
        feature: "feedback",
        feedbackMode: "custom",
        selectedText: item.quote || selection?.text || "",
        customInstruction: instruction,
        subLabel: `${t("novelcrafterSlotFeedback")} · ${item.category}`,
        replyToFeedbackId: item.id,
      });
    },

    handleResolveAllFeedback: () =>
      chapter &&
      onUpdateFeedbackItems(
        chapter.id,
        (items) => items.map((f) => ({ ...f, status: "resolved" })),
        true
      ),

    handleClearAllFeedback: () => chapter && onUpdateFeedbackItems(chapter.id, () => [], true),
  };
}

export interface ChapterStreamActionDeps {
  selection: EditorSelectionRange | null;
  chapterContent: string;
  isStreaming: boolean;
  isLoadLocked: boolean;
  feedbackPane: { open: () => void };
  setActiveMenu: Dispatch<SetStateAction<ActiveChapterToolMenu>>;
  setQuickEditOpen: Dispatch<SetStateAction<boolean>>;
  setQuickEditPrompt: Dispatch<SetStateAction<string>>;
  onOpenHistoryPane?: () => void;
  onTriggerStream: (params: TriggerNovelcrafterStreamParams) => Promise<void>;
  t: TranslateFn;
}

export function createChapterStreamActions(deps: ChapterStreamActionDeps) {
  const {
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
  } = deps;

  const requireSelectionText = (): string | null => {
    const selected = selection?.text?.trim() || "";
    if (!selected) {
      toast.info(t("novelcrafterSelectTextHint"));
    }
    return selected || null;
  };

  return {
    handleRunFirstDraft: () => {
      if (isStreaming || isLoadLocked) {
        return;
      }
      void onTriggerStream({
        feature: "bible",
        bibleTarget: "draft",
        actionMode: "generate",
        inlineTarget: { kind: "write" },
        subLabel: t("novelcrafterFirstDraftCtaBtn"),
      });
    },

    handleRunWrite: (p: {
      mode: NovelcrafterWriteMode;
      toneShift?: NovelcrafterToneShift;
      writeLengthWords?: number;
      keyDetails?: string;
      customInstruction?: string;
      subLabel: string;
    }) => {
      if (isStreaming || isLoadLocked) {
        return;
      }
      if (p.mode === "openings_3") {
        onOpenHistoryPane?.();
      }
      void onTriggerStream({
        feature: "write",
        writeMode: p.mode,
        ...(p.mode !== "openings_3" ? { inlineTarget: { kind: "write" } } : {}),
        ...p,
      });
      setActiveMenu(null);
    },

    handleRunRewrite: (
      mode: NovelcrafterRewriteMode,
      label: string,
      customInstruction?: string
    ) => {
      if (isStreaming || isLoadLocked) {
        return;
      }
      const selected = requireSelectionText();
      if (!selected) {
        return;
      }
      onOpenHistoryPane?.();
      void onTriggerStream({
        feature: "rewrite",
        rewriteMode: mode,
        selectedText: selected,
        customInstruction: customInstruction?.trim() || "",
        inlineTarget: {
          kind: "rewrite",
          ...(selection
            ? {
                selectionRange: {
                  from: selection.pmFrom,
                  to: selection.pmTo,
                  text: selection.text,
                },
              }
            : {}),
        },
        subLabel: label,
      });
      setActiveMenu(null);
      setQuickEditOpen(false);
      setQuickEditPrompt("");
    },

    handleRunFeedback: (p: {
      mode: NovelcrafterFeedbackMode;
      criteria?: NovelcrafterDevelopmentalCriterion[];
      crossChapterSummaries?: CrossChapterSummaryItem[];
      customInstruction?: string;
      subLabel: string;
      ignoreSelection?: boolean;
      chapterProseOverride?: string;
    }) => {
      if (isStreaming || isLoadLocked) {
        return;
      }
      if (p.mode === "cross_chapter") {
        if (!p.crossChapterSummaries || p.crossChapterSummaries.length < 2) {
          return toast.info(t("novelcrafterCrossChapterMinSummaryWarning"));
        }
        onOpenHistoryPane?.();
        void onTriggerStream({
          feature: "feedback",
          feedbackMode: "cross_chapter",
          crossChapterSummaries: p.crossChapterSummaries,
          selectedText: "",
          customInstruction: p.customInstruction,
          subLabel: p.subLabel,
        });
        setActiveMenu(null);
        return;
      }
      const effectiveProse = p.chapterProseOverride ?? chapterContent;
      const effectiveSelected = p.ignoreSelection ? "" : selection?.text?.trim() || "";
      if (!effectiveProse.trim() && !effectiveSelected) {
        return toast.info(t("novelcrafterSelectTextHint"));
      }
      feedbackPane.open();
      void onTriggerStream({
        feature: "feedback",
        feedbackMode: p.mode,
        feedbackCriteria: p.criteria,
        selectedText: effectiveSelected,
        ...(p.chapterProseOverride !== undefined
          ? { chapterProseOverride: p.chapterProseOverride }
          : {}),
        customInstruction: p.customInstruction,
        subLabel: p.subLabel,
      });
      setActiveMenu(null);
    },

    handleRunExpand: (
      mode: NovelcrafterExpandMode,
      label: string,
      senses?: NovelcrafterDescribeSense[]
    ) => {
      if (isStreaming || isLoadLocked) {
        return;
      }
      const selected = requireSelectionText();
      if (!selected) {
        return;
      }
      onOpenHistoryPane?.();
      void onTriggerStream({
        feature: "expand",
        expandMode: mode,
        describeSenses: senses,
        selectedText: selected,
        subLabel: label,
      });
      setActiveMenu(null);
    },

    handleRunBrainstorm: (
      category: NovelcrafterBrainstormCategory,
      label: string,
      topic?: string
    ) => {
      if (isStreaming || isLoadLocked) {
        return;
      }
      onOpenHistoryPane?.();
      void onTriggerStream({
        feature: "brainstorm",
        brainstormCategory: category,
        customInstruction: topic?.trim() || "",
        subLabel: label,
      });
      setActiveMenu(null);
    },
  };
}
