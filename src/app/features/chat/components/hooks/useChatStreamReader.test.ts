import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useChatStreamReader, type UseChatStreamReaderParams } from "./useChatStreamReader";

function makeParams(): UseChatStreamReaderParams {
  return {
    activeConvIdRef: { current: "conv-1" },
    prevConversationIdRef: { current: "conv-1" },
    localSourcesRef: { current: [] },
    localRagSourcesRef: { current: [] },
    localUrlContextRef: { current: [] },
    hasStreamErrorRef: { current: false },
    lastStreamErrorRef: { current: null },
    accumulatedThinkingRef: { current: "" },
    emptyAnswerReasonRef: { current: null },
    setStreamingSources: vi.fn(),
    setStreamingRagSources: vi.fn(),
    setStreamingUrlContext: vi.fn(),
    setStreamingThinking: vi.fn(),
    setStreamingLocalProgress: vi.fn(),
    setStreamingActivity: vi.fn(),
    setStreamError: vi.fn(),
    startTypewriter: vi.fn(),
    appendToTypewriterBuffer: vi.fn(),
    markThinking: vi.fn(),
    markAnswer: vi.fn(),
    t: (k) => String(k),
  };
}

describe("useChatStreamReader (TC-A1-14)", () => {
  it("always calls reader.releaseLock() on normal stream completion", async () => {
    const encoder = new TextEncoder();
    const releaseLock = vi.fn();
    let reads = 0;
    const reader = {
      read: vi.fn(async () => {
        reads += 1;
        if (reads === 1) {
          return {
            done: false,
            value: encoder.encode('event: token\ndata: {"t":"Hi"}\n\n'),
          };
        }
        return { done: true, value: undefined };
      }),
      releaseLock,
    } as unknown as ReadableStreamDefaultReader<Uint8Array>;

    const params = makeParams();
    const { result } = renderHook(() => useChatStreamReader(params));

    await act(async () => {
      await result.current.processStreamResponse(reader, { current: [] }, { current: [] });
    });

    expect(params.appendToTypewriterBuffer).toHaveBeenCalledWith("Hi");
    expect(releaseLock).toHaveBeenCalledTimes(1);
  });

  it("always calls reader.releaseLock() when reader.read() rejects mid-stream", async () => {
    const releaseLock = vi.fn();
    const reader = {
      read: vi.fn().mockRejectedValue(new Error("stream reset")),
      releaseLock,
    } as unknown as ReadableStreamDefaultReader<Uint8Array>;

    const params = makeParams();
    const { result } = renderHook(() => useChatStreamReader(params));

    await expect(
      result.current.processStreamResponse(reader, { current: [] }, { current: [] })
    ).rejects.toThrow("stream reset");

    expect(releaseLock).toHaveBeenCalledTimes(1);
  });

  it("TC-16a: pushes valid generatedImage SSE meta events to local ref and state", async () => {
    const encoder = new TextEncoder();
    const img = {
      url: "https://signed.example/chat-1.png",
      storagePath: "u1/c1/gen-1.png",
      prompt: "Forest cabin",
      model: "qwen-image-3-uncensored",
    };
    let reads = 0;
    const reader = {
      read: vi.fn(async () => {
        reads += 1;
        if (reads === 1) {
          return {
            done: false,
            value: encoder.encode(
              `event: meta\ndata: ${JSON.stringify({ type: "generatedImage", image: img })}\n\n`
            ),
          };
        }
        return { done: true, value: undefined };
      }),
      releaseLock: vi.fn(),
    } as unknown as ReadableStreamDefaultReader<Uint8Array>;

    const localGeneratedImagesRef = { current: [] as (typeof img)[] };
    const setStreamingGeneratedImages = vi.fn();
    const params = {
      ...makeParams(),
      localGeneratedImagesRef,
      setStreamingGeneratedImages,
    };
    const { result } = renderHook(() => useChatStreamReader(params));
    await act(async () => {
      await result.current.processStreamResponse(reader, { current: [] }, { current: [] });
    });

    expect(localGeneratedImagesRef.current).toEqual([img]);
    expect(setStreamingGeneratedImages).toHaveBeenCalledTimes(1);
  });

  it("D4-F02 / D4-F07: batches thinking chunks via RAF, flushes before token transition, and records telemetry", async () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());

    const encoder = new TextEncoder();
    const reader = {
      read: vi
        .fn()
        .mockResolvedValueOnce({
          done: false,
          value: encoder.encode(
            'event: thinking\ndata: {"thinking":"Step 1 "}\n\nevent: thinking\ndata: {"thinking":"Step 2"}\n\nevent: token\ndata: {"t":"Answer"}\n\n'
          ),
        })
        .mockResolvedValueOnce({ done: true, value: undefined }),
      releaseLock: vi.fn(),
    } as unknown as ReadableStreamDefaultReader<Uint8Array>;

    const perfTracker = {
      markRequestStart: vi.fn(),
      markFirstThinking: vi.fn(),
      markToken: vi.fn(),
      finish: vi.fn().mockReturnValue(null),
    };
    const params = { ...makeParams(), perfTrackerRef: { current: perfTracker } };
    const { result } = renderHook(() => useChatStreamReader(params));

    await act(async () => {
      await result.current.processStreamResponse(reader, { current: [] }, { current: [] });
    });

    expect(params.accumulatedThinkingRef.current).toBe("Step 1 Step 2");
    expect(params.markThinking).toHaveBeenCalledTimes(1);
    expect(params.markThinking).toHaveBeenCalledWith("Step 1 Step 2");
    expect(params.markAnswer).toHaveBeenCalled();
    expect(perfTracker.markFirstThinking).toHaveBeenCalledTimes(2);
    expect(perfTracker.markToken).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });
});
