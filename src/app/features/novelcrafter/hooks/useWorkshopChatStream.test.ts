// /app/features/novelcrafter/hooks/useWorkshopChatStream.test.ts
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import type { StoryScopedState } from "@/lib/features/novelcrafter/streamTargetGuard";
import { useWorkshopChatStream } from "./useWorkshopChatStream";

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
  },
}));

describe("useWorkshopChatStream (TC-06a)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("aborts in-flight stream when switching stories and never leaks Story A reply into Story B", async () => {
    const stateA = createDefaultStoryState("Chương 1");
    const latestStateRef: { current: StoryScopedState } = {
      current: { ownerStoryId: "11111111-1111-4111-8111-111111111111", state: stateA },
    };
    const onAppendMessage = vi.fn();

    let capturedSignal: AbortSignal | undefined;
    let pushSecondChunk!: () => void;
    const secondChunkGate = new Promise<void>((res) => {
      pushSecondChunk = res;
    });

    const encoder = new TextEncoder();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(encoder.encode('event: meta\ndata: {"model":"gemini-2.5-flash"}\n\n'));
          controller.enqueue(encoder.encode('event: token\ndata: {"t":"Ý tưởng Story A"}\n\n'));
          await secondChunkGate;
          if (!capturedSignal?.aborted) {
            controller.enqueue(encoder.encode('event: done\ndata: {"finishReason":"stop"}\n\n'));
          }
          controller.close();
        },
      });
      return Promise.resolve(
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      (props: { storyId: string }) =>
        useWorkshopChatStream({
          selectedConversationId: props.storyId,
          ensureStoryConversation: async () => props.storyId,
          latestStateRef,
          selectedModel: stateA.selectedModel,
          routing: stateA.routing,
          storyBible: stateA.storyBible,
          chapters: stateA.chapters,
          activeChapter: stateA.chapters[0],
          previousChapterSummaries: "",
          existingMessages: [],
          onAppendMessage,
        }),
      { initialProps: { storyId: "11111111-1111-4111-8111-111111111111" } }
    );

    let sendPromise!: Promise<boolean>;
    act(() => {
      sendPromise = result.current.sendMessage("Gợi ý cảnh mở đầu?", {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: [],
      });
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.isStreaming).toBe(true);
    expect(onAppendMessage).toHaveBeenCalledTimes(1); // Only the user message for Story A

    // Switch to Story B before stream A finishes
    latestStateRef.current = {
      ownerStoryId: "22222222-2222-4222-8222-222222222222",
      state: createDefaultStoryState("Chương 1 Story B"),
    };
    rerender({ storyId: "22222222-2222-4222-8222-222222222222" });

    expect(capturedSignal?.aborted).toBe(true);
    expect(result.current.isStreaming).toBe(false);

    pushSecondChunk();
    await act(async () => {
      await sendPromise;
    });

    // Assistant reply from Story A MUST NEVER be appended to Story B
    expect(onAppendMessage).toHaveBeenCalledTimes(1);
    expect(onAppendMessage).toHaveBeenCalledWith(expect.objectContaining({ role: "user" }));
  });

  it("TC-W2-10: keeps stream alive during genuine draft promotion (null -> newId) and sends flushed prose", async () => {
    const state = createDefaultStoryState("Chương 1");
    state.chapters[0].content = "Stale prose";
    const latestStateRef: { current: StoryScopedState } = {
      current: { ownerStoryId: null, state },
    };
    const onAppendMessage = vi.fn();
    let capturedBody = "";
    let capturedSignal: AbortSignal | undefined;
    let releaseStream!: () => void;
    const streamGate = new Promise<void>((res) => {
      releaseStream = res;
    });
    const encoder = new TextEncoder();
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        capturedBody = String(init?.body ?? "");
        capturedSignal = init?.signal ?? undefined;
        const body = new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(encoder.encode('event: token\ndata: {"t":"Promoted reply"}\n\n'));
            await streamGate;
            controller.enqueue(encoder.encode('event: done\ndata: {"finishReason":"stop"}\n\n'));
            controller.close();
          },
        });
        return Promise.resolve(
          new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } })
        );
      })
    );

    const rerenderRef = { current: (_props: { storyId: string | null }) => {} };
    const { result, rerender } = renderHook(
      (props: { storyId: string | null }) =>
        useWorkshopChatStream({
          selectedConversationId: props.storyId,
          ensureStoryConversation: async () => {
            latestStateRef.current = { ownerStoryId: "new-story-id", state };
            rerenderRef.current({ storyId: "new-story-id" });
            return "new-story-id";
          },
          latestStateRef,
          selectedModel: state.selectedModel,
          routing: state.routing,
          storyBible: state.storyBible,
          chapters: state.chapters,
          activeChapter: state.chapters[0],
          previousChapterSummaries: "",
          existingMessages: [],
          onAppendMessage,
          getFreshChapterProse: () => "Freshly flushed workshop prose",
        }),
      { initialProps: { storyId: null as string | null } }
    );
    rerenderRef.current = rerender;

    let sendPromise!: Promise<boolean>;
    await act(async () => {
      sendPromise = result.current.sendMessage("Xin gợi ý", {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: [],
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(capturedSignal?.aborted).toBe(false);
    expect(JSON.parse(capturedBody).chapterProse).toBe("Freshly flushed workshop prose");

    releaseStream();
    await act(async () => {
      expect(await sendPromise).toBe(true);
    });
    expect(onAppendMessage).toHaveBeenCalledTimes(2);
    expect(onAppendMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ role: "assistant", content: "Promoted reply" })
    );
  });

  it("TC-D3-10: buildWorkshopFullOutlineText uses language-neutral Summary label", async () => {
    const { buildWorkshopFullOutlineText } = await import("./useWorkshopChatStream");
    const state = createDefaultStoryState("Chapter 1");
    const outline = buildWorkshopFullOutlineText([
      {
        ...state.chapters[0],
        actTitle: "Act I",
        summary: "An alibi unravels in the rain.",
        scenes: "- Scene 1",
      },
      {
        ...state.chapters[0],
        id: "ch-2",
        title: "Chapter 2",
        summary: "",
        scenes: "",
      },
    ]);
    expect(outline).toContain(
      "1. [Act I] Chapter 1\nSummary: An alibi unravels in the rain.\n- Scene 1"
    );
    expect(outline).not.toContain("Tóm tắt:");
    expect(outline).toContain("2. Chapter 2");
  });

  it("D4-F02: coalesces multiple SSE chunks within one animation frame and cancels cleanly on abort", async () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    const cancelRaf = vi.fn();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.stubGlobal("cancelAnimationFrame", cancelRaf);

    const state = createDefaultStoryState("Chương 1");
    const latestStateRef: { current: StoryScopedState } = {
      current: { ownerStoryId: "story-raf", state },
    };
    const onAppendMessage = vi.fn();
    const encoder = new TextEncoder();
    let releaseStream!: () => void;
    const streamGate = new Promise<void>((res) => {
      releaseStream = res;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        const body = new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(encoder.encode('event: thinking\ndata: {"t":"Plan "}\n\n'));
            controller.enqueue(encoder.encode('event: token\ndata: {"t":"Hello "}\n\n'));
            controller.enqueue(encoder.encode('event: token\ndata: {"t":"RAF"}\n\n'));
            await streamGate;
            controller.enqueue(encoder.encode('event: done\ndata: {"finishReason":"stop"}\n\n'));
            controller.close();
          },
        });
        return Promise.resolve(
          new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } })
        );
      })
    );

    const { result } = renderHook(() =>
      useWorkshopChatStream({
        selectedConversationId: "story-raf",
        ensureStoryConversation: async () => "story-raf",
        latestStateRef,
        selectedModel: state.selectedModel,
        routing: state.routing,
        storyBible: state.storyBible,
        chapters: state.chapters,
        activeChapter: state.chapters[0],
        previousChapterSummaries: "",
        existingMessages: [],
        onAppendMessage,
      })
    );

    let sendPromise!: Promise<boolean>;
    act(() => {
      sendPromise = result.current.sendMessage("Prompt RAF", {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: [],
      });
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(rafCallbacks.length).toBeGreaterThanOrEqual(1);
    act(() => {
      const cb = rafCallbacks.shift();
      cb?.(16);
    });
    expect(result.current.streamingText).toBe("Hello RAF");
    expect(result.current.streamingThinking).toBe("Plan ");

    releaseStream();
    await act(async () => {
      await sendPromise;
    });
    expect(onAppendMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ role: "assistant", content: "Hello RAF", thinking: "Plan" })
    );

    // Abort mid-stream while a RAF frame is queued -> must cancel pending RAF without flushing
    let releaseAbortStream!: () => void;
    const abortGate = new Promise<void>((res) => {
      releaseAbortStream = res;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        const body = new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(encoder.encode('event: token\ndata: {"t":"Drop me"}\n\n'));
            await abortGate;
            controller.close();
          },
        });
        return Promise.resolve(
          new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } })
        );
      })
    );
    let abortedPromise!: Promise<boolean>;
    act(() => {
      abortedPromise = result.current.sendMessage("Prompt Abort RAF", {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: [],
      });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    act(() => {
      result.current.stopStream();
    });
    expect(cancelRaf).toHaveBeenCalled();
    expect(result.current.streamingText).toBe("");
    releaseAbortStream();
    await act(async () => {
      await abortedPromise;
    });
  });
});
