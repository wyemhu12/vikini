// /app/features/novelcrafter/hooks/useCodexAutoExtract.test.ts
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { useCodexAutoExtract } from "./useCodexAutoExtract";

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

describe("useCodexAutoExtract (A2-15)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("TC-W3-10 / NP-W3-04: keeps isScanning true while scan #2 is running even after scan #1 aborts and settles", async () => {
    let rejectScan1!: (err: unknown) => void;
    let resolveScan2!: (res: unknown) => void;

    const fetchMock = vi
      .fn()
      .mockImplementationOnce((_url: string, init?: { signal?: AbortSignal }) => {
        return new Promise((_resolve, reject) => {
          rejectScan1 = reject;
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      })
      .mockImplementationOnce(() => {
        return new Promise((resolve) => {
          resolveScan2 = resolve;
        });
      });
    vi.stubGlobal("fetch", fetchMock);

    const defaultChapter = {
      ...createDefaultStoryState().chapters[0],
      id: "ch-1",
      title: "C1",
      content: "Prose",
    };

    const { result } = renderHook(() =>
      useCodexAutoExtract({
        conversationId: "conv-1",
        ensureActiveStory: vi.fn().mockResolvedValue("conv-1"),
        model: "gemini-3.8-flash",
        activeChapterId: "ch-1",
        chapters: [defaultChapter],
        existingEntries: [],
        onCommitEntries: vi.fn(),
        successMessageTemplate: (count) => `Added ${count}`,
        fallbackErrorMessage: "Scan failed",
      })
    );

    let p1!: Promise<void>;
    let p2!: Promise<void>;
    act(() => {
      p1 = result.current.runScan("chapter");
    });
    expect(result.current.isScanning).toBe(true);

    act(() => {
      p2 = result.current.runScan("story");
    });
    // Wait for scan #1 AbortError handler & finally to settle
    await act(async () => {
      rejectScan1(Object.assign(new Error("Aborted"), { name: "AbortError" }));
      await p1;
    });

    // Scan #2 is still running -> isScanning MUST still be true!
    expect(result.current.isScanning).toBe(true);
    expect(result.current.errorMessage).toBeNull();

    // Now resolve scan #2
    await act(async () => {
      resolveScan2({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            proposals: {
              newEntries: [
                {
                  tempId: "t1",
                  category: "character",
                  name: "Minh",
                  aliases: [],
                  summary: "Hero",
                },
              ],
              updates: [],
            },
            truncatedChaptersCount: 0,
          },
        }),
      });
      await p2;
    });

    expect(result.current.isScanning).toBe(false);
    expect(result.current.proposals?.newEntries).toHaveLength(1);
  });

  it("TC-W2-13: clears proposals and aborts scan on story switch, but preserves scan during genuine draft promotion", async () => {
    let signalForStory1: AbortSignal | undefined;
    const fetchMock = vi.fn((_url: string, init?: { signal?: AbortSignal }) => {
      signalForStory1 = init?.signal;
      return new Promise(() => {});
    });
    vi.stubGlobal("fetch", fetchMock);

    const chapter = {
      ...createDefaultStoryState().chapters[0],
      id: "ch-1",
      title: "C1",
      content: "Prose",
    };

    const rerenderRef = { current: (_props: { conversationId: string | null }) => {} };
    const { result, rerender } = renderHook(
      ({ conversationId }: { conversationId: string | null }) =>
        useCodexAutoExtract({
          conversationId,
          ensureActiveStory: vi.fn(async () => {
            rerenderRef.current({ conversationId: "promoted-1" });
            return "promoted-1";
          }),
          model: "gemini-3.8-flash",
          activeChapterId: "ch-1",
          chapters: [chapter],
          existingEntries: [],
          onCommitEntries: vi.fn(),
          successMessageTemplate: (count) => `Added ${count}`,
          fallbackErrorMessage: "Scan failed",
        }),
      { initialProps: { conversationId: null as string | null } }
    );
    rerenderRef.current = rerender;

    await act(async () => {
      void result.current.runScan("chapter");
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.isScanning).toBe(true);
    expect(signalForStory1?.aborted).toBe(false);

    // Switching to another existing story MUST abort scan
    rerender({ conversationId: "story-other" });
    expect(signalForStory1?.aborted).toBe(true);
    expect(result.current.isScanning).toBe(false);
    expect(result.current.proposals).toBeNull();
  });
});
