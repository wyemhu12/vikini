import { beforeEach, describe, expect, it } from "vitest";
import { useChatStreamStore } from "./chatStreamStore";

describe("chatStreamStore (D4-F01)", () => {
  beforeEach(() => {
    useChatStreamStore.getState().resetStreamingState(null, null);
  });

  it("initializes with empty streaming state and appends tokens incrementally", () => {
    const store = useChatStreamStore.getState();
    expect(store.streamStatus).toBe("idle");
    expect(store.streamingAssistant).toBeNull();
    expect(store.streamingThinking).toBe("");
    expect(store.streamingGeneratedImages).toEqual([]);

    store.appendStreamingAssistant("");
    expect(useChatStreamStore.getState().streamingAssistant).toBeNull();

    store.appendStreamingAssistant("Hello ");
    store.appendStreamingAssistant("world");
    expect(useChatStreamStore.getState().streamingAssistant).toBe("Hello world");
  });

  it("supports value and functional updaters across streaming fields", () => {
    const store = useChatStreamStore.getState();
    store.setStreamingThinking("Step 1");
    store.setStreamingThinking((prev) => `${prev}\nStep 2`);
    store.setStreamingThinkingStats({ tokens: 12, elapsedMs: 1200, live: true });
    store.setStreamingLocalProgress({ type: "localQueue", position: 2 });
    store.setStreamingActivity({ phase: "thinking", startedAt: 1, updatedAt: 2 });
    store.setStreamingSources([{ url: "https://example.com" }]);
    store.setStreamingRagSources([{ filename: "doc.md" }]);
    store.setStreamingUrlContext([{ url: "https://docs.example.com" }]);
    store.setStreamingAutoRoute({
      routedModel: "gemini-2.5-pro",
      originalModel: "auto",
      tier: "deep_reasoning",
    });
    store.setStreamingGeneratedImages([
      { url: "https://signed/a.png", storagePath: "u1/c1/a.png", prompt: "Sunset", model: "flux" },
    ]);

    const next = useChatStreamStore.getState();
    expect(next.streamingThinking).toBe("Step 1\nStep 2");
    expect(next.streamingThinkingStats).toEqual({ tokens: 12, elapsedMs: 1200, live: true });
    expect(next.streamingLocalProgress).toEqual({ type: "localQueue", position: 2 });
    expect(next.streamingActivity).toEqual({ phase: "thinking", startedAt: 1, updatedAt: 2 });
    expect(next.streamingSources).toHaveLength(1);
    expect(next.streamingRagSources).toHaveLength(1);
    expect(next.streamingUrlContext).toHaveLength(1);
    expect(next.streamingAutoRoute?.routedModel).toBe("gemini-2.5-pro");
    expect(next.streamingGeneratedImages).toHaveLength(1);
  });

  it("resets all streaming fields cleanly with optional initial assistant and activity values", () => {
    const store = useChatStreamStore.getState();
    store.setStreamStatus("streaming");
    store.setStreamingAssistant("Partial");
    store.setStreamingThinking("Reasoning");
    store.setStreamingSources([{ title: "Ref" }]);
    store.setStreamingGeneratedImages([
      { url: "https://signed/a.png", storagePath: "u1/c1/cat.png", prompt: "Cat", model: "flux" },
    ]);

    store.resetStreamingState("", { phase: "connecting", startedAt: 1, updatedAt: 1 });
    const mid = useChatStreamStore.getState();
    expect(mid.streamStatus).toBe("idle");
    expect(mid.streamingAssistant).toBe("");
    expect(mid.streamingActivity).toEqual({ phase: "connecting", startedAt: 1, updatedAt: 1 });
    expect(mid.streamingThinking).toBe("");
    expect(mid.streamingSources).toEqual([]);
    expect(mid.streamingGeneratedImages).toEqual([]);

    store.resetStreamingState();
    const after = useChatStreamStore.getState();
    expect(after.streamingAssistant).toBeNull();
    expect(after.streamingActivity).toBeNull();
  });
});
