// /app/features/chat/components/hooks/useChatMessageActions.test.ts
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChatFrontendMessage } from "@/lib/features/chat/streamProtocol";
import { useChatMessageActions } from "./useChatMessageActions";

describe("useChatMessageActions (A1-10)", () => {
  it("TC-W3-05: handleContinue passes skipRestoreInput: true so continuePrompt never overwrites user input on pre-stream failure", async () => {
    const coreSend = vi.fn().mockResolvedValue(undefined);
    const messagesRef = {
      current: [
        { id: "m-asst", role: "assistant", content: "Half answer" },
      ] as ChatFrontendMessage[],
    };

    const { result } = renderHook(() =>
      useChatMessageActions({
        selectedConversationId: "conv-1",
        isStreaming: false,
        messagesRef,
        activeConvIdRef: { current: "conv-1" },
        prevConversationIdRef: { current: "conv-1" },
        loadAbortRef: { current: null },
        isUnmountedRef: { current: false },
        tRef: { current: (key) => String(key) },
        setMessages: vi.fn(),
        setContextMessagesCount: vi.fn(),
        setInput: vi.fn(),
        setLoadingMessages: vi.fn(),
        setRegenerating: vi.fn(),
        abortMessageLoad: vi.fn(),
        cancelStream: vi.fn(),
        coreSend,
        waitForPartialMessageSaved: vi.fn().mockResolvedValue(true),
      })
    );

    await act(async () => {
      await result.current.handleContinue();
    });

    expect(coreSend).toHaveBeenCalledTimes(1);
    expect(coreSend).toHaveBeenCalledWith("continuePrompt", {
      skipSaveUserMessage: false,
      skipRestoreInput: true,
    });
  });
});
