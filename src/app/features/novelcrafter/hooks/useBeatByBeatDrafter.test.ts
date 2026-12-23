// /app/features/novelcrafter/hooks/useBeatByBeatDrafter.test.ts
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { useBeatByBeatDrafter } from "./useBeatByBeatDrafter";

const { runStreamMock } = vi.hoisted(() => ({
  runStreamMock: vi.fn(),
}));

vi.mock("../utils/storyWizardStream", () => ({
  runNovelcrafterWizardStream: runStreamMock,
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (k: string) => k,
  }),
}));

describe("useBeatByBeatDrafter", () => {
  beforeEach(() => {
    runStreamMock.mockReset();
  });

  it("drafts all remaining beats sequentially and saves streamed prose + snapshot", async () => {
    runStreamMock
      .mockImplementationOnce(async ({ onToken }: { onToken?: (s: string) => void }) => {
        onToken?.("Đoạn một.");
        return "Đoạn một.";
      })
      .mockImplementationOnce(async ({ onToken }: { onToken?: (s: string) => void }) => {
        onToken?.("Đoạn hai.");
        return "Đoạn hai.";
      });

    const state = createDefaultStoryState();
    const chapter = {
      ...state.chapters[0],
      scenes: "- Beat 1: Mở đầu\n- Beat 2: Cao trào",
      content: "Mở bài.",
    };
    const onUpdateChapter = vi.fn();
    const onBump = vi.fn();
    const onSnapshot = vi.fn();

    const { result } = renderHook(() =>
      useBeatByBeatDrafter({
        storyId: "11111111-1111-4111-8111-111111111111",
        chapter,
        storyBible: { ...state.storyBible, targetChapterWords: 3000 },
        selectedModel: state.selectedModel,
        routing: state.routing,
        getFreshChapterProse: () => chapter.content,
        onUpdateChapter,
        onBumpExternalSyncRevision: onBump,
        onCreateSnapshot: onSnapshot,
      })
    );

    await act(async () => {
      await result.current.draftAllRemainingBeats(0);
    });

    expect(onSnapshot).toHaveBeenCalledTimes(1);
    expect(runStreamMock).toHaveBeenCalledTimes(2);
    expect(onUpdateChapter).toHaveBeenLastCalledWith("ch-1", {
      content: "Mở bài.\n\nĐoạn một.\n\nĐoạn hai.",
    });
    expect(result.current.completedCount).toBe(2);
    expect(onBump).toHaveBeenCalled();
  });
});
