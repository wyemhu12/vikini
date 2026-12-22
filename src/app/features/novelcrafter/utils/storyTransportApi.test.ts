// /app/features/novelcrafter/utils/storyTransportApi.test.ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { NovelcrafterSyncCoordinator } from "@/lib/features/novelcrafter/storySyncCoordinator";
import {
  createDefaultStoryState,
  NovelcrafterPutStateRequestSchema,
} from "@/lib/features/novelcrafter/types";
import { putStoryStateOnServer, spawnAndBindStoryConversation } from "./storyTransportApi";

vi.mock("@/lib/features/novelcrafter/indexedDbDraftStore", () => ({
  writeIdbStoryDraft: vi.fn().mockResolvedValue({ ok: true, storage: "idb", quotaExceeded: false }),
  removeIdbStoryDraft: vi.fn().mockResolvedValue(undefined),
}));

describe("spawnAndBindStoryConversation (TC-W2-11)", () => {
  it("binds live state typed while createConversation is in flight instead of stale stateToSeed", async () => {
    const coordinator = new NovelcrafterSyncCoordinator();
    const seedState = createDefaultStoryState("Chapter 1");
    seedState.chapters[0].content = "Initial text";

    const liveState = {
      ...seedState,
      chapters: [{ ...seedState.chapters[0], content: "Initial text + typed mid-flight" }],
    };

    const latestStateRef = {
      current: { ownerStoryId: null as string | null, state: seedState },
    };
    const setStoryState = vi.fn();
    const onPromoted = vi.fn();

    const createdId = await spawnAndBindStoryConversation({
      knownStoryIds: [],
      stateToSeed: seedState,
      promoteUnsaved: true,
      defaultStoryTitle: "Untitled",
      coordinator,
      latestStateRef,
      setStoryState,
      onPromoted,
      createConversation: async ({ onBeforeActivate }) => {
        // Simulate user continuing to type while POST /api/conversations is in flight
        latestStateRef.current = { ownerStoryId: null, state: liveState };
        onBeforeActivate("new-story-id");
        return { id: "new-story-id" };
      },
    });

    expect(createdId).toBe("new-story-id");
    expect(onPromoted).toHaveBeenCalledWith("new-story-id");
    expect(latestStateRef.current.ownerStoryId).toBe("new-story-id");
    expect(latestStateRef.current.state.chapters[0].content).toBe(
      "Initial text + typed mid-flight"
    );
  });
});

describe("putStoryStateOnServer pre-PUT ephemeral clamping", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("auto-heals oversized historyCards[].thinking (>100k) before PUT serialization", async () => {
    const storyId = "123e4567-e89b-12d3-a456-426614174000";
    const state = createDefaultStoryState("Chapter 1");
    state.historyCards = [
      {
        id: "card-oversized-thinking",
        feature: "rewrite",
        subSlot: "feedback",
        content: "Feedback output",
        thinking: "R".repeat(120_000),
        model: "deepseek-v4.1-flash-uncensored",
        gemName: null,
        personaName: null,
        createdAt: 1700000000000,
      },
    ];

    let capturedBody = "";
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      capturedBody = String(init?.body ?? "");
      return new Response(
        JSON.stringify({ success: true, data: { state: { ...state, version: 2 } } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await putStoryStateOnServer(storyId, state, "Save failed");
    expect(res.status).toBe("saved");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const parsedBody = JSON.parse(capturedBody) as {
      conversationId: string;
      state: typeof state;
    };
    expect(parsedBody.state.historyCards[0].thinking?.length).toBe(100_000);
    expect(NovelcrafterPutStateRequestSchema.safeParse(parsedBody).success).toBe(true);
  });
});
