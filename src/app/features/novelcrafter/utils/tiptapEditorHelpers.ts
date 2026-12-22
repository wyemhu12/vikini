// /app/features/novelcrafter/utils/tiptapEditorHelpers.ts
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from "react";
import { Extension } from "@tiptap/core";
import type { Editor, EditorOptions } from "@tiptap/react";
import { computeQuoteScrollTop } from "@/lib/features/novelcrafter/quoteScrollPositioning";
import {
  createNovelcrafterDecorationsPlugin,
  type TiptapDecorationsInput,
} from "@/lib/features/novelcrafter/tiptapDecorationsPlugin";
import type { ManuscriptFormat } from "@/lib/features/novelcrafter/tiptapMarkdown";
import {
  buildProseMirrorTextIndex,
  mapPmRangeToText,
  type EditorSelectionRange,
} from "@/lib/features/novelcrafter/tiptapPosMap";
import {
  createTiptapSlashPlugin,
  filterSlashCommands,
  type SlashCommandId,
  type SlashMenuState,
} from "@/lib/features/novelcrafter/tiptapSlashPlugin";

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

export const EMPTY_FORMAT_KEY = "00000000";

export function hasLiveView(ed: Editor | null): ed is Editor {
  if (!ed || ed.isDestroyed) {
    return false;
  }
  try {
    return Boolean(ed.view && !ed.view.isDestroyed);
  } catch {
    // Tiptap throws when accessing `.view` before mount or after teardown.
    return false;
  }
}

export function measureEditorCoords(
  editor: Editor,
  pos: number
): { top: number; left: number; bottom: number } | null {
  if (!hasLiveView(editor)) {
    return null;
  }
  try {
    return editor.view.coordsAtPos(Math.max(0, Math.min(pos, editor.state.doc.content.size)));
  } catch {
    // DOM measurement can throw for detached nodes or transient layout positions.
    return null;
  }
}

export function readActiveFormatKey(ed: Editor | null): string {
  if (!hasLiveView(ed)) {
    return EMPTY_FORMAT_KEY;
  }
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
}

export function parseActiveFormats(formatKey: string): ActiveManuscriptFormats {
  return {
    bold: formatKey[0] === "1",
    italic: formatKey[1] === "1",
    strike: formatKey[2] === "1",
    h1: formatKey[3] === "1",
    h2: formatKey[4] === "1",
    blockquote: formatKey[5] === "1",
    ul: formatKey[6] === "1",
    ol: formatKey[7] === "1",
  };
}

export function applyManuscriptFormat(
  ed: Editor | null,
  fmt: ManuscriptFormat,
  readOnly: boolean
): void {
  if (!hasLiveView(ed) || readOnly) {
    return;
  }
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
}

export function scrollEditorPosIntoContainer(
  ed: Editor,
  scrollContainerRef: RefObject<HTMLDivElement | null> | undefined,
  pos: number,
  targetRatio = 0.5
): void {
  const container = scrollContainerRef?.current;
  if (!container) {
    return;
  }
  const coords = measureEditorCoords(ed, pos);
  if (!coords) {
    return;
  }
  const cRect = container.getBoundingClientRect();
  const targetTop = computeQuoteScrollTop({
    targetRectTop: coords.top,
    containerRectTop: cRect.top,
    containerScrollTop: container.scrollTop,
    containerClientHeight: Math.round(cRect.height * (targetRatio / 0.5)),
  });
  if (Math.abs(targetTop - container.scrollTop) < 8) {
    return;
  }
  const reduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  container.scrollTo({ top: targetTop, behavior: reduced ? "auto" : "smooth" });
}

export function insertSceneBeatBlock(
  ed: Editor | null,
  readOnly: boolean,
  atPos?: number,
  initialPrompt = ""
): string | null {
  if (!hasLiveView(ed) || readOnly) {
    return null;
  }
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const nodeJson = { type: "sceneBeat", attrs: { id, prompt: initialPrompt, collapsed: false } };
  const chain = ed.chain().focus();
  if (typeof atPos === "number") {
    chain.insertContentAt(atPos, nodeJson).run();
  } else {
    chain.insertContent(nodeJson).run();
  }
  requestAnimationFrame(() =>
    document
      .querySelector<HTMLTextAreaElement>(`[data-testid="scene-beat-block-${id}"] textarea`)
      ?.focus()
  );
  return id;
}

export function runSlashMenuCommand(
  ed: Editor | null,
  st: SlashMenuState,
  cmdId: SlashCommandId,
  clearSlash: () => void,
  insertBeat: (atPos?: number) => string | null,
  readOnly = false
): void {
  if (!hasLiveView(ed) || readOnly || !st.active || !st.range) {
    return;
  }
  const { from, to } = st.range;
  clearSlash();
  if (cmdId === "beat") {
    ed.chain().focus().deleteRange({ from, to }).run();
    insertBeat(from);
    return;
  }
  const chain = ed.chain().focus().deleteRange({ from, to });
  if (cmdId === "h1") {
    chain.toggleHeading({ level: 1 }).run();
  } else if (cmdId === "h2") {
    chain.toggleHeading({ level: 2 }).run();
  } else if (cmdId === "quote") {
    chain.toggleBlockquote().run();
  } else if (cmdId === "break") {
    chain.setHorizontalRule().run();
  }
}

