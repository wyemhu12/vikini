// /app/features/novelcrafter/hooks/useNovelcrafterStreamGuards.test.ts
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NovelcrafterStreamRunRegistry } from "@/lib/features/novelcrafter/streamRunRegistry";
import { useNovelcrafterStreamGuards } from "./useNovelcrafterStreamGuards";

const { mockFinishStreamRun, mockResetStreamStore } = vi.hoisted(() => ({
  mockFinishStreamRun: vi.fn(),
  mockResetStreamStore: vi.fn(),
}));

vi.mock("@/lib/features/novelcrafter/novelcrafterStreamStore", () => ({
  finishStreamRun: mockFinishStreamRun,
  useNovelcrafterStreamStore: Object.assign(
    (
      selector: (s: {
        finishStreamRun: typeof mockFinishStreamRun;
        resetStreamStore: typeof mockResetStreamStore;
      }) => unknown
    ) =>
      selector({
        finishStreamRun: mockFinishStreamRun,
        resetStreamStore: mockResetStreamStore,
      }),
    {
      getState: () => ({
        finishStreamRun: mockFinishStreamRun,
        resetStreamStore: mockResetStreamStore,
      }),
    }
  ),
}));

describe("useNovelcrafterStreamGuards (TC-W1-01)", () => {
  it("marks active run as manually stopped (allowing finalization) while unlocking UI immediately", () => {
    const registry = new NovelcrafterStreamRunRegistry();
    const runId = registry.startRun({
      targetStoryId: "story-1",
      targetChapterId: "ch-1",
      feature: "write",
    })!;
    const controller = new AbortController();
    const abortControllerRef = { current: controller as AbortController | null };
    const prevConversationIdRef = { current: "story-1" as string | null };
    const isPromotingStoryRef = { current: false };
    const setIsStreaming = vi.fn();
    const hasNotifiedStartedRef = { current: { runId, storyId: "story-1" } as unknown };

    const { result } = renderHook(
      ({ storyId }: { storyId: string | null }) =>
        useNovelcrafterStreamGuards({
          selectedConversationId: storyId,
          isStreaming: true,
          setIsStreaming,
          registry,
          abortControllerRef,
          prevConversationIdRef,
          isPromotingStoryRef,
          hasNotifiedStartedRef,
        }),
      { initialProps: { storyId: "story-1" as string | null } }
    );

    act(() => {
      result.current.stopStream();
    });

    expect(controller.signal.aborted).toBe(true);
    expect(setIsStreaming).toHaveBeenCalledWith(false);
    expect(mockFinishStreamRun).toHaveBeenCalledWith(runId, "stopped");
    expect(registry.isBusy()).toBe(false);
    expect(registry.completeRun(runId)).toEqual({
      shouldFinalize: true,
      wasActive: false,
      wasManuallyStopped: true,
    });
  });

  it("resets registry and clears hasNotifiedStartedRef on real story switch", () => {
    const registry = new NovelcrafterStreamRunRegistry();
    const runId = registry.startRun({
      targetStoryId: "story-1",
      targetChapterId: "ch-1",
      feature: "write",
    })!;
    const abortControllerRef = { current: null as AbortController | null };
    const prevConversationIdRef = { current: "story-1" as string | null };
    const isPromotingStoryRef = { current: false };
    const setIsStreaming = vi.fn();
    const hasNotifiedStartedRef = { current: { runId, storyId: "story-1" } as unknown };

    const { rerender } = renderHook(
      ({ storyId }: { storyId: string | null }) =>
        useNovelcrafterStreamGuards({
          selectedConversationId: storyId,
          isStreaming: true,
          setIsStreaming,
          registry,
          abortControllerRef,
          prevConversationIdRef,
          isPromotingStoryRef,
          hasNotifiedStartedRef,
        }),
      { initialProps: { storyId: "story-1" as string | null } }
    );

    rerender({ storyId: "story-2" });
    expect(registry.isBusy()).toBe(false);
    expect(registry.completeRun(runId).shouldFinalize).toBe(false);
    expect(hasNotifiedStartedRef.current).toBeNull();
  });
});
