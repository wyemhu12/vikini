// /app/features/novelcrafter/hooks/useTiptapManuscriptEditor.ts
"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Extension } from "@tiptap/core";
import Placeholder from "@tiptap/extension-placeholder";
import { useEditor, useEditorState, ReactNodeViewRenderer, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { countChapterWords } from "@/lib/features/novelcrafter/draftReconciler";
import {
  findCodexMentionRanges,
  type CodexMentionRange,
} from "@/lib/features/novelcrafter/codexMatcher";
import { findQuoteRangeInText } from "@/lib/features/novelcrafter/feedbackParser";
import {
  findMatchesInText,
  type SearchOptions,
} from "@/lib/features/novelcrafter/findReplaceEngine";
import { computeQuoteScrollTop } from "@/lib/features/novelcrafter/quoteScrollPositioning";
import {
  buildTiptapDecorationsInput,
  createNovelcrafterDecorationsPlugin,
  NC_DECORATIONS_PLUGIN_KEY,
  type InlineDiffDecorationSpec,
  type SearchDecorationMatch,
  type TiptapDecorationsInput,
} from "@/lib/features/novelcrafter/tiptapDecorationsPlugin";
import {
  markdownToPlainText,
  markdownToTiptapDoc,
  tiptapDocToMarkdown,
  type ManuscriptFormat,
  type TiptapJsonDoc,
} from "@/lib/features/novelcrafter/tiptapMarkdown";
import {
  buildProseMirrorTextIndex,
  mapPmRangeToText,
  mapTextRangeToPm,
  replaceAllPmMatches,
  replacePmQuoteText,
  replacePmSearchMatch,
  replacePmSelectionText,
  type EditorSelectionRange,
} from "@/lib/features/novelcrafter/tiptapPosMap";
import { createSceneBeatNodeExtension } from "@/lib/features/novelcrafter/tiptapSceneBeatNode";
import {
  createTiptapSlashPlugin,
  filterSlashCommands,
  type SlashCommandId,
  type SlashMenuState,
} from "@/lib/features/novelcrafter/tiptapSlashPlugin";
import type { NovelcrafterFeedbackItem, StoryBible } from "@/lib/features/novelcrafter/types";
import SceneBeatNodeView from "../components/SceneBeatNodeView";

export interface ActiveManuscriptFormats {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  h1: boolean;
  h2: boolean;
  blockquote: boolean;
  ul: boolean;
  ol: boolean;
}

export interface UseTiptapManuscriptEditorOptions {
  chapterId: string;
  content: string;
  externalSyncRevision?: number;
  readOnly: boolean;
  placeholder?: string;
  feedbackItems: readonly NovelcrafterFeedbackItem[];
  activeFeedbackId: string | null;
  storyBible: StoryBible;
  typewriterScroll?: boolean;
  activeParagraphFocus?: boolean;
  searchMatches?: readonly SearchDecorationMatch[];
  inlineDiff?: InlineDiffDecorationSpec | null;
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  onChangeContent: (nextContent: string) => void;
  onLocalWordCountChange?: (words: number) => void;
  onSelectionChange: (selection: EditorSelectionRange | null) => void;
  onToggleQuickEdit?: () => void;
  onActiveFormatsChange?: (formats: ActiveManuscriptFormats) => void;
}

function hasLiveView(ed: Editor | null): ed is Editor {
  if (!ed || ed.isDestroyed) return false;
  try {
    return Boolean(ed.view && !ed.view.isDestroyed);
  } catch {
    return false;
  }
}

function measureEditorCoords(
  editor: Editor,
  pos: number
): { top: number; left: number; bottom: number } | null {
  if (!hasLiveView(editor)) return null;
  try {
    return editor.view.coordsAtPos(Math.max(0, Math.min(pos, editor.state.doc.content.size)));
  } catch {
    return null;
  }
}

export function useTiptapManuscriptEditor(options: UseTiptapManuscriptEditorOptions) {
  const {
    chapterId,
    content,
    externalSyncRevision = 0,
    readOnly,
    placeholder = "",
    feedbackItems,
    activeFeedbackId,
    storyBible,
    activeParagraphFocus = false,
    searchMatches,
    inlineDiff,
    scrollContainerRef,
  } = options;

  const isComposingRef = useRef(false);
  const suppressEmitRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEmittedRef = useRef(content);
  const lastChapterIdRef = useRef(chapterId);
  const lastSyncRevRef = useRef(externalSyncRevision);
  const editorRef = useRef<Editor | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [slashState, setSlashState] = useState<SlashMenuState>({
    active: false,
    query: "",
    range: null,
  });
  const [slashSelectedIndex, setSlashSelectedIndex] = useState(0);
  const [slashCoords, setSlashCoords] = useState<{ top: number; left: number } | null>(null);
  const slashStateRef = useRef(slashState);
  slashStateRef.current = slashState;
  const slashIdxRef = useRef(slashSelectedIndex);
  slashIdxRef.current = slashSelectedIndex;

  const [codexRanges, setCodexRanges] = useState<CodexMentionRange[]>(() =>
    findCodexMentionRanges(storyBible, markdownToPlainText(content))
  );
  useEffect(() => {
    const timer = setTimeout(() => {
      const ed = editorRef.current;
      const plain = hasLiveView(ed)
        ? buildProseMirrorTextIndex(ed.state.doc).plainText
        : markdownToPlainText(content);
      setCodexRanges(findCodexMentionRanges(storyBible, plain));
    }, 250);
    return () => clearTimeout(timer);
  }, [storyBible, content]);

  const decoInputRef = useRef<TiptapDecorationsInput>({});
  decoInputRef.current = useMemo(() => {
    const ed = editorRef.current;
    const plainText = hasLiveView(ed)
      ? buildProseMirrorTextIndex(ed.state.doc).plainText
      : markdownToPlainText(content);
    return buildTiptapDecorationsInput({
      plainText,
      codexRanges,
      feedbackItems,
      activeFeedbackId,
      searchMatches,
      inlineDiff,
      activeParagraphFocus,
    });
  }, [
    activeFeedbackId,
    activeParagraphFocus,
    codexRanges,
    content,
    feedbackItems,
    inlineDiff,
    searchMatches,
  ]);

  const cancelDebounce = useCallback(() => {
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, []);

  const scheduleDocEmit = useCallback(
    (ed: Editor, delayMs = 300) => {
      const plain = buildProseMirrorTextIndex(ed.state.doc).plainText;
      optionsRef.current.onLocalWordCountChange?.(countChapterWords(plain));
      cancelDebounce();
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        const cur = editorRef.current;
        if (!hasLiveView(cur) || isComposingRef.current || suppressEmitRef.current) return;
        const md = tiptapDocToMarkdown(cur.getJSON() as TiptapJsonDoc);
        lastEmittedRef.current = md;
        optionsRef.current.onChangeContent(md);
      }, delayMs);
    },
    [cancelDebounce]
  );

  const flushPendingChanges = useCallback((): string => {
    cancelDebounce();
    const ed = editorRef.current;
    if (!hasLiveView(ed)) return lastEmittedRef.current;
    const md = tiptapDocToMarkdown(ed.getJSON() as TiptapJsonDoc);
    if (md !== lastEmittedRef.current) {
      lastEmittedRef.current = md;
      optionsRef.current.onChangeContent(md);
    }
    return md;
  }, [cancelDebounce]);

  const scrollPosIntoContainer = useCallback(
    (ed: Editor, pos: number, targetRatio = 0.5) => {
      const container = scrollContainerRef?.current;
      if (!container) return;
      const coords = measureEditorCoords(ed, pos);
      if (!coords) return;
      const cRect = container.getBoundingClientRect();
      const targetTop = computeQuoteScrollTop({
        targetRectTop: coords.top,
        containerRectTop: cRect.top,
        containerScrollTop: container.scrollTop,
        containerClientHeight: Math.round(cRect.height * (targetRatio / 0.5)),
      });
      if (Math.abs(targetTop - container.scrollTop) < 8) return;
      const reduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      container.scrollTo({ top: targetTop, behavior: reduced ? "auto" : "smooth" });
    },
    [scrollContainerRef]
  );

  const insertBeatBlock = useCallback((atPos?: number, initialPrompt = ""): string | null => {
    const ed = editorRef.current;
    if (!hasLiveView(ed) || optionsRef.current.readOnly) return null;
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    const nodeJson = { type: "sceneBeat", attrs: { id, prompt: initialPrompt, collapsed: false } };
    const chain = ed.chain().focus();
    if (typeof atPos === "number") chain.insertContentAt(atPos, nodeJson).run();
    else chain.insertContent(nodeJson).run();
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLTextAreaElement>(`[data-testid="scene-beat-block-${id}"] textarea`)
        ?.focus()
    );
    return id;
  }, []);

  const executeSlashCommand = useCallback(
    (cmdId: SlashCommandId) => {
      const ed = editorRef.current;
      const st = slashStateRef.current;
      if (!hasLiveView(ed) || !st.active || !st.range) return;
      const { from, to } = st.range;
      setSlashState({ active: false, query: "", range: null });
      setSlashSelectedIndex(0);
      if (cmdId === "beat") {
        ed.chain().focus().deleteRange({ from, to }).run();
        insertBeatBlock(from);
        return;
      }
      const chain = ed.chain().focus().deleteRange({ from, to });
      if (cmdId === "h1") chain.toggleHeading({ level: 1 }).run();
      else if (cmdId === "h2") chain.toggleHeading({ level: 2 }).run();
      else if (cmdId === "quote") chain.toggleBlockquote().run();
      else if (cmdId === "break") chain.setHorizontalRule().run();
    },
    [insertBeatBlock]
  );

  const ncPluginExt = useMemo(
    () =>
      Extension.create({
        name: "ncPlugins",
        addProseMirrorPlugins() {
          return [
            createNovelcrafterDecorationsPlugin(() => decoInputRef.current),
            createTiptapSlashPlugin((next) => {
              setSlashState(next);
              setSlashSelectedIndex(0);
              setSlashCoords(
                next.active && next.range && editorRef.current
                  ? (() => {
                      const c = measureEditorCoords(editorRef.current, next.range.to);
                      return c ? { top: c.bottom + 6, left: c.left } : { top: 120, left: 48 };
                    })()
                  : null
              );
            }),
          ];
        },
        addKeyboardShortcuts() {
          return {
            "Mod-k": () => {
              optionsRef.current.onToggleQuickEdit?.();
              return true;
            },
            "Mod-b": () => this.editor.chain().toggleBold().run(),
            "Mod-i": () => this.editor.chain().toggleItalic().run(),
          };
        },
      }),
    []
  );

  const sceneBeatExt = useMemo(
    () => createSceneBeatNodeExtension(() => ReactNodeViewRenderer(SceneBeatNodeView)),
    []
  );

  const editor = useEditor(
    {
      immediatelyRender: false,
      shouldRerenderOnTransaction: false,
      editable: !readOnly,
      extensions: [
        StarterKit.configure({
          codeBlock: false,
          code: false,
          link: false,
          underline: false,
          heading: { levels: [1, 2, 3] },
        }),
        Placeholder.configure({ placeholder }),
        sceneBeatExt,
        ncPluginExt,
      ],
      content: markdownToTiptapDoc(content),
      editorProps: {
        attributes: {
          id: "nc-manuscript",
          role: "textbox",
          "aria-multiline": "true",
          "data-nc-manuscript": "true",
          "data-testid": "chapter-manuscript-editor",
          spellcheck: "true",
        },
        handleDOMEvents: {
          compositionstart: () => {
            isComposingRef.current = true;
            return false;
          },
          compositionend: (view) => {
            isComposingRef.current = false;
            const ed = editorRef.current;
            if (ed && !suppressEmitRef.current && view.editable) scheduleDocEmit(ed, 300);
            return false;
          },
        },
        handleKeyDown: (_view, event) => {
          const st = slashStateRef.current;
          const items = st.active ? filterSlashCommands(st.query) : [];
          if (items.length === 0) return false;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setSlashSelectedIndex((p) => (p + 1) % items.length);
            return true;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setSlashSelectedIndex((p) => (p - 1 + items.length) % items.length);
            return true;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            const chosen = items[slashIdxRef.current] ?? items[0];
            if (chosen) executeSlashCommand(chosen.id);
            return true;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setSlashState({ active: false, query: "", range: null });
            setSlashCoords(null);
            return true;
          }
          return false;
        },
      },
      onUpdate: ({ editor: ed }) => {
        if (!isComposingRef.current && !suppressEmitRef.current && ed.isEditable)
          scheduleDocEmit(ed, 300);
      },
      onSelectionUpdate: ({ editor: ed }) => {
        const { from, to } = ed.state.selection;
        if (to > from) {
          const mapped = mapPmRangeToText(buildProseMirrorTextIndex(ed.state.doc), from, to);
          optionsRef.current.onSelectionChange(
            mapped.end > mapped.start
              ? { start: mapped.start, end: mapped.end, pmFrom: from, pmTo: to, text: mapped.text }
              : null
          );
        } else {
          optionsRef.current.onSelectionChange(null);
        }
        if (
          optionsRef.current.typewriterScroll &&
          !isComposingRef.current &&
          ed.isFocused &&
          from === to
        )
          scrollPosIntoContainer(ed, from, 0.45);
      },
    },
    [chapterId]
  );

  editorRef.current = editor;
  useEffect(() => () => cancelDebounce(), [cancelDebounce]);
  useEffect(() => {
    if (hasLiveView(editor) && editor.isEditable !== !readOnly)
      editor.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  useEffect(() => {
    if (!hasLiveView(editor) || isComposingRef.current) return;
    if (lastChapterIdRef.current !== chapterId) {
      lastChapterIdRef.current = chapterId;
      lastSyncRevRef.current = externalSyncRevision;
      lastEmittedRef.current = content;
      cancelDebounce();
      return;
    }
    const revChanged = lastSyncRevRef.current !== externalSyncRevision;
    lastSyncRevRef.current = externalSyncRevision;
    if (revChanged || content !== lastEmittedRef.current) {
      cancelDebounce();
      suppressEmitRef.current = true;
      editor.commands.setContent(markdownToTiptapDoc(content), { emitUpdate: false });
      lastEmittedRef.current = content;
      suppressEmitRef.current = false;
    }
  }, [cancelDebounce, chapterId, content, editor, externalSyncRevision]);

  useEffect(() => {
    if (hasLiveView(editor))
      editor.view.dispatch(editor.state.tr.setMeta(NC_DECORATIONS_PLUGIN_KEY, true));
  }, [
    activeFeedbackId,
    activeParagraphFocus,
    codexRanges,
    editor,
    feedbackItems,
    inlineDiff,
    searchMatches,
  ]);

  const formatKey =
    useEditorState({
      editor,
      selector: ({ editor: ed }): string => {
        if (!hasLiveView(ed)) return "00000000";
        return [
          ed.isActive("bold"),
          ed.isActive("italic"),
          ed.isActive("strike"),
          ed.isActive("heading", { level: 1 }),
          ed.isActive("heading", { level: 2 }),
          ed.isActive("blockquote"),
          ed.isActive("bulletList"),
          ed.isActive("orderedList"),
        ]
          .map((v) => (v ? "1" : "0"))
          .join("");
      },
    }) ?? "00000000";

  const activeFormats = useMemo<ActiveManuscriptFormats>(
    () => ({
      bold: formatKey[0] === "1",
      italic: formatKey[1] === "1",
      strike: formatKey[2] === "1",
      h1: formatKey[3] === "1",
      h2: formatKey[4] === "1",
      blockquote: formatKey[5] === "1",
      ul: formatKey[6] === "1",
      ol: formatKey[7] === "1",
    }),
    [formatKey]
  );

  const lastEmittedFormatKeyRef = useRef("00000000");
  useEffect(() => {
    if (lastEmittedFormatKeyRef.current === formatKey) return;
    lastEmittedFormatKeyRef.current = formatKey;
    optionsRef.current.onActiveFormatsChange?.(activeFormats);
  }, [activeFormats, formatKey]);

  const applyFormat = useCallback((fmt: ManuscriptFormat) => {
    const ed = editorRef.current;
    if (!hasLiveView(ed) || optionsRef.current.readOnly) return;
    const c = ed.chain().focus();
    const map: Record<ManuscriptFormat, () => boolean> = {
      bold: () => c.toggleBold().run(),
      italic: () => c.toggleItalic().run(),
      strike: () => c.toggleStrike().run(),
      h1: () => c.toggleHeading({ level: 1 }).run(),
      h2: () => c.toggleHeading({ level: 2 }).run(),
      blockquote: () => c.toggleBlockquote().run(),
      ul: () => c.toggleBulletList().run(),
      ol: () => c.toggleOrderedList().run(),
      hr: () => c.setHorizontalRule().run(),
    };
    map[fmt]();
  }, []);

  const focusRange = useCallback(
    (start: number, end: number) => {
      const ed = editorRef.current;
      if (!hasLiveView(ed)) return;
      const pm = mapTextRangeToPm(buildProseMirrorTextIndex(ed.state.doc), start, end);
      if (!pm) return;
      ed.chain().focus().setTextSelection(pm).run();
      scrollPosIntoContainer(ed, pm.from, 0.5);
    },
    [scrollPosIntoContainer]
  );

  return {
    editor,
    activeFormats,
    slashState,
    slashSelectedIndex,
    slashCoords,
    setSlashSelectedIndex,
    executeSlashCommand,
    dismissSlashMenu: () => setSlashState({ active: false, query: "", range: null }),
    applyFormat,
    insertBeatBlock,
    focusRange,
    flushPendingChanges,
    replaceSelectionInEditor: useCallback(
      (nextText: string, sel?: EditorSelectionRange | null) => {
        const ed = editorRef.current;
        if (
          !hasLiveView(ed) ||
          optionsRef.current.readOnly ||
          !replacePmSelectionText(ed.view, nextText, sel)
        )
          return false;
        flushPendingChanges();
        return true;
      },
      [flushPendingChanges]
    ),
    replaceQuoteInEditor: useCallback(
      (quote: string, suggestion: string) => {
        const ed = editorRef.current;
        if (
          !hasLiveView(ed) ||
          optionsRef.current.readOnly ||
          !replacePmQuoteText(ed.view, quote, suggestion)
        )
          return false;
        flushPendingChanges();
        return true;
      },
      [flushPendingChanges]
    ),
    getPlainTextForSearch: useCallback(
      () =>
        hasLiveView(editorRef.current)
          ? buildProseMirrorTextIndex(editorRef.current.state.doc).plainText
          : markdownToPlainText(optionsRef.current.content),
      []
    ),
    scrollToSearchMatch: focusRange,
    scrollToSearchMatchIndex: useCallback(
      (query: string, matchIdx: number, searchOpts: SearchOptions) => {
        const ed = editorRef.current;
        if (!hasLiveView(ed)) return false;
        const m = findMatchesInText(
          buildProseMirrorTextIndex(ed.state.doc).plainText,
          query,
          searchOpts
        )[matchIdx];
        if (!m) return false;
        focusRange(m.start, m.end);
        return true;
      },
      [focusRange]
    ),
    replaceSearchMatchInEditor: useCallback(
      (query: string, replacement: string, matchIdx: number, searchOpts: SearchOptions) => {
        const ed = editorRef.current;
        if (
          !hasLiveView(ed) ||
          optionsRef.current.readOnly ||
          !replacePmSearchMatch(ed.view, query, replacement, matchIdx, searchOpts)
        )
          return false;
        flushPendingChanges();
        return true;
      },
      [flushPendingChanges]
    ),
    replaceAllInEditor: useCallback(
      (query: string, replacement: string, searchOpts: SearchOptions) => {
        const ed = editorRef.current;
        if (!hasLiveView(ed) || optionsRef.current.readOnly) return 0;
        const n = replaceAllPmMatches(ed.view, query, replacement, searchOpts);
        if (n > 0) flushPendingChanges();
        return n;
      },
      [flushPendingChanges]
    ),
    scrollToFeedback: useCallback(
      (feedbackId: string) => {
        const ed = editorRef.current;
        if (!hasLiveView(ed)) return false;
        const item = optionsRef.current.feedbackItems.find((f) => f.id === feedbackId);
        const range = item
          ? findQuoteRangeInText(buildProseMirrorTextIndex(ed.state.doc).plainText, item.quote) ||
            (item.suggestion
              ? findQuoteRangeInText(
                  buildProseMirrorTextIndex(ed.state.doc).plainText,
                  item.suggestion
                )
              : null)
          : null;
        if (!range) return false;
        focusRange(range.start, range.end);
        return true;
      },
      [focusRange]
    ),
  };
}
