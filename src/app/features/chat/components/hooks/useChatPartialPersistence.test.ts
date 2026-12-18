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
});
