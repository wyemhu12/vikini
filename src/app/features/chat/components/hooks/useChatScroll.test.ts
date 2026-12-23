import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { useChatScroll } from "./useChatScroll";

describe("useChatScroll (TC-03d)", () => {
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
    expect(container.scrollTop).toBe(1390);
  });

  it("TC-16d: auto-scrolls when streamingGeneratedImagesCount increases", () => {
    const { result, rerender } = renderHook(
      ({ count }) =>
        useChatScroll({
          isStreaming: true,
          streamingAssistant: "",
          streamingGeneratedImagesCount: count,
          renderedMessagesLength: 2,
          lastGeneratedImage: null,
        }),
      { initialProps: { count: 0 } }
    );

    const container = createMockContainer(1000, 1600, 600);
    (result.current.scrollRef as { current: HTMLDivElement | null }).current = container;
    Object.defineProperty(container, "scrollHeight", { value: 2100, configurable: true });

    rerender({ count: 1 });
    expect(container.scrollTop).toBe(2100);
  });
});
