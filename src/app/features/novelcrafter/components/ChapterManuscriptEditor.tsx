// /app/features/novelcrafter/components/ChapterManuscriptEditor.tsx
"use client";

import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { EditorContent, type Editor } from "@tiptap/react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { SearchOptions } from "@/lib/features/novelcrafter/findReplaceEngine";
import type { CodexMentionEntityKind } from "@/lib/features/novelcrafter/codexMatcher";
import type { ManuscriptTypography } from "@/lib/features/novelcrafter/manuscriptTypography";
import type { SearchDecorationMatch } from "@/lib/features/novelcrafter/tiptapDecorationsPlugin";
import type { ManuscriptFormat } from "@/lib/features/novelcrafter/tiptapMarkdown";
import type { EditorSelectionRange } from "@/lib/features/novelcrafter/tiptapPosMap";
import type {
  NovelcrafterDescribeSense,
  NovelcrafterFeedbackItem,
  NovelcrafterRewriteMode,
  StoryBible,
} from "@/lib/features/novelcrafter/types";
import { cn } from "@/lib/utils/cn";
import type { useInlineAiDiff } from "../hooks/useInlineAiDiff";
import { useSelectionBubblePosition } from "../hooks/useSelectionBubblePosition";
import {
  useTiptapManuscriptEditor,
  type ActiveManuscriptFormats,
} from "../hooks/useTiptapManuscriptEditor";
import type { TriggerNovelcrafterStreamParams } from "../utils/novelcrafterStreamTypes";
import { MANUSCRIPT_SHEET_CLASS } from "../utils/manuscriptSheetClasses";
import ChapterSelectionToolbar, {
  type ChapterSelectionQuickEditProps,
} from "./ChapterSelectionToolbar";
import CodexEntityPreview from "./CodexEntityPreview";
import EditorSlashMenu from "./EditorSlashMenu";
import InlineAiDiffBar from "./InlineAiDiffBar";
import { SceneBeatNodeContext } from "./SceneBeatNodeView";

export interface ManuscriptEditorHandle {
  applyFormat: (fmt: ManuscriptFormat) => void;
  focusRange: (start: number, end: number) => void;
  scrollToFeedback: (feedbackId: string) => boolean;
  replaceSelectionInEditor: (
    nextText: string,
    selectionRange?: EditorSelectionRange | null
  ) => boolean;
  replaceQuoteInEditor: (quote: string, suggestion: string) => boolean;
  insertBeatBlock: (atPos?: number, initialPrompt?: string) => string | null;
  flushPendingChanges: () => string;
  markSyncedMarkdown: (markdown: string) => void;
  discardPendingChanges: () => void;
  getPlainTextForSearch: () => string;
  scrollToSearchMatch: (start: number, end: number) => void;
  scrollToSearchMatchIndex: (query: string, matchIdx: number, searchOpts: SearchOptions) => boolean;
  replaceSearchMatchInEditor: (
    query: string,
    replacement: string,
    matchIdx: number,
    searchOpts: SearchOptions
  ) => boolean;
  replaceAllInEditor: (query: string, replacement: string, searchOpts: SearchOptions) => number;
  getActiveFormats: () => ActiveManuscriptFormats;
  getEditor: () => Editor | null;
  beginDictationAnchor: () => { from: number; to: number } | null;
  applyDictationText: (
    anchor: { from: number; to: number },
    prevLen: number,
    nextText: string,
    commit: boolean
  ) => number;
}

