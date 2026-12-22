// /app/features/novelcrafter/hooks/useTiptapManuscriptEditor.test.ts
import React from "react";
import { act, render, waitFor } from "@testing-library/react";
import { EditorContent } from "@tiptap/react";
import { describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import {
  tiptapDocToMarkdown,
  type TiptapJsonDoc,
} from "@/lib/features/novelcrafter/tiptapMarkdown";
import {
  useTiptapManuscriptEditor,
  type UseTiptapManuscriptEditorOptions,
} from "./useTiptapManuscriptEditor";

type HookReturn = ReturnType<typeof useTiptapManuscriptEditor>;

function TestEditorHarness({
  hookOptions,
  onReady,
}: {
  hookOptions: UseTiptapManuscriptEditorOptions;
  onReady: (api: HookReturn) => void;
}) {
  const api = useTiptapManuscriptEditor(hookOptions);
  onReady(api);
  return React.createElement(EditorContent, { editor: api.editor });
}

describe("useTiptapManuscriptEditor (TC-P3-04 & Negative Probe 1)", () => {
  const storyBible = createDefaultStoryState().storyBible;

  it("TC-P3-04 & NP-01: respects externalSyncRevision, isolates chapter undo history, and executes atomic single-tx replaceQuote & replaceAll", async () => {
    const onChangeContent = vi.fn();
    let latestApi: HookReturn | null = null;

    const makeOpts = (
      chapterId: string,
      content: string,
      externalSyncRevision = 0
    ): UseTiptapManuscriptEditorOptions => ({
      chapterId,
      content,
      externalSyncRevision,
      readOnly: false,
      feedbackItems: [],
      activeFeedbackId: null,
      storyBible,
      onChangeContent,
      onSelectionChange: vi.fn(),
    });

    const { rerender } = render(
      React.createElement(TestEditorHarness, {
        hookOptions: makeOpts("ch-1", "Ánh **trăng** rọi xuống sân.", 0),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );

    await waitFor(() => expect(latestApi?.editor?.view).toBeTruthy());
    const editor1 = latestApi!.editor!;

    act(() => {
      expect(latestApi!.replaceQuoteInEditor("rọi xuống sân", "phủ khắp sân đình")).toBe(true);
    });
    expect(onChangeContent).toHaveBeenCalledWith("Ánh **trăng** phủ khắp sân đình.");

    // Single Ctrl+Z restores original prose
    act(() => {
      editor1.commands.undo();
    });
    expect(tiptapDocToMarkdown(editor1.getJSON() as TiptapJsonDoc)).toBe(
      "Ánh **trăng** rọi xuống sân."
    );

    // Single-tx replaceAll preserves inline marks
    act(() => {
      editor1.commands.setContent({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Minh nhìn " },
              { type: "text", text: "Minh", marks: [{ type: "bold" }] },
            ],
          },
        ],
      });
      expect(
        latestApi!.replaceAllInEditor("Minh", "Hùng", { caseSensitive: true, wholeWord: true })
      ).toBe(2);
    });
    expect(onChangeContent).toHaveBeenLastCalledWith("Hùng nhìn **Hùng**");

    // External sync reload via externalSyncRevision
    rerender(
      React.createElement(TestEditorHarness, {
        hookOptions: makeOpts("ch-1", "Nội dung sau Find & Replace toàn truyện.", 1),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );
    expect(latestApi!.getPlainTextForSearch()).toContain(
      "Nội dung sau Find & Replace toàn truyện."
    );

    // Chapter switch recreates editor instance so Undo does not bleed across chapters
    rerender(
      React.createElement(TestEditorHarness, {
        hookOptions: makeOpts("ch-2", "Chương hai hoàn toàn mới.", 1),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );
    await waitFor(() => expect(latestApi?.editor).not.toBe(editor1));
    act(() => {
      expect(latestApi!.editor!.can().undo()).toBe(false);
    });
  });

  it("blocks external content overwrite during active IME composition", async () => {
    const onChangeContent = vi.fn();
    let latestApi: HookReturn | null = null;
    const baseOpts = (content: string): UseTiptapManuscriptEditorOptions => ({
      chapterId: "ch-ime",
      content,
      externalSyncRevision: 0,
      readOnly: false,
      feedbackItems: [],
      activeFeedbackId: null,
      storyBible,
      onChangeContent,
      onSelectionChange: vi.fn(),
    });

    const { rerender } = render(
      React.createElement(TestEditorHarness, {
        hookOptions: baseOpts("Đoạn đầu"),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );

    await waitFor(() => expect(latestApi?.editor?.view).toBeTruthy());
    const ed = latestApi!.editor!;

    act(() => {
      ed.view.dom.dispatchEvent(new Event("compositionstart"));
      rerender(
        React.createElement(TestEditorHarness, {
          hookOptions: baseOpts("Bị ghi đè ngoài ý muốn"),
          onReady: (api) => {
            latestApi = api;
          },
        })
      );
    });
    expect(latestApi!.getPlainTextForSearch()).toBe("Đoạn đầu");

    act(() => {
      ed.view.dom.dispatchEvent(new Event("compositionend"));
    });
  });

  it("TC-A2-04: flushes pending debounced edits to the OLD chapterId on unmount/switch and supports discardPendingChanges", async () => {
    const onChangeCh1 = vi.fn();
    const onChangeCh2 = vi.fn();
    let latestApi: HookReturn | null = null;

    const makeOpts = (
      chapterId: string,
      content: string,
      onChangeContent: (next: string) => void
    ): UseTiptapManuscriptEditorOptions => ({
      chapterId,
      content,
      externalSyncRevision: 0,
      readOnly: false,
      feedbackItems: [],
      activeFeedbackId: null,
      storyBible,
      onChangeContent,
      onSelectionChange: vi.fn(),
    });

    const { rerender, unmount } = render(
      React.createElement(TestEditorHarness, {
        hookOptions: makeOpts("ch-1", "Original 1", onChangeCh1),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );

    await waitFor(() => expect(latestApi?.editor?.view).toBeTruthy());

    // Simulate user typing into ch-1 without advancing 300ms debounce timer
    act(() => {
      latestApi!.editor!.commands.setContent("Typed Ch1", { emitUpdate: true });
    });
    expect(onChangeCh1).not.toHaveBeenCalled();

    // Switching chapterId must flush Ch1's pending edit BEFORE useEditor destroys/recreates for Ch2
    rerender(
      React.createElement(TestEditorHarness, {
        hookOptions: makeOpts("ch-2", "Original 2", onChangeCh2),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );
    expect(onChangeCh1).toHaveBeenCalledWith("Typed Ch1");
    expect(onChangeCh2).not.toHaveBeenCalled();

    await waitFor(() => expect(latestApi?.editor?.view).toBeTruthy());
    // Type into Ch2 then call discardPendingChanges -> unmount must NOT flush
    act(() => {
      latestApi!.editor!.commands.setContent("Should Not Flush", { emitUpdate: true });
      latestApi!.discardPendingChanges();
    });
    unmount();
    expect(onChangeCh2).not.toHaveBeenCalled();
  });

  it("TC-A2-06 & TC-A7-01: markSyncedMarkdown avoids redundant setContent and sets ariaLabel on editor DOM", async () => {
    const onChangeContent = vi.fn();
    let latestApi: HookReturn | null = null;

    const makeOpts = (
      content: string,
      externalSyncRevision: number,
      ariaLabel: string
    ): UseTiptapManuscriptEditorOptions => ({
      chapterId: "ch-1",
      content,
      externalSyncRevision,
      readOnly: false,
      ariaLabel,
      feedbackItems: [],
      activeFeedbackId: null,
      storyBible,
      onChangeContent,
      onSelectionChange: vi.fn(),
    });

    const { rerender } = render(
      React.createElement(TestEditorHarness, {
        hookOptions: makeOpts("Initial text", 0, "Chapter 1 Editor"),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );

    await waitFor(() => expect(latestApi?.editor?.view).toBeTruthy());
    const ed = latestApi!.editor!;
    expect(ed.view.dom.getAttribute("aria-label")).toBe("Chapter 1 Editor");

    const setContentSpy = vi.spyOn(ed.commands, "setContent");
    act(() => {
      latestApi!.markSyncedMarkdown("Already synced markdown");
      rerender(
        React.createElement(TestEditorHarness, {
          hookOptions: makeOpts("Already synced markdown", 0, "Chapter 2 Editor"),
          onReady: (api) => {
            latestApi = api;
          },
        })
      );
    });

    expect(setContentSpy).not.toHaveBeenCalled();
    expect(ed.view.dom.getAttribute("aria-label")).toBe("Chapter 2 Editor");
    setContentSpy.mockRestore();
  });

  it("regression: flushPendingChanges() after switching ch-1 -> ch-4 never emits or returns Ch 1 prose for Ch 4", async () => {
    const onChangeCh1 = vi.fn();
    const onChangeCh4 = vi.fn();
    let latestApi: HookReturn | null = null;

    const makeOpts = (
      chapterId: string,
      content: string,
      onChangeContent: (next: string) => void
    ): UseTiptapManuscriptEditorOptions => ({
      chapterId,
      content,
      externalSyncRevision: 0,
      readOnly: false,
      feedbackItems: [],
      activeFeedbackId: null,
      storyBible,
      onChangeContent,
      onSelectionChange: vi.fn(),
    });

    const { rerender } = render(
      React.createElement(TestEditorHarness, {
        hookOptions: makeOpts("ch-1", "Original Chapter 1 prose", onChangeCh1),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );

    await waitFor(() => expect(latestApi?.editor?.view).toBeTruthy());

    // Switch directly to ch-4 before calling flushPendingChanges()
    rerender(
      React.createElement(TestEditorHarness, {
        hookOptions: makeOpts("ch-4", "Original Chapter 4 prose", onChangeCh4),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );

    let flushed = "";
    act(() => {
      flushed = latestApi!.flushPendingChanges();
    });
    expect(flushed).not.toContain("Chapter 1");
    expect(onChangeCh4).not.toHaveBeenCalledWith(expect.stringContaining("Chapter 1"));
  });

  it("TC-W1-02 (NP-2): refuses to flush or emit preview prose when readOnly is true", async () => {
    const onChangeContent = vi.fn();
    let latestApi: HookReturn | null = null;

    const makeOpts = (readOnly: boolean): UseTiptapManuscriptEditorOptions => ({
      chapterId: "ch-ro",
      content: "Original saved prose.",
      externalSyncRevision: 0,
      readOnly,
      feedbackItems: [],
      activeFeedbackId: null,
      storyBible,
      onChangeContent,
      onSelectionChange: vi.fn(),
    });

    const { rerender } = render(
      React.createElement(TestEditorHarness, {
        hookOptions: makeOpts(false),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );
    await waitFor(() => expect(latestApi?.editor?.view).toBeTruthy());

    // Switch to readOnly and simulate temporary inline preview inserted into ProseMirror doc
    rerender(
      React.createElement(TestEditorHarness, {
        hookOptions: makeOpts(true),
        onReady: (api) => {
          latestApi = api;
        },
      })
    );
    act(() => {
      const ed = latestApi!.editor!;
      const tr = ed.state.tr
        .insertText(" UNACCEPTED_PREVIEW", ed.state.doc.content.size - 1)
        .setMeta("addToHistory", false);
      ed.view.dispatch(tr);
    });

    let flushed = "";
    act(() => {
      flushed = latestApi!.flushPendingChanges();
    });

    expect(onChangeContent).not.toHaveBeenCalled();
    expect(flushed).toBe("Original saved prose.");
    expect(flushed).not.toContain("UNACCEPTED_PREVIEW");
  });
});
