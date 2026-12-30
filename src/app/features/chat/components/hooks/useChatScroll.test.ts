import { renderHook, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChatStreamStore } from "@/lib/features/chat/chatStreamStore";
import { useChatScroll } from "./useChatScroll";

describe("useChatScroll (TC-03d / D4-F01 / D4-F06)", () => {
  let rafQueue: Map<number, FrameRequestCallback>;
  let nextRafId: number;
  let cancelRafSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    useChatStreamStore.getState().resetStreamingState(null, null);
    rafQueue = new Map();
    nextRafId = 1;
    cancelRafSpy = vi.fn((id: number) => {
      rafQueue.delete(id);
    });
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", cancelRafSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const flushRaf = () => {
    const callbacks = Array.from(rafQueue.values());
    rafQueue.clear();
    for (const cb of callbacks) cb(16);
  };

  const createMockContainer = (scrollTop = 1000, scrollHeight = 1600, clientHeight = 600) => {
    const el = document.createElement("div");
    Object.defineProperty(el, "scrollHeight", { value: scrollHeight, configurable: true });
    Object.defineProperty(el, "clientHeight", { value: clientHeight, configurable: true });
    el.scrollTop = scrollTop;
    el.scrollTo = vi.fn((opts) => {
      if (typeof opts === "object" && opts.top !== undefined) {
        el.scrollTop = opts.top;
      }
    });
    return el;
  };

  it("manages isAtBottom, unread counter and scrollToBottom correctly", () => {
    const { result, rerender } = renderHook(
      ({ length, isStreaming }) =>
        useChatScroll({
          isStreaming,
          streamingAssistant: null,
          renderedMessagesLength: length,
          lastGeneratedImage: null,
        }),
      {
        initialProps: { length: 10, isStreaming: false },
      }
    );

    // Attach mock element
    const container = createMockContainer(1000, 1600, 600); // 1600 - 600 = 1000 -> at bottom
    (result.current.scrollRef as { current: HTMLDivElement | null }).current = container;

    // (1) Container starts at bottom
    act(() => {
      result.current.handleScroll();
    });
    expect(result.current.isAtBottom).toBe(true);
    expect(result.current.unreadCount).toBe(0);

    // (2) User scrolls up to middle (scrollTop = 500)
    container.scrollTop = 500;
    act(() => {
      result.current.handleScroll();
    });
    expect(result.current.isAtBottom).toBe(false);

    // (3) Add new messages while scrolled up
    rerender({ length: 12, isStreaming: false });
    expect(result.current.isAtBottom).toBe(false);
    expect(result.current.unreadCount).toBe(2);

    // (4) Call scrollToBottom()
    act(() => {
      result.current.scrollToBottom();
    });
    expect(container.scrollTo).toHaveBeenCalled();
    expect(result.current.isAtBottom).toBe(true);
    expect(result.current.unreadCount).toBe(0);
  });

  it("TC-W3-07 (A1-15): disables auto-scroll immediately on upward wheel event or 30px upward scroll while streaming", () => {
    const { result, rerender } = renderHook(
      ({ assistant, isStreaming }) =>
        useChatScroll({
          isStreaming,
          streamingAssistant: assistant,
          renderedMessagesLength: 4,
          lastGeneratedImage: null,
        }),
      { initialProps: { assistant: "Hello" as string | null, isStreaming: true } }
    );

    const container = createMockContainer(1400, 2000, 600);
    (result.current.scrollRef as { current: HTMLDivElement | null }).current = container;

    // 1. Scroll down sync, then scroll up 30px (> 24px threshold)
    act(() => {
      result.current.handleScroll();
    });
    container.scrollTop = 1370;
    act(() => {
      result.current.handleScroll();
    });

    // Next streamed token should NOT snap scrollTop back to 2000
    rerender({ assistant: "Hello world", isStreaming: true });
    act(() => {
      flushRaf();
    });
    expect(container.scrollTop).toBe(1370);

    // 2. Re-enable auto-scroll via scrollToBottom, then wheel up (deltaY < 0)
    act(() => {
      result.current.scrollToBottom(false);
    });
    expect(result.current.isAtBottom).toBe(true);

    act(() => {
      result.current.handleWheel({ deltaY: -40 } as React.WheelEvent<HTMLDivElement>);
    });
    container.scrollTop = 1390;
    rerender({ assistant: "Hello world more tokens", isStreaming: true });
    act(() => {
      flushRaf();
    });
    expect(container.scrollTop).toBe(1390);
  });

  it("TC-16d (D4-F06): coalesces store-driven streaming updates into a single RAF scroll and cancels on wheel-up/unmount", () => {
    const { result, unmount } = renderHook(() =>
      useChatScroll({
        isStreaming: true,
        renderedMessagesLength: 2,
        lastGeneratedImage: null,
      })
    );

    const container = createMockContainer(1000, 2100, 600);
    (result.current.scrollRef as { current: HTMLDivElement | null }).current = container;

    act(() => {
      useChatStreamStore.getState().setStreamingAssistant("tok1");
      useChatStreamStore.getState().setStreamingAssistant("tok1 tok2");
      useChatStreamStore
        .getState()
        .setStreamingGeneratedImages([
          { url: "https://signed/a.png", storagePath: "u1/c1/a.png", prompt: "Cat", model: "flux" },
        ]);
    });

    expect(rafQueue.size).toBe(1);
    act(() => {
      flushRaf();
    });
    expect(container.scrollTop).toBe(2100);

    act(() => {
      useChatStreamStore.getState().setStreamingAssistant("tok3");
    });
    expect(rafQueue.size).toBe(1);
    act(() => {
      result.current.handleWheel({ deltaY: -10 } as React.WheelEvent<HTMLDivElement>);
    });
    expect(cancelRafSpy).toHaveBeenCalled();
    expect(rafQueue.size).toBe(0);

    unmount();
  });
});