export interface ChapterManuscriptEditorProps {
  chapterId: string;
  content: string;
  externalSyncRevision?: number;
  readOnly: boolean;
  typography: ManuscriptTypography;
  feedbackItems: readonly NovelcrafterFeedbackItem[];
  activeFeedbackId: string | null;
  storyBible: StoryBible;
  selection: EditorSelectionRange | null;
  searchMatches?: readonly SearchDecorationMatch[];
  onChangeContent: (nextContent: string) => void;
  onLocalWordCountChange?: (words: number) => void;
  onSelectionChange: (selection: EditorSelectionRange | null) => void;
  onActiveFormatsChange?: (formats: ActiveManuscriptFormats) => void;
  onFeedbackMarkClick: (feedbackId: string) => void;
  onOpenCodexEntity: (kind: CodexMentionEntityKind, entityId: string) => void;
  onTriggerStream?: (params: TriggerNovelcrafterStreamParams) => Promise<void>;
  onStopStream?: () => void;
  inlineDiff?: ReturnType<typeof useInlineAiDiff>;
  bubble: {
    disabled: boolean;
    onRewrite: (mode: NovelcrafterRewriteMode, label: string) => void;
    onDescribe: (senses: NovelcrafterDescribeSense[] | undefined, label: string) => void;
    onExpand: (label: string) => void;
    onFeedback: (label: string) => void;
    quickEdit: ChapterSelectionQuickEditProps;
  };
  placeholder?: string;
  ariaLabel: string;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  feedbackMode?: "inline" | "bottom-sheet";
  /** Direct ref prop compatible with next/dynamic({ ssr: false }) wrappers (D4-F03). */
  editorRef?: React.Ref<ManuscriptEditorHandle>;
}

interface ActiveCodexPreviewState {
  entityId: string;
  entityKind: CodexMentionEntityKind;
  top: number;
  left: number;
}

const FONT_FAMILY_CLASS: Record<ManuscriptTypography["fontFamily"], string> = {
  serif: "font-serif",
  sans: "font-sans",
  mono: "font-mono",
};

const FONT_SIZE_CLASS: Record<ManuscriptTypography["fontSize"], string> = {
  sm: "text-base",
  md: "text-[1.0625rem]",
  lg: "text-[1.1875rem]",
  xl: "text-[1.3125rem]",
};

const LINE_HEIGHT_CLASS: Record<ManuscriptTypography["lineHeight"], string> = {
  compact: "leading-[1.6]",
  normal: "leading-[1.8]",
  relaxed: "leading-[2.0]",
};

function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

