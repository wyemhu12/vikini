// /lib/features/novelcrafter/storyTabSync.test.ts
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  broadcastStorySaved,
  isRemoteTabSaveNewer,
  STORY_TAB_SYNC_CHANNEL,
  subscribeStoryTabSync,
  type StoryTabSyncMessage,
} from "./storyTabSync";

class MockBroadcastChannel {
  static channels = new Map<string, Set<MockBroadcastChannel>>();
  readonly name: string;
  private listeners = new Set<(event: MessageEvent) => void>();
  closed = false;

  constructor(name: string) {
    this.name = name;
    const group = MockBroadcastChannel.channels.get(name) ?? new Set();
    group.add(this);
    MockBroadcastChannel.channels.set(name, group);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    if (type === "message") this.listeners.add(listener);
  }

  removeEventListener(type: string, listener: (event: MessageEvent) => void) {
    if (type === "message") this.listeners.delete(listener);
  }

  postMessage(data: unknown) {
    const group = MockBroadcastChannel.channels.get(this.name);
    if (!group) return;
    for (const peer of group) {
      if (peer === this || peer.closed) continue;
      for (const listener of peer.listeners) {
        listener({ data } as MessageEvent);
      }
    }
  }

  close() {
    this.closed = true;
    MockBroadcastChannel.channels.get(this.name)?.delete(this);
  }

  static reset() {
    MockBroadcastChannel.channels.clear();
  }
}

describe("storyTabSync (Phase 8A)", () => {
  afterEach(() => {
    MockBroadcastChannel.reset();
    vi.unstubAllGlobals();
  });

  it("delivers saved story events to sibling tabs and ignores self-tab and malformed payloads", () => {
    vi.stubGlobal("BroadcastChannel", MockBroadcastChannel);

    const received: StoryTabSyncMessage[] = [];
    const unsubscribe = subscribeStoryTabSync((msg) => received.push(msg), "tab-b");

    // Self-tab message should be filtered out
    broadcastStorySaved(
      { storyId: "story-1", version: 2, updatedAt: 200 },
      "tab-b"
    );
    expect(received).toHaveLength(0);

    // Sibling tab message should arrive intact
    broadcastStorySaved(
      {
        storyId: "story-1",
        version: 3,
        updatedAt: 350,
        chapterVersions: { "ch-1": 4 },
      },
      "tab-a"
    );
    expect(received).toEqual([
      {
        type: "story_saved",
        senderTabId: "tab-a",
        storyId: "story-1",
        version: 3,
        updatedAt: 350,
        chapterVersions: { "ch-1": 4 },
      },
    ]);

    // Malformed payloads are ignored safely
    const rawSender = new MockBroadcastChannel(STORY_TAB_SYNC_CHANNEL);
    rawSender.postMessage({ type: "other_event" });
    rawSender.postMessage({ type: "story_saved", senderTabId: "tab-c", storyId: "", version: 1, updatedAt: 1 });
    rawSender.postMessage(null);
    rawSender.close();
    expect(received).toHaveLength(1);

    unsubscribe();
    broadcastStorySaved(
      { storyId: "story-1", version: 4, updatedAt: 400 },
      "tab-a"
    );
    expect(received).toHaveLength(1);
  });

  it("no-ops safely when BroadcastChannel is unavailable (SSR/old browser)", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    expect(() =>
      broadcastStorySaved({ storyId: "story-1", version: 1, updatedAt: 100 }, "tab-a")
    ).not.toThrow();
    const unsubscribe = subscribeStoryTabSync(() => {}, "tab-a");
    expect(() => unsubscribe()).not.toThrow();
  });

  it("compares remote tab version and updatedAt accurately via isRemoteTabSaveNewer", () => {
    expect(isRemoteTabSaveNewer({ version: 3, updatedAt: 100 }, { version: 2, updatedAt: 999 })).toBe(
      true
    );
    expect(isRemoteTabSaveNewer({ version: 2, updatedAt: 500 }, { version: 2, updatedAt: 400 })).toBe(
      true
    );
    expect(isRemoteTabSaveNewer({ version: 2, updatedAt: 400 }, { version: 2, updatedAt: 400 })).toBe(
      false
    );
    expect(isRemoteTabSaveNewer({ version: 1, updatedAt: 999 }, { version: 2, updatedAt: 100 })).toBe(
      false
    );
  });
});