export interface SlashKeyHandlers {
  setIndex: Dispatch<SetStateAction<number>>;
  onSelect: (cmdId: SlashCommandId) => void;
  onDismiss: () => void;
}

export function handleSlashMenuKeyDown(
  event: KeyboardEvent,
  st: SlashMenuState,
  slashIdx: number,
  handlers: SlashKeyHandlers
): boolean {
  const items = st.active ? filterSlashCommands(st.query) : [];
  if (items.length === 0) {
    return false;
  }
  if (event.key === "ArrowDown") {
    event.preventDefault();
    handlers.setIndex((p) => (p + 1) % items.length);
    return true;
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    handlers.setIndex((p) => (p - 1 + items.length) % items.length);
    return true;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    const chosen = items[slashIdx] ?? items[0];
    if (chosen) {
      handlers.onSelect(chosen.id);
    }
    return true;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    handlers.onDismiss();
    return true;
  }
  return false;
}

export interface NcPluginExtensionDeps {
  getDecoInput: () => TiptapDecorationsInput;
  getEditor: () => Editor | null;
  onToggleQuickEdit: () => void;
  setSlashState: Dispatch<SetStateAction<SlashMenuState>>;
  setSlashSelectedIndex: Dispatch<SetStateAction<number>>;
  setSlashCoords: Dispatch<SetStateAction<{ top: number; left: number } | null>>;
}

export function createNcPluginExtension(deps: NcPluginExtensionDeps) {
  return Extension.create({
    name: "ncPlugins",
    addProseMirrorPlugins() {
      return [
        createNovelcrafterDecorationsPlugin(deps.getDecoInput),
        createTiptapSlashPlugin((next) => {
          deps.setSlashState(next);
          deps.setSlashSelectedIndex(0);
          const ed = deps.getEditor();
          deps.setSlashCoords(
            next.active && next.range && ed
              ? (() => {
                  const c = measureEditorCoords(ed, next.range.to);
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
          deps.onToggleQuickEdit();
          return true;
        },
        "Mod-b": () => this.editor.chain().toggleBold().run(),
        "Mod-i": () => this.editor.chain().toggleItalic().run(),
      };
    },
  });
}

export interface ManuscriptEditorPropsDeps {
  isComposingRef: MutableRefObject<boolean>;
  suppressEmitRef: MutableRefObject<boolean>;
  editorRef: MutableRefObject<Editor | null>;
  slashStateRef: MutableRefObject<SlashMenuState>;
  slashIdxRef: MutableRefObject<number>;
  ariaLabel?: string;
  scheduleDocEmit: (ed: Editor, delayMs?: number) => void;
  setSlashSelectedIndex: Dispatch<SetStateAction<number>>;
  setSlashState: Dispatch<SetStateAction<SlashMenuState>>;
  setSlashCoords: Dispatch<SetStateAction<{ top: number; left: number } | null>>;
  executeSlashCommand: (cmdId: SlashCommandId) => void;
}

export function createManuscriptEditorProps(
  deps: ManuscriptEditorPropsDeps
): EditorOptions["editorProps"] {
  return {
    attributes: {
      id: "nc-manuscript",
      role: "textbox",
      "aria-multiline": "true",
      ...(deps.ariaLabel ? { "aria-label": deps.ariaLabel } : {}),
      "data-nc-manuscript": "true",
      "data-testid": "chapter-manuscript-editor",
      spellcheck: "true",
    },
    handleDOMEvents: {
      compositionstart: () => {
        deps.isComposingRef.current = true;
        return false;
      },
      compositionend: (view) => {
        deps.isComposingRef.current = false;
        const ed = deps.editorRef.current;
        if (ed && !deps.suppressEmitRef.current && view.editable) {
          deps.scheduleDocEmit(ed, 300);
        }
        return false;
      },
    },
    handleKeyDown: (_view, event) =>
      handleSlashMenuKeyDown(event, deps.slashStateRef.current, deps.slashIdxRef.current, {
        setIndex: deps.setSlashSelectedIndex,
        onSelect: deps.executeSlashCommand,
        onDismiss: () => {
          deps.setSlashState({ active: false, query: "", range: null });
          deps.setSlashCoords(null);
        },
      }),
  };
}

export function handleEditorSelectionUpdate(params: {
  editor: Editor;
  isComposing: boolean;
  typewriterScroll?: boolean;
  onSelectionChange: (sel: EditorSelectionRange | null) => void;
  scrollPosIntoContainer: (ed: Editor, pos: number, targetRatio?: number) => void;
}) {
  const {
    editor: ed,
    isComposing,
    typewriterScroll,
    onSelectionChange,
    scrollPosIntoContainer,
  } = params;
  const { from, to } = ed.state.selection;
  if (to > from) {
    const mapped = mapPmRangeToText(buildProseMirrorTextIndex(ed.state.doc), from, to);
    onSelectionChange(
      mapped.end > mapped.start
        ? { start: mapped.start, end: mapped.end, pmFrom: from, pmTo: to, text: mapped.text }
        : null
    );
  } else {
    onSelectionChange(null);
  }
  if (typewriterScroll && !isComposing && ed.isFocused && from === to) {
    scrollPosIntoContainer(ed, from, 0.45);
  }
}
