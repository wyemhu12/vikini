import { describe, it, expect, vi } from "vitest";
import type { Editor } from "@tiptap/react";
import { createManuscriptEditorHandleMethods } from "./tiptapHandleMethods";

function createFakeEditor(initialText = "Hello world", caretFrom = 11, caretTo = 11) {
  let docText = initialText;
  const dispatch = vi.fn((tr: { _from: number; _to: number; _text: string }) => {
    docText = docText.slice(0, tr._from) + tr._text + docText.slice(tr._to);
  });
  const view = {
    isDestroyed: false,
    dispatch,
    get state() {
      return {
        doc: {
          content: {
            get size() {
              return docText.length;
            },
          },
        },
        selection: { from: caretFrom, to: caretTo },
        tr: {
          insertText: (text: string, from: number, to: number) => ({
            _text: text,
            _from: from,
            _to: to,
          }),
        },
      };
    },
  };
  return {
    editor: { isDestroyed: false, view } as unknown as Editor,
    getDocText: () => docText,
  };
}

describe("createManuscriptEditorHandleMethods dictation (TC-DIC-01)", () => {
  it("replaces cumulative dictation spans cleanly at cursor without duplicating words", () => {
    const fake = createFakeEditor("Chapter 1: ", 11, 11);
    const flushPendingChanges = vi.fn(() => fake.getDocText());

    const methods = createManuscriptEditorHandleMethods({
      getEditor: () => fake.editor,
      isReadOnly: () => false,
      getContent: () => fake.getDocText(),
      getFeedbackItems: () => [],
      flushPendingChanges,
      focusRange: vi.fn(),
    });

    const anchor = methods.beginDictationAnchor();
    expect(anchor).toEqual({ from: 11, to: 11 });

    let prevLen = methods.applyDictationText(anchor!, 0, "xin chào", false);
    expect(prevLen).toBe(8);
    expect(fake.getDocText()).toBe("Chapter 1: xin chào");
    expect(flushPendingChanges).not.toHaveBeenCalled();

    prevLen = methods.applyDictationText(anchor!, prevLen, "Xin chào, tôi muốn hỏi.", true);
    expect(prevLen).toBe("Xin chào, tôi muốn hỏi.".length);
    expect(fake.getDocText()).toBe("Chapter 1: Xin chào, tôi muốn hỏi.");
    expect(flushPendingChanges).toHaveBeenCalledTimes(1);
  });

  it("blocks dictation edits when editor is readOnly", () => {
    const fake = createFakeEditor("Locked", 6, 6);
    const flushPendingChanges = vi.fn(() => "Locked");

    const methods = createManuscriptEditorHandleMethods({
      getEditor: () => fake.editor,
      isReadOnly: () => true,
      getContent: () => fake.getDocText(),
      getFeedbackItems: () => [],
      flushPendingChanges,
      focusRange: vi.fn(),
    });

    expect(methods.beginDictationAnchor()).toBeNull();
    expect(methods.applyDictationText({ from: 6, to: 6 }, 0, "new words", true)).toBe(0);
    expect(fake.getDocText()).toBe("Locked");
    expect(flushPendingChanges).not.toHaveBeenCalled();
  });
});
