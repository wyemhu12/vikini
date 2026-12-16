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
});
