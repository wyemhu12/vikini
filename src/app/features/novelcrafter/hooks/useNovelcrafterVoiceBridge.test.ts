import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { MAX_WORKSHOP_MESSAGE_CHARS } from "@/lib/features/novelcrafter/codexSchemas";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import {
  buildNovelcrafterWorkshopLiveContext,
  useNovelcrafterVoiceBridge,
} from "./useNovelcrafterVoiceBridge";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import type { ManuscriptEditorHandle } from "../components/ChapterManuscriptEditor";

describe("useNovelcrafterVoiceBridge (TC-NC-01)", () => {
  it("strips privateNotes and hidden codex entries from Live Workshop context", () => {
    const state = createDefaultStoryState("Chapter 1");
    state.storyBible.codexEntries = [
      {
        id: "c1",
        category: "character",
        name: "Ari",
        role: "Hero",
        summary: "Public hero",
        description: "Safe lore",
        privateNotes: "SECRET_GM_TWIST_DO_NOT_LEAK",
        visibleToAI: true,
      },
      {
        id: "c2",
        category: "character",
        name: "HiddenVillain",
        role: "Spy",
        summary: "Hidden entry",
        description: "Secret identity",
        visibleToAI: false,
      },
    ];

    const ctx = buildNovelcrafterWorkshopLiveContext({
      storyId: "story-1",
      chapters: state.chapters,
      activeChapter: state.chapters[0],
      storyBible: state.storyBible,
    });

    expect(ctx.storyBibleSummary).toContain("Ari");
    expect(ctx.storyBibleSummary).not.toContain("SECRET_GM_TWIST_DO_NOT_LEAK");
    expect(ctx.storyBibleSummary).not.toContain("HiddenVillain");
    expect(ctx.selectedCodexLabels).toEqual(["Ari"]);
  });

  it("cancels active Live Brainstorm on story switch and blocks cross-story transcript writes", async () => {
    const state = createDefaultStoryState("Chapter 1");
    const editorRef = {
      current: {
        beginDictationAnchor: vi.fn(() => ({ from: 0, to: 0 })),
        applyDictationText: vi.fn((_a, _p, text: string) => text.length),
      } as unknown as ManuscriptEditorHandle,
    };
    const latestStateRef = { current: { ownerStoryId: "story-1", state } as StoryScopedState };
    const onAppend = vi.fn();

    const { result, rerender } = renderHook(
      ({ storyId, validStoryId }) =>
        useNovelcrafterVoiceBridge({
          storyId,
          validStoryId,
          chapters: state.chapters,
          activeChapter: state.chapters[0],
          storyBible: state.storyBible,
          editorHandleRef: editorRef,
          latestStateRef,
          isLoadLocked: false,
          onAppendWorkshopMessage: onAppend,
        }),
      { initialProps: { storyId: "story-1", validStoryId: "story-1" } }
    );

    act(() => result.current.openLiveBrainstorm());
    expect(result.current.liveBrainstormOpen).toBe(true);

    // Switch active story before Live ends -> closes modal and blocks stale write
    latestStateRef.current.ownerStoryId = "story-2";
    rerender({ storyId: "story-2", validStoryId: "story-2" });
    expect(result.current.liveBrainstormOpen).toBe(false);

    // Same story save returns true, mismatched ownerStoryId returns false and drops write
    latestStateRef.current.ownerStoryId = "story-1";
    let blockedResult: boolean | undefined;
    await act(async () => {
      blockedResult = await result.current.handleSaveWorkshopTranscript({
        sessionId: "11111111-1111-4111-8111-111111111111",
        model: "gemini-live-1",
        durationSec: 12,
        isByok: false,
        turns: [{ role: "assistant", content: "Plot twist idea", timestampMs: 1 }],
      });
    });
    expect(blockedResult).toBe(false);
    expect(onAppend).not.toHaveBeenCalled();

    latestStateRef.current.ownerStoryId = "story-2";
    let savedResult: boolean | undefined;
    await act(async () => {
      savedResult = await result.current.handleSaveWorkshopTranscript({
        sessionId: "22222222-2222-4222-8222-222222222222",
        model: "gemini-live-1",
        durationSec: 12,
        isByok: false,
        turns: [{ role: "assistant", content: "Valid story idea", timestampMs: 2 }],
      });
    });
    expect(savedResult).toBe(true);
    expect(onAppend).toHaveBeenCalledTimes(1);
  });

  it("clamps oversized live transcript turns to MAX_WORKSHOP_MESSAGE_CHARS and id <= 100", async () => {
    const state = createDefaultStoryState("Chapter 1");
    const editorRef = { current: null as ManuscriptEditorHandle | null };
    const latestStateRef = { current: { ownerStoryId: "story-1", state } as StoryScopedState };
    const onAppend = vi.fn();

    const { result } = renderHook(() =>
      useNovelcrafterVoiceBridge({
        storyId: "story-1",
        validStoryId: "story-1",
        chapters: state.chapters,
        activeChapter: state.chapters[0],
        storyBible: state.storyBible,
        editorHandleRef: editorRef,
        latestStateRef,
        isLoadLocked: false,
        onAppendWorkshopMessage: onAppend,
      })
    );

    await act(async () => {
      await result.current.handleSaveWorkshopTranscript({
        sessionId: "s".repeat(120),
        model: "gemini-live-1",
        durationSec: 60,
        isByok: false,
        turns: [
          {
            role: "assistant",
            content: "V".repeat(MAX_WORKSHOP_MESSAGE_CHARS + 500),
            timestampMs: 10,
          },
        ],
      });
    });

    expect(onAppend).toHaveBeenCalledTimes(1);
    const savedMsg = onAppend.mock.calls[0][0] as { id: string; content: string };
    expect(savedMsg.id.length).toBeLessThanOrEqual(100);
    expect(savedMsg.content.length).toBe(MAX_WORKSHOP_MESSAGE_CHARS);
  });
});