const ChapterManuscriptEditor = forwardRef<ManuscriptEditorHandle, ChapterManuscriptEditorProps>(
  function ChapterManuscriptEditor(
    {
      chapterId,
      content,
      externalSyncRevision = 0,
      readOnly,
      typography,
      feedbackItems,
      activeFeedbackId,
      storyBible,
      selection,
      searchMatches,
      onChangeContent,
      onLocalWordCountChange,
      onSelectionChange,
      onActiveFormatsChange,
      onFeedbackMarkClick,
      onOpenCodexEntity,
      onTriggerStream,
      onStopStream,
      inlineDiff,
      bubble,
      placeholder = "",
      ariaLabel,
      scrollContainerRef,
      feedbackMode = "inline",
      editorRef,
    },
    ref
  ) {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const codexAnchorRef = useRef<HTMLButtonElement | null>(null);
    const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [activeCodexPreview, setActiveCodexPreview] = useState<ActiveCodexPreviewState | null>(
      null
    );

    const api = useTiptapManuscriptEditor({
      chapterId,
      content,
      externalSyncRevision,
      readOnly: readOnly || Boolean(inlineDiff?.isInlineReviewPending),
      placeholder,
      ariaLabel,
      feedbackItems,
      activeFeedbackId,
      storyBible,
      typewriterScroll: typography.typewriterScroll,
      activeParagraphFocus: typography.activeParagraphFocus,
      searchMatches,
      inlineDiff: inlineDiff?.inlineDiffDecorationSpec ?? null,
      scrollContainerRef,
      onChangeContent,
      onLocalWordCountChange,
      onSelectionChange,
      onToggleQuickEdit: bubble.quickEdit.onToggle,
      onActiveFormatsChange,
    });

    useLayoutEffect(() => {
      const anchor = codexAnchorRef.current;
      if (!anchor || !activeCodexPreview) return;
      anchor.style.setProperty("--nc-codex-top", `${activeCodexPreview.top}px`);
      anchor.style.setProperty("--nc-codex-left", `${activeCodexPreview.left}px`);
    }, [activeCodexPreview]);

    useEffect(() => {
      return () => {
        if (hoverTimerRef.current !== null) {
          clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = null;
        }
      };
    }, []);

    const showBubble =
      Boolean(selection?.text.trim()) && !readOnly && !inlineDiff?.isInlineReviewPending;
    const isDockedBubble = feedbackMode === "bottom-sheet";
    const floatingBubble = useSelectionBubblePosition({
      enabled: showBubble && !isDockedBubble,
      getSelectionRect: () => {
        const wrapper = wrapperRef.current;
        const docSel = window.getSelection();
        if (wrapper && docSel && docSel.rangeCount > 0 && wrapper.contains(docSel.anchorNode)) {
          const rect = docSel.getRangeAt(0).getBoundingClientRect();
          if (rect.width > 0 || rect.height > 0) return rect;
        }
        return null;
      },
      getBoundaryRect: () =>
        scrollContainerRef?.current?.getBoundingClientRect() ??
        findScrollParent(wrapperRef.current)?.getBoundingClientRect() ??
        null,
      bubbleWidth: 440,
      bubbleHeight: bubble.quickEdit.open ? 88 : 44,
      updateKey: `${selection?.start ?? -1}:${selection?.end ?? -1}:${bubble.quickEdit.open}`,
    });

    useImperativeHandle(
      editorRef ?? ref,
      () => ({
        applyFormat: api.applyFormat,
        focusRange: api.focusRange,
        scrollToFeedback: api.scrollToFeedback,
        replaceSelectionInEditor: api.replaceSelectionInEditor,
        replaceQuoteInEditor: api.replaceQuoteInEditor,
        insertBeatBlock: api.insertBeatBlock,
        flushPendingChanges: api.flushPendingChanges,
        markSyncedMarkdown: api.markSyncedMarkdown,
        discardPendingChanges: api.discardPendingChanges,
        getPlainTextForSearch: api.getPlainTextForSearch,
        scrollToSearchMatch: api.scrollToSearchMatch,
        scrollToSearchMatchIndex: api.scrollToSearchMatchIndex,
        replaceSearchMatchInEditor: api.replaceSearchMatchInEditor,
        replaceAllInEditor: api.replaceAllInEditor,
        getActiveFormats: () => api.activeFormats,
        getEditor: () => api.editor,
        beginDictationAnchor: api.beginDictationAnchor,
        applyDictationText: api.applyDictationText,
      }),
      [api]
    );

    const VALID_CODEX_KINDS = new Set<string>([
      "character",
      "location",
      "faction",
      "item",
      "lore",
      "subplot",
      "world",
    ]);

    const openCodexForSpan = (codexEl: HTMLElement) => {
      const entityId = codexEl.dataset.codexId;
      const rawKind = codexEl.dataset.codexKind ?? codexEl.dataset.codexType;
      const wrapper = wrapperRef.current;
      if (!entityId || !rawKind || !VALID_CODEX_KINDS.has(rawKind) || !wrapper) return;
      const spanRect = codexEl.getBoundingClientRect();
      const wrapRect = wrapper.getBoundingClientRect();
      setActiveCodexPreview({
        entityId,
        entityKind: rawKind as CodexMentionEntityKind,
        top: Math.max(0, spanRect.bottom - wrapRect.top),
        left: Math.max(0, spanRect.left - wrapRect.left),
      });
    };

    const sceneBeatCallbacks = useMemo(
      () => ({
        isStreaming: readOnly,
        onGenerateBeat: ({
          beatId,
          prompt,
          insertAfterPos,
        }: {
          beatId: string;
          prompt: string;
          insertAfterPos: number;
        }) => {
          if (readOnly || !onTriggerStream) return;
          const flushed = api.flushPendingChanges();
          void onTriggerStream({
            feature: "write",
            writeMode: "guided",
            keyDetails: prompt,
            customInstruction: prompt,
            chapterProseOverride: flushed,
            inlineTarget: { kind: "beat", beatId, insertAtPos: insertAfterPos },
            subLabel: ariaLabel,
          });
        },
      }),
      [api, ariaLabel, onTriggerStream, readOnly]
    );

    const bubbleProps = {
      disabled: bubble.disabled,
      onRewrite: bubble.onRewrite,
      onDescribe: bubble.onDescribe,
      onExpand: bubble.onExpand,
      onFeedback: bubble.onFeedback,
      quickEdit: bubble.quickEdit,
    };

    return (
      <div ref={wrapperRef} className={cn("relative", MANUSCRIPT_SHEET_CLASS)}>
        {showBubble &&
          !isDockedBubble &&
          floatingBubble &&
          createPortal(
            <ChapterSelectionToolbar placement={floatingBubble} {...bubbleProps} />,
            document.body
          )}

        <EditorSlashMenu
          slashState={api.slashState}
          anchorCoords={api.slashCoords}
          selectedIndex={api.slashSelectedIndex}
          onSelectCommand={api.executeSlashCommand}
          onHoverIndex={api.setSlashSelectedIndex}
        />

        <Popover
          open={Boolean(activeCodexPreview)}
          onOpenChange={(open) => {
            if (!open) setActiveCodexPreview(null);
          }}
        >
          <PopoverTrigger asChild>
            <button
              ref={codexAnchorRef}
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              className="pointer-events-none absolute top-(--nc-codex-top) left-(--nc-codex-left) w-1 h-1 opacity-0"
            />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[min(320px,calc(100vw-2rem))] p-3.5">
            {activeCodexPreview && (
              <CodexEntityPreview
                entityId={activeCodexPreview.entityId}
                entityKind={activeCodexPreview.entityKind}
                storyBible={storyBible}
                onOpenInBible={(kind, entityId) => {
                  setActiveCodexPreview(null);
                  onOpenCodexEntity(kind, entityId);
                }}
              />
            )}
          </PopoverContent>
        </Popover>

        <div
          data-nc-manuscript="true"
          className={cn(
            "tracking-[-0.005em] antialiased text-(--text)",
            FONT_FAMILY_CLASS[typography.fontFamily],
            FONT_SIZE_CLASS[typography.fontSize],
            LINE_HEIGHT_CLASS[typography.lineHeight],
            typography.paragraphIndent && "nc-manuscript-indent"
          )}
          onClick={(e) => {
            const target = e.target instanceof HTMLElement ? e.target : null;
            if (!target) return;
            const fbEl = target.closest<HTMLElement>("[data-feedback-id]");
            if (fbEl?.dataset.feedbackId) {
              onFeedbackMarkClick(fbEl.dataset.feedbackId);
              return;
            }
            const codexEl = target.closest<HTMLElement>("[data-codex-id]");
            if (codexEl) openCodexForSpan(codexEl);
          }}
          onMouseMove={(e) => {
            if (hoverTimerRef.current !== null) clearTimeout(hoverTimerRef.current);
            const target = e.target instanceof HTMLElement ? e.target : null;
            const codexEl = target?.closest<HTMLElement>("[data-codex-id]");
            if (!codexEl) return;
            if (
              typeof window !== "undefined" &&
              typeof window.matchMedia === "function" &&
              !window.matchMedia("(pointer: fine)").matches
            ) {
              return;
            }
            hoverTimerRef.current = setTimeout(() => {
              hoverTimerRef.current = null;
              openCodexForSpan(codexEl);
            }, 300);
          }}
          onMouseLeave={() => {
            if (hoverTimerRef.current !== null) {
              clearTimeout(hoverTimerRef.current);
              hoverTimerRef.current = null;
            }
          }}
        >
          <SceneBeatNodeContext.Provider value={sceneBeatCallbacks}>
            <EditorContent editor={api.editor} />
          </SceneBeatNodeContext.Provider>
        </div>

        {showBubble && isDockedBubble && (
          <ChapterSelectionToolbar placement="docked-bottom" {...bubbleProps} />
        )}

        {inlineDiff?.diffState && (
          <InlineAiDiffBar
            diffState={inlineDiff.diffState}
            onAccept={inlineDiff.accept}
            onDiscard={inlineDiff.discard}
            onRetry={inlineDiff.retry}
            onStopStream={onStopStream}
          />
        )}
      </div>
    );
  }
);

export default ChapterManuscriptEditor;
