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
  storyId = "story-1",
  promotedDraftStoryId,
  chapterId,
  isEditorMounted = true,
  initialMarkdown,
  onMarkSyncedMarkdown,
  onCommitMarkdown,
  onTriggerStream,
  onReady,
}: {
  storyId?: string;
  promotedDraftStoryId?: string | null;
  chapterId: string;
  isEditorMounted?: boolean;
  initialMarkdown: string;
  onMarkSyncedMarkdown?: (chId: string, md: string) => void;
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
    storyId,
    promotedDraftStoryId,
    activeChapterId: chapterId,
    isEditorMounted,
    getEditor: () => editor,
    onMarkSyncedMarkdown: onMarkSyncedMarkdown
      ? (md) => onMarkSyncedMarkdown(chapterId, md)
      : undefined,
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

  it("TC-A2-03 & NP-04: auto-discards diff when storyId changes (even with same chapterId) and ignores Tab when editor unmounted", async () => {
    let ctx: { editor: Editor; diff: DiffApi } | null = null;
    const onCommit = vi.fn();
    const { rerender } = render(
      React.createElement(Harness, {
        storyId: "story-a",
        chapterId: "ch-1",
        isEditorMounted: true,
        initialMarkdown: "Alpha",
        onCommitMarkdown: onCommit,
        onReady: (c) => {
          ctx = c;
        },
      })
    );
    await waitFor(() => expect(ctx?.editor).toBeTruthy());

    act(() => {
      ctx!.diff.startDiffSession({
        chapterId: "ch-1",
        kind: "rewrite",
        originalRange: { from: 1, to: 6, text: "Alpha" },
        insertAt: 6,
        retryParams: { feature: "rewrite", rewriteMode: "rephrase", selectedText: "Alpha" },
      });
      ctx!.diff.appendStreamFullContent("ch-1", "Beta");
      ctx!.diff.finishStreamSession("ch-1", "completed", "Beta");
    });
    expect(ctx!.diff.diffState?.status).toBe("pending_review");

    // Switching to another story with same chapterId must discard diff without committing
    rerender(
      React.createElement(Harness, {
        storyId: "story-b",
        chapterId: "ch-1",
        isEditorMounted: true,
        initialMarkdown: "Alpha",
        onCommitMarkdown: onCommit,
        onReady: (c) => {
          ctx = c;
        },
      })
    );
    await waitFor(() => expect(ctx!.diff.diffState).toBeNull());
    expect(onCommit).not.toHaveBeenCalled();

    // Re-open diff and unmount editor -> global Tab must not accept while unmounted
    act(() => {
      ctx!.diff.startDiffSession({
        chapterId: "ch-1",
        kind: "rewrite",
        originalRange: { from: 1, to: 6, text: "Alpha" },
        insertAt: 6,
        retryParams: { feature: "rewrite", rewriteMode: "rephrase", selectedText: "Alpha" },
      });
      ctx!.diff.appendStreamFullContent("ch-1", "Gamma");
      ctx!.diff.finishStreamSession("ch-1", "completed", "Gamma");
    });
    rerender(
      React.createElement(Harness, {
        storyId: "story-b",
        chapterId: "ch-1",
        isEditorMounted: false,
        initialMarkdown: "Alpha",
        onCommitMarkdown: onCommit,
        onReady: (c) => {
          ctx = c;
        },
      })
    );
    await waitFor(() => expect(ctx!.diff.diffState).toBeNull());
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", cancelable: true }));
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("TC-A2-06: calls onMarkSyncedMarkdown before onCommitMarkdown on accept", async () => {
    let ctx: { editor: Editor; diff: DiffApi } | null = null;
    const callOrder: string[] = [];
    const onMarkSynced = vi.fn(() => callOrder.push("mark"));
    const onCommit = vi.fn(() => callOrder.push("commit"));

    render(
      React.createElement(Harness, {
        chapterId: "ch-1",
        initialMarkdown: "Hello world",
        onMarkSyncedMarkdown: onMarkSynced,
        onCommitMarkdown: onCommit,
        onReady: (c) => {
          ctx = c;
        },
      })
    );
    await waitFor(() => expect(ctx?.editor).toBeTruthy());

    act(() => {
      ctx!.diff.startDiffSession({
        chapterId: "ch-1",
        kind: "rewrite",
        originalRange: { from: 1, to: 6, text: "Hello" },
        insertAt: 6,
        retryParams: { feature: "rewrite", rewriteMode: "rephrase", selectedText: "Hello" },
      });
      ctx!.diff.appendStreamFullContent("ch-1", "Hi");
      ctx!.diff.finishStreamSession("ch-1", "completed", "Hi");
    });
    act(() => {
      ctx!.diff.accept();
    });

    expect(onMarkSynced).toHaveBeenCalledWith("ch-1", "Hi world");
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(["mark", "commit"]);
  });

  it("TC-A2-07: preserves insertAtPos from generatedFrom on retry when originalRange is null (continue)", async () => {
    let ctx: { editor: Editor; diff: DiffApi } | null = null;
    const triggerStream = vi.fn().mockResolvedValue(undefined);

    render(
      React.createElement(Harness, {
        chapterId: "ch-1",
        initialMarkdown: "Paragraph one",
        onCommitMarkdown: vi.fn(),
        onTriggerStream: triggerStream,
        onReady: (c) => {
          ctx = c;
        },
      })
    );
    await waitFor(() => expect(ctx?.editor).toBeTruthy());

    const insertPos = ctx!.editor.state.doc.content.size - 1;
    act(() => {
      ctx!.diff.startDiffSession({
        chapterId: "ch-1",
        kind: "write",
        originalRange: null,
        insertAt: insertPos,
        retryParams: {
          feature: "write",
          writeMode: "auto",
        },
      });
      ctx!.diff.appendStreamFullContent("ch-1", "Added text");
      ctx!.diff.finishStreamSession("ch-1", "completed", "Added text");
    });

    await act(async () => {
      await ctx!.diff.retry("same");
    });

    expect(triggerStream).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: "write",
        inlineTarget: expect.objectContaining({
          insertAtPos: insertPos,
        }),
      })
    );
  });

  it("TC-W2-11: preserves diff on genuine draft promotion but discards when switching draft to an unrelated existing story", async () => {
    let ctx: { editor: Editor; diff: DiffApi } | null = null;
    const { rerender } = render(
      React.createElement(Harness, {
        storyId: "draft",
        promotedDraftStoryId: null,
        chapterId: "ch-1",
        initialMarkdown: "Opening line.",
        onCommitMarkdown: vi.fn(),
        onReady: (c) => {
          ctx = c;
        },
      })
    );
    await waitFor(() => expect(ctx?.editor).toBeTruthy());

    act(() => {
      ctx!.diff.startDiffSession({
        chapterId: "ch-1",
        kind: "write",
        originalRange: null,
        insertAt: ctx!.editor.state.doc.content.size - 1,
        retryParams: { feature: "write", writeMode: "auto" },
      });
      ctx!.diff.appendStreamFullContent("ch-1", " Drafted sentence.");
    });
    expect(ctx!.diff.diffState).not.toBeNull();

    // Genuine promotion: draft -> new-story-1 with promotedDraftStoryId === "new-story-1"
    rerender(
      React.createElement(Harness, {
        storyId: "new-story-1",
        promotedDraftStoryId: "new-story-1",
        chapterId: "ch-1",
        initialMarkdown: "Opening line.",
        onCommitMarkdown: vi.fn(),
        onReady: (c) => {
          ctx = c;
        },
      })
    );
    expect(ctx!.diff.diffState).not.toBeNull();

    // Back to draft -> switch to unrelated existing story -> must discard
    rerender(
      React.createElement(Harness, {
        storyId: "draft",
        promotedDraftStoryId: null,
        chapterId: "ch-1",
        initialMarkdown: "Opening line.",
        onCommitMarkdown: vi.fn(),
        onReady: (c) => {
          ctx = c;
        },
      })
    );
    act(() => {
      ctx!.diff.startDiffSession({
        chapterId: "ch-1",
        kind: "write",
        originalRange: null,
        insertAt: ctx!.editor.state.doc.content.size - 1,
        retryParams: { feature: "write", writeMode: "auto" },
      });
    });
    rerender(
      React.createElement(Harness, {
        storyId: "story-existing",
        promotedDraftStoryId: null,
        chapterId: "ch-1",
        initialMarkdown: "Opening line.",
        onCommitMarkdown: vi.fn(),
        onReady: (c) => {
          ctx = c;
        },
      })
    );
    await waitFor(() => expect(ctx!.diff.diffState).toBeNull());
  });
});
