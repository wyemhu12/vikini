import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatFrontendMessage } from "@/lib/features/chat/streamProtocol";
import {
  useChatPartialPersistence,
  type UseChatPartialPersistenceParams,
} from "./useChatPartialPersistence";

function makeParams(): UseChatPartialPersistenceParams {
  return {
    selectedConversationId: "conv-1",
    activeConvIdRef: { current: "conv-1" },
    isUnmountedRef: { current: false },
    messagesRef: { current: [] },
    streamingAssistantRef: { current: "" },
    accumulatedAssistantRef: { current: "" },
    accumulatedThinkingRef: { current: "" },
    currentClientMessageIdRef: { current: null },
    localSourcesRef: { current: [] },
    localRagSourcesRef: { current: [] },
    localUrlContextRef: { current: [] },
    emptyAnswerReasonRef: { current: null },
    thinkingStatsSnapshotRef: { current: null },
    setMessages: vi.fn(),
    setContextMessagesCount: vi.fn(),
    setIsStreaming: vi.fn(),
    setStreamingAssistant: vi.fn(),
    setStreamingThinking: vi.fn(),
    setStreamingLocalProgress: vi.fn(),
    setStreamingActivity: vi.fn(),
    setStreamingSources: vi.fn(),
    setStreamingRagSources: vi.fn(),
    setStreamingUrlContext: vi.fn(),
    stopTypewriter: vi.fn(),
    markAnswer: vi.fn(),
  };
}

describe("useChatPartialPersistence (TC-A1-14)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("allows retrySave when content is empty but meta.reasoning is non-empty", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { message: { id: "msg-saved" }, alreadyComplete: false } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const params = makeParams();
    const { result } = renderHook(() => useChatPartialPersistence(params));

    const reasoningOnlyMsg: ChatFrontendMessage = {
      id: "temp-c1",
      role: "assistant",
      content: "",
      meta: {
        clientMessageId: "c1",
        reasoning: "Step 1: analyzing root cause",
        saveFailed: true,
      },
    };

    await act(async () => {
      await result.current.retrySave(reasoningOnlyMsg);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/messages",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"clientMessageId":"c1"'),
      })
    );
  });

  it("skips retrySave when both content and meta.reasoning are empty", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const params = makeParams();
    const { result } = renderHook(() => useChatPartialPersistence(params));

    const emptyMsg: ChatFrontendMessage = {
      id: "temp-c2",
      role: "assistant",
      content: "",
      meta: { clientMessageId: "c2" },
    };

    await act(async () => {
      await result.current.retrySave(emptyMsg);
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("TC-16b: resets generatedImages in both finalizeAssistantMessage branches and avoids empty POST / 8s hang on stop-before-text", async () => {
    vi.useFakeTimers();
    try {
      const sampleImg = {
        url: "https://signed.example/partial.png",
        storagePath: "u1/c1/gen-p.png",
        prompt: "Neon street",
        model: "chroma",
      };
      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (String(url).startsWith("/api/conversations?id=")) {
          return {
            ok: true,
            json: async () => ({
              data: {
                messages: [
                  {
                    id: "real-db-id",
                    role: "assistant",
                    content: "",
                    meta: { clientMessageId: "c-img", generatedImages: [sampleImg] },
                  },
                ],
              },
            }),
          };
        }
        return { ok: false, json: async () => ({}) };
      });
      vi.stubGlobal("fetch", fetchMock);

      const localGeneratedImagesRef = { current: [sampleImg] };
      const setStreamingGeneratedImages = vi.fn();
      const params: UseChatPartialPersistenceParams = {
        ...makeParams(),
        currentClientMessageIdRef: { current: "c-img" },
        localGeneratedImagesRef,
        setStreamingGeneratedImages,
      };
      const { result } = renderHook(() => useChatPartialPersistence(params));

      // Empty branch resets generatedImages
      localGeneratedImagesRef.current = [];
      await act(async () => {
        await result.current.finalizeAssistantMessage("aborted", "conv-1");
      });
      expect(setStreamingGeneratedImages).toHaveBeenCalledWith([]);

      // Image-only partial branch skips POST /api/messages and reloads instead
      localGeneratedImagesRef.current = [sampleImg];
      let finalizePromise!: Promise<void>;
      act(() => {
        finalizePromise = result.current.finalizeAssistantMessage("aborted", "conv-1");
      });
      expect(localGeneratedImagesRef.current).toEqual([]);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1100);
        await finalizePromise;
      });
      expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/messages")).toBe(false);
      expect(fetchMock.mock.calls.some((c) => String(c[0]).startsWith("/api/conversations"))).toBe(
        true
      );

      // waitForPartialMessageSaved polls reload cleanly without 8s stall or empty POST
      params.messagesRef.current = [
        {
          id: "real-db-id",
          role: "assistant",
          content: "",
          meta: { clientMessageId: "c-img", generatedImages: [sampleImg] },
        },
      ];
      let saved = false;
      await act(async () => {
        const p = result.current.waitForPartialMessageSaved({
          id: "temp-c-img",
          role: "assistant",
          content: "",
          meta: { clientMessageId: "c-img", generatedImages: [sampleImg] },
        });
        await vi.advanceTimersByTimeAsync(350);
        saved = await p;
      });
      expect(saved).toBe(true);
      expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/messages")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
