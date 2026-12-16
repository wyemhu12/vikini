// /app/features/novelcrafter/hooks/useInlineAiDiff.test.ts
import React from "react";
import { act, render, waitFor } from "@testing-library/react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it, vi } from "vitest";
import {
  markdownToTiptapDoc,
  tiptapDocToMarkdown,
  type TiptapJsonDoc,
} from "@/lib/features/novelcrafter/tiptapMarkdown";
import { useInlineAiDiff } from "./useInlineAiDiff";

type DiffApi = ReturnType<typeof useInlineAiDiff>;

function Harness({
  chapterId,
  initialMarkdown,
  onCommitMarkdown,
  onTriggerStream,
  onReady,
}: {
  chapterId: string;
  initialMarkdown: string;
  onCommitMarkdown: (chId: string, md: string, words: number) => void;
  onTriggerStream?: (params: unknown) => Promise<void>;
  onReady: (ctx: { editor: Editor; diff: DiffApi }) => void;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    extensions: [StarterKit],
    content: markdownToTiptapDoc(initialMarkdown),
  });
  const diff = useInlineAiDiff({
    activeChapterId: chapterId,
    getEditor: () => editor,
    onCommitMarkdown,
    onTriggerStream: onTriggerStream as never,
  });

  if (editor) onReady({ editor, diff });
  return React.createElement(EditorContent, { editor });
}

describe("useInlineAiDiff (TC-P3-05)", () => {
  it("streams preview with addToHistory:false, commits Accept in 1 undoable tx, and reverts cleanly on Discard", async () => {
    const onCommit = vi.fn();
    let ctx: { editor: Editor; diff: DiffApi } | null = null;

    const { rerender } = render(
      React.createElement(Harness, {
        chapterId: "ch-1",
        initialMarkdown: "Cơn mưa kéo dài.",
        onCommitMarkdown: onCommit,
        onReady: (next) => {
          ctx = next;
        },
      })
    );

    await waitFor(() => expect(ctx?.editor.view).toBeTruthy());

    // Stream preview for rewrite selection ("kéo dài" around pos 9..16)
    act(() => {
      ctx!.diff.startDiffSession({
        chapterId: "ch-1",
        kind: "rewrite",
        originalRange: { from: 9, to: 16, text: "kéo dài" },
        insertAt: 16,
        retryParams: { feature: "rewrite", rewriteMode: "rephrase", selectedText: "kéo dài" },
      });
      ctx!.diff.appendStreamFullContent("ch-1", "**lê thê** suốt đêm");
      ctx!.diff.finishStreamSession("ch-1", "completed", "**lê thê** suốt đêm");
    });

    // No commit during streaming/pending_review & undo history stays clean
    expect(onCommit).not.toHaveBeenCalled();
    expect(ctx!.editor.can().undo()).toBe(false);
    expect(ctx!.diff.diffState?.status).toBe("pending_review");

    // Accept commits cleanly with bold mark and 1 Ctrl+Z restores original
    act(() => {
      expect(ctx!.diff.accept()).toBe(true);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][1]).toContain("**lê thê** suốt đêm");
    expect(ctx!.diff.diffState).toBeNull();

    act(() => {
      ctx!.editor.commands.undo();
    });
    expect(tiptapDocToMarkdown(ctx!.editor.getJSON() as TiptapJsonDoc)).toBe("Cơn mưa kéo dài.");

    // Discard removes temporary preview cleanly with zero history leak
    act(() => {
      ctx!.diff.startDiffSession({
        chapterId: "ch-1",
        kind: "write",
        originalRange: null,
        insertAt: ctx!.editor.state.doc.content.size,
        retryParams: { feature: "write", writeMode: "auto" },
      });
      ctx!.diff.appendStreamFullContent("ch-1", "Đoạn thử nghiệm");
      ctx!.diff.finishStreamSession("ch-1", "completed", "Đoạn thử nghiệm");
      expect(ctx!.diff.discard()).toBe(true);
    });
    expect(tiptapDocToMarkdown(ctx!.editor.getJSON() as TiptapJsonDoc)).toBe("Cơn mưa kéo dài.");

    // Chapter switch auto-discards pending diff
    act(() => {
      ctx!.diff.startDiffSession({
        chapterId: "ch-1",
        kind: "write",
        originalRange: null,
        insertAt: 10,
        retryParams: { feature: "write", writeMode: "auto" },
      });
      ctx!.diff.appendStreamFullContent("ch-1", "Nội dung dở");
    });
    rerender(
      React.createElement(Harness, {
        chapterId: "ch-2",
        initialMarkdown: "Chương 2",
        onCommitMarkdown: onCommit,
        onReady: (next) => {
          ctx = next;
        },
      })
    );
    await waitFor(() => expect(ctx!.diff.diffState).toBeNull());
  });
});
