import React from "react";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChatStreamStore } from "@/lib/features/chat/chatStreamStore";
import { ChatStreamStatusAnnouncer } from "./ChatStreamStatusAnnouncer";

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        a11yStreamSent: "Prompt sent.",
        a11yStreamThinking: "AI is thinking.",
        a11yStreamResponding: "AI is responding.",
        a11yStreamCompleted: "Response completed.",
        a11yStreamStopped: "Response stopped.",
        a11yStreamError: "Response failed.",
      };
      return dict[key] ?? key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

describe("ChatStreamStatusAnnouncer (D6-F01)", () => {
  beforeEach(() => {
    useChatStreamStore.getState().resetStreamingState(null, null);
  });

  it("announces discrete streaming milestones without changing on token deltas", () => {
    render(<ChatStreamStatusAnnouncer />);
    const region = screen.getByTestId("chat-stream-announcer");
    expect(region).toHaveAttribute("role", "status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toHaveClass("sr-only");
    expect(region).toHaveTextContent("");

    act(() => {
      useChatStreamStore.getState().setStreamStatus("streaming");
    });
    expect(region).toHaveTextContent("Prompt sent.");

    act(() => {
      useChatStreamStore.getState().setStreamingActivity({
        phase: "thinking",
        startedAt: 1,
        updatedAt: 1,
      });
    });
    expect(region).toHaveTextContent("AI is thinking.");

    act(() => {
      useChatStreamStore.getState().setStreamingActivity({
        phase: "responding",
        startedAt: 1,
        updatedAt: 2,
      });
      useChatStreamStore.getState().setStreamingAssistant("Hello");
    });
    expect(region).toHaveTextContent("AI is responding.");

    for (let i = 0; i < 50; i += 1) {
      act(() => {
        useChatStreamStore.getState().appendStreamingAssistant(` chunk-${i}`);
      });
      expect(region).toHaveTextContent("AI is responding.");
    }

    act(() => {
      useChatStreamStore.getState().setStreamStatus("completed");
    });
    expect(region).toHaveTextContent("Response completed.");

    act(() => {
      useChatStreamStore.getState().resetStreamingState(null, null);
    });
    expect(region).toHaveTextContent("");
  });

  it("announces stopped and error outcomes distinctly", () => {
    render(<ChatStreamStatusAnnouncer />);
    const region = screen.getByTestId("chat-stream-announcer");

    act(() => {
      useChatStreamStore.getState().setStreamStatus("stopped");
    });
    expect(region).toHaveTextContent("Response stopped.");

    act(() => {
      useChatStreamStore.getState().setStreamStatus("error");
    });
    expect(region).toHaveTextContent("Response failed.");
  });
});
