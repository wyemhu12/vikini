// Chat scroll management hook
// Extracted from ChatApp.tsx for modularity

import { useRef, useCallback, useEffect, useState } from "react";
import { useChatStreamStore } from "@/lib/features/chat/chatStreamStore";

interface UseChatScrollOptions {
  isStreaming: boolean;
  streamingAssistant?: string | null;
  streamingGeneratedImagesCount?: number;
  renderedMessagesLength: number;
  lastGeneratedImage?: unknown;
  conversationId?: string | null;
}

export function useChatScroll({
  isStreaming,
  streamingAssistant,
  streamingGeneratedImagesCount = 0,
  renderedMessagesLength,
  lastGeneratedImage,
  conversationId,
}: UseChatScrollOptions) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const userScrollTimestampRef = useRef(0);
  const isTouchingRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);

  const [isAtBottom, setIsAtBottom] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);

  const cancelPendingAutoScroll = useCallback(() => {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const scheduleAutoScrollToBottom = useCallback(() => {
    if (!scrollRef.current || !shouldAutoScrollRef.current || isTouchingRef.current) return;
    const flushScroll = () => {
      rafIdRef.current = null;
      const el = scrollRef.current;
      if (!el || !shouldAutoScrollRef.current || isTouchingRef.current) return;
      el.scrollTop = el.scrollHeight;
      lastScrollTopRef.current = el.scrollTop;
    };
    if (typeof requestAnimationFrame === "function") {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = requestAnimationFrame(flushScroll);
    } else {
      flushScroll();
    }
  }, []);

  // Touch handlers for mobile scroll detection
  const handleTouchStart = useCallback(() => {
    isTouchingRef.current = true;
    cancelPendingAutoScroll();
  }, [cancelPendingAutoScroll]);

  const handleTouchEnd = useCallback(() => {
    isTouchingRef.current = false;
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (e.deltaY < 0) {
        shouldAutoScrollRef.current = false;
        userScrollTimestampRef.current = Date.now();
        cancelPendingAutoScroll();
      }
    },
    [cancelPendingAutoScroll]
  );

  const scrollToBottom = useCallback(
    (smooth = true) => {
      const el = scrollRef.current;
      if (!el) return;
      cancelPendingAutoScroll();
      shouldAutoScrollRef.current = true;
      setIsAtBottom(true);
      setUnreadCount(0);
      if (typeof el.scrollTo === "function") {
        el.scrollTo({
          top: el.scrollHeight,
          behavior: smooth ? "smooth" : "auto",
        });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    },
    [cancelPendingAutoScroll]
  );

  // Detect user scroll: if user scrolls UP, disable auto-scroll
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const currentScrollTop = el.scrollTop;
    const maxScrollTop = el.scrollHeight - el.clientHeight;
    const distanceFromBottom = maxScrollTop - currentScrollTop;

    // User scrolled UP (away from bottom) - use larger threshold for touch
    const scrollUpThreshold = isTouchingRef.current ? 48 : 24;
    if (currentScrollTop < lastScrollTopRef.current && distanceFromBottom > scrollUpThreshold) {
      shouldAutoScrollRef.current = false;
      userScrollTimestampRef.current = Date.now();
      cancelPendingAutoScroll();
    }

    // User scrolled back to bottom (within threshold)
    const bottomThreshold = isTouchingRef.current ? 40 : 20;
    const atBottom = distanceFromBottom <= bottomThreshold;
    setIsAtBottom(atBottom);

    if (atBottom) {
      shouldAutoScrollRef.current = true;
      setUnreadCount(0);
    }

    lastScrollTopRef.current = currentScrollTop;
  }, [cancelPendingAutoScroll]);

  // Reset state when switching conversations
  useEffect(() => {
    cancelPendingAutoScroll();
    shouldAutoScrollRef.current = true;
    setIsAtBottom(true);
    setUnreadCount(0);
  }, [conversationId, cancelPendingAutoScroll]);

  // Track unread messages when user is scrolled up
  const prevCountRef = useRef(renderedMessagesLength);
  useEffect(() => {
    if (renderedMessagesLength > prevCountRef.current) {
      const delta = renderedMessagesLength - prevCountRef.current;
      if (!isAtBottom) {
        setUnreadCount((c) => c + delta);
      } else {
        setUnreadCount(0);
      }
    }
    prevCountRef.current = renderedMessagesLength;
  }, [renderedMessagesLength, isAtBottom]);

  // Reset auto-scroll when starting a new stream (legacy prop path) - respect recent user scroll
  useEffect(() => {
    if (isStreaming && streamingAssistant === "") {
      const timeSinceUserScroll = Date.now() - userScrollTimestampRef.current;
      if (timeSinceUserScroll > 500) {
        shouldAutoScrollRef.current = true;
      }
    }
  }, [isStreaming, streamingAssistant]);

  // Auto-scroll during streaming via legacy props (coalesced with RAF)
  useEffect(() => {
    if (!isStreaming) return;
    if (streamingAssistant === undefined && streamingGeneratedImagesCount === 0) return;
    scheduleAutoScrollToBottom();
  }, [streamingAssistant, streamingGeneratedImagesCount, isStreaming, scheduleAutoScrollToBottom]);

  // Imperative store subscription so ChatApp never re-renders per token (D4-F01 / D4-F06)
  useEffect(() => {
    if (!isStreaming) return;
    const initial = useChatStreamStore.getState();
    if (initial.streamingAssistant === "") {
      const timeSinceUserScroll = Date.now() - userScrollTimestampRef.current;
      if (timeSinceUserScroll > 500) {
        shouldAutoScrollRef.current = true;
      }
    }
    return useChatStreamStore.subscribe((state, prevState) => {
      if (state.streamingAssistant === "" && prevState.streamingAssistant !== "") {
        const timeSinceUserScroll = Date.now() - userScrollTimestampRef.current;
        if (timeSinceUserScroll > 500) {
          shouldAutoScrollRef.current = true;
        }
      }
      if (
        state.streamingAssistant !== prevState.streamingAssistant ||
        state.streamingGeneratedImages.length !== prevState.streamingGeneratedImages.length
      ) {
        scheduleAutoScrollToBottom();
      }
    });
  }, [isStreaming, scheduleAutoScrollToBottom]);

  // Scroll to bottom when stream ends (if auto-scroll was not cancelled)
  useEffect(() => {
    if (!scrollRef.current) return;
    if (!isStreaming && shouldAutoScrollRef.current) {
      scheduleAutoScrollToBottom();
    }
  }, [renderedMessagesLength, isStreaming, lastGeneratedImage, scheduleAutoScrollToBottom]);

  useEffect(() => () => cancelPendingAutoScroll(), [cancelPendingAutoScroll]);

  return {
    scrollRef,
    handleScroll,
    handleWheel,
    handleTouchStart,
    handleTouchEnd,
    isAtBottom,
    unreadCount,
    scrollToBottom,
  };
}
