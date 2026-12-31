// /lib/features/novelcrafter/novelcrafterStreamStore.test.ts
import { beforeEach, describe, expect, it } from "vitest";
import { createRafStreamBatcher, useNovelcrafterStreamStore } from "./novelcrafterStreamStore";

describe("useNovelcrafterStreamStore & createRafStreamBatcher", () => {
  beforeEach(() => {
    useNovelcrafterStreamStore.getState().resetStreamStore();
  });

  it("manages stream lifecycle and flushes batched tokens via createRafStreamBatcher (TC-09)", () => {
    const store = useNovelcrafterStreamStore.getState();
    store.beginStreamRun("run-1", {
      feature: "write",
      subLabel: "Auto Write",
      model: "gemini-2.5-flash",
      gemName: null,
      personaName: null,
    });

    expect(useNovelcrafterStreamStore.getState().isStreaming).toBe(true);
    expect(useNovelcrafterStreamStore.getState().activeRunId).toBe("run-1");

    const batcher = createRafStreamBatcher("run-1", (runId, text, thinking) => {
      useNovelcrafterStreamStore.getState().flushStreamSnapshot(runId, text, thinking);
    });

    batcher.scheduleUpdate("Hello world", "Thinking step 1");
    batcher.flushNow();

    expect(useNovelcrafterStreamStore.getState().streamingText).toBe("Hello world");
    expect(useNovelcrafterStreamStore.getState().streamingThinking).toBe("Thinking step 1");

    useNovelcrafterStreamStore.getState().updateStreamMeta("run-1", {
      gemName: "Storyteller Gem",
    });
    expect(useNovelcrafterStreamStore.getState().streamingMeta?.gemName).toBe("Storyteller Gem");

    // Ignores updates from a mismatched runId
    useNovelcrafterStreamStore.getState().flushStreamSnapshot("run-stale", "Ignored", "");
    expect(useNovelcrafterStreamStore.getState().streamingText).toBe("Hello world");

    useNovelcrafterStreamStore.getState().finishStreamRun("run-1");
    expect(useNovelcrafterStreamStore.getState().isStreaming).toBe(false);
    expect(useNovelcrafterStreamStore.getState().activeRunId).toBeNull();
    expect(useNovelcrafterStreamStore.getState().lastRunOutcome).toBe("completed");
  });

  it("resets store state cleanly on resetStreamStore()", () => {
    useNovelcrafterStreamStore.getState().beginStreamRun("run-2", {
      feature: "brainstorm",
      model: "gemini-2.5-flash",
      gemName: null,
      personaName: null,
    });
    useNovelcrafterStreamStore.getState().flushStreamSnapshot("run-2", "Partial", "Thought");

    useNovelcrafterStreamStore.getState().resetStreamStore();

    const after = useNovelcrafterStreamStore.getState();
    expect(after.isStreaming).toBe(false);
    expect(after.activeRunId).toBeNull();
    expect(after.streamingText).toBe("");
    expect(after.streamingThinking).toBe("");
    expect(after.streamingMeta).toBeNull();
    expect(after.lastRunOutcome).toBe("idle");
  });

  it("auto-stamps startedAtMs and preserves feedbackMode and targetChapterId across updateStreamMeta", () => {
    const store = useNovelcrafterStreamStore.getState();
    store.beginStreamRun("run-fb-1", {
      feature: "feedback",
      feedbackMode: "developmental",
      targetChapterId: "ch-42",
      subLabel: "Feedback · Developmental",
      model: "gemini-2.5-pro",
      gemName: null,
      personaName: null,
    });

    const initialMeta = useNovelcrafterStreamStore.getState().streamingMeta;
    expect(initialMeta?.feedbackMode).toBe("developmental");
    expect(initialMeta?.targetChapterId).toBe("ch-42");
    expect(typeof initialMeta?.startedAtMs).toBe("number");

    const stampedStart = initialMeta?.startedAtMs;
    useNovelcrafterStreamStore.getState().updateStreamMeta("run-fb-1", {
      model: "claude-sonnet",
      routedModel: "openrouter/claude",
    });

    const updatedMeta = useNovelcrafterStreamStore.getState().streamingMeta;
    expect(updatedMeta?.model).toBe("claude-sonnet");
    expect(updatedMeta?.routedModel).toBe("openrouter/claude");
    expect(updatedMeta?.feedbackMode).toBe("developmental");
    expect(updatedMeta?.targetChapterId).toBe("ch-42");
    expect(updatedMeta?.startedAtMs).toBe(stampedStart);
  });

  it("preserves bibleTarget and actionMode across updateStreamMeta", () => {
    const store = useNovelcrafterStreamStore.getState();
    store.beginStreamRun("run-bible-1", {
      feature: "bible",
      bibleTarget: "outline",
      actionMode: "rewrite",
      subLabel: "Rewrite: Outline",
      model: "gemini-2.5-pro",
      gemName: null,
      personaName: null,
    });

    expect(useNovelcrafterStreamStore.getState().streamingMeta?.bibleTarget).toBe("outline");
    expect(useNovelcrafterStreamStore.getState().streamingMeta?.actionMode).toBe("rewrite");

    useNovelcrafterStreamStore.getState().updateStreamMeta("run-bible-1", {
      model: "claude-sonnet",
    });

    const updated = useNovelcrafterStreamStore.getState().streamingMeta;
    expect(updated?.bibleTarget).toBe("outline");
    expect(updated?.actionMode).toBe("rewrite");
    expect(updated?.model).toBe("claude-sonnet");
  });
});
