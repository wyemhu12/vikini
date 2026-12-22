// /app/features/novelcrafter/utils/storyTransportApi.test.ts
import { describe, expect, it, vi } from "vitest";
import { NovelcrafterSyncCoordinator } from "@/lib/features/novelcrafter/storySyncCoordinator";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { spawnAndBindStoryConversation } from "./storyTransportApi";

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
