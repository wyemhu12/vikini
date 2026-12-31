import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { ChatMessagesArea } from "./ChatMessagesArea";
import { useChatStreamStore } from "@/lib/features/chat/chatStreamStore";
import type { FrontendMessage, FrontendConversation } from "../hooks/useConversation";

// Track memoized ChatBubble render counts per message ID to verify 60fps stability (TC-W2B-06)
const bubbleRenderCounts = new Map<string, number>();

// Mock ChatBubble using React.memo to mirror real memoization behavior
vi.mock("./ChatBubble", () => {
  const MemoMockBubble = React.memo(function MockChatBubble({
    message,
    isStreaming,
    regenerating,
  }: {
    message: FrontendMessage;
    isStreaming?: boolean;
    regenerating?: boolean;
    onRegenerate?: unknown;
    onContinue?: unknown;
    onRetrySave?: unknown;
    onRegenerateLowerThinking?: unknown;
    onSpeak?: unknown;
  }) {
    const key = message.id || "no-id";
    bubbleRenderCounts.set(key, (bubbleRenderCounts.get(key) ?? 0) + 1);
    return (
      <div
        data-testid="chat-bubble"
        data-role={message.role}
        data-is-streaming={String(Boolean(isStreaming))}
        data-regenerating={String(Boolean(regenerating))}
        data-model={(message.meta as Record<string, unknown> | undefined)?.model || ""}
      >
        {message.content}
      </div>
    );
  });
  return {
    default: MemoMockBubble,
    ChatBubble: MemoMockBubble,
  };
});

describe("ChatMessagesArea", () => {
  beforeEach(() => {
    useChatStreamStore.getState().resetStreamingState(null, null);
  });

  const defaultProps = {
    renderedMessages: [
      { id: "m1", role: "user", content: "Hello world" },
      { id: "m2", role: "assistant", content: "Hi there!" },
    ] as FrontendMessage[],
    currentConversation: {
      id: "conv-1",
      title: "Test Chat",
      model: "deepseek/deepseek-v4.1-flash",
    } as FrontendConversation,
    parentConversation: null,
    contextMessagesCount: 0,
    selectedConversationId: "conv-1",
    currentModel: "deepseek/deepseek-v4.1-flash",
    regenerating: false,
    isStreaming: false,
    branchingMessageId: null,
    handleRegenerate: vi.fn(),
    handleContinue: vi.fn(),
    retrySave: vi.fn(),
    handleEdit: vi.fn(),
    openDeleteMessageModal: vi.fn(),
    handleImageRegenerate: vi.fn(),
    handleImageEdit: vi.fn(),
    handleBranchMessage: vi.fn(),
    setSelectedConversationIdAndUrl: vi.fn(),
    tts: {
      speakMessage: vi.fn(),
      isMessageSpeaking: vi.fn().mockReturnValue(false),
    },
    tRaw: (key: string) => key,
  };

  it("renders messages list properly with .chat-message-cv on historical rows", () => {
    const { container } = render(<ChatMessagesArea {...defaultProps} />);

    const bubbles = screen.getAllByTestId("chat-bubble");
    expect(bubbles.length).toBe(2);
    expect(screen.getByText("Hello world")).toBeInTheDocument();
    expect(screen.getByText("Hi there!")).toBeInTheDocument();
    expect(container.querySelectorAll(".chat-message-cv")).toHaveLength(2);
  });

  it("renders origin breadcrumb when conversation has parentConversationId", () => {
    const props = {
      ...defaultProps,
      currentConversation: {
        id: "conv-2",
        title: "Branched Chat",
        parentConversationId: "conv-1",
        model: "deepseek/deepseek-v4.1-flash",
      } as FrontendConversation,
      parentConversation: {
        id: "conv-1",
        title: "Parent Chat",
      } as FrontendConversation,
    };

    render(<ChatMessagesArea {...props} />);

    expect(screen.getByText("Parent Chat")).toBeInTheDocument();
  });

  it("renders context messages notice when contextMessagesCount > 0", () => {
    const props = {
      ...defaultProps,
      contextMessagesCount: 3,
    };

    render(<ChatMessagesArea {...props} />);

    expect(screen.getByText("priorContextForAi")).toBeInTheDocument();
  });

  it("renders active streaming bubble via useChatStreamStore without .chat-message-cv", () => {
    useChatStreamStore.getState().setStreamingAssistant("Streaming chunk...");
    const { container } = render(<ChatMessagesArea {...defaultProps} isStreaming={true} />);

    const bubbles = screen.getAllByTestId("chat-bubble");
    expect(bubbles.length).toBe(3);
    expect(screen.getByText("Streaming chunk...")).toBeInTheDocument();

    // Stream bubble receives isStreaming=true and meta.model and is NOT wrapped in .chat-message-cv or role="log"
    const streamBubble = bubbles[2];
    expect(streamBubble.getAttribute("data-is-streaming")).toBe("true");
    expect(streamBubble.getAttribute("data-model")).toBe("deepseek/deepseek-v4.1-flash");
    expect(streamBubble.closest(".chat-message-cv")).toBeNull();
    expect(streamBubble.closest('[role="log"]')).toBeNull();
    expect(container.querySelectorAll(".chat-message-cv")).toHaveLength(2);

    const logRegion = screen.getByRole("log");
    expect(logRegion).toHaveAttribute("aria-live", "off");
    expect(logRegion.contains(bubbles[0])).toBe(true);
    expect(logRegion.contains(bubbles[1])).toBe(true);
    expect(logRegion.contains(streamBubble)).toBe(false);

    // Historical assistant bubble receives isStreaming=false and regenerating=false
    const historicalBubble = bubbles[1];
    expect(historicalBubble.getAttribute("data-is-streaming")).toBe("false");
    expect(historicalBubble.getAttribute("data-regenerating")).toBe("false");
  });

  it("TC-W2B-06 (D4-F01): historical memoized ChatBubbles do NOT re-render across streaming store updates", () => {
    bubbleRenderCounts.clear();
    const onRegenerateLowerThinking = vi.fn();
    useChatStreamStore.getState().setStreamingAssistant("Chunk 1");

    render(
      <ChatMessagesArea
        {...defaultProps}
        onRegenerateLowerThinking={onRegenerateLowerThinking}
        isStreaming={true}
      />
    );
    expect(bubbleRenderCounts.get("m1")).toBe(1);
    expect(bubbleRenderCounts.get("m2")).toBe(1);

    for (let i = 2; i <= 5; i += 1) {
      act(() => {
        useChatStreamStore.getState().setStreamingAssistant(`Chunk ${i}`);
      });
    }

    // Historical messages m1 and m2 must render ONLY ONCE across 5 streaming chunks
    expect(bubbleRenderCounts.get("m1")).toBe(1);
    expect(bubbleRenderCounts.get("m2")).toBe(1);
    expect(bubbleRenderCounts.get("streaming-assistant")).toBe(5);
  });
});
