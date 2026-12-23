// /lib/features/novelcrafter/storyTabSync.ts
// Lightweight BroadcastChannel helper notifying sibling tabs after a successful story save.

import { logger } from "@/lib/utils/logger";

const syncLogger = logger.withContext("storyTabSync");

export const STORY_TAB_SYNC_CHANNEL = "vikini:novelcrafter:story-sync" as const;

export interface StoryTabSyncMessage {
  type: "story_saved";
  senderTabId: string;
  storyId: string;
  version: number;
  updatedAt: number;
  chapterVersions?: Record<string, number>;
}

const DEFAULT_TAB_ID =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2, 10)}`;

export function getStoryTabSyncId(): string {
  return DEFAULT_TAB_ID;
}

function isValidChapterVersions(raw: unknown): raw is Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  return Object.values(raw as Record<string, unknown>).every(
    (v) => typeof v === "number" && Number.isFinite(v) && v >= 1
  );
}

function parseStoryTabSyncMessage(raw: unknown): StoryTabSyncMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (obj.type !== "story_saved") return null;
  if (typeof obj.senderTabId !== "string" || obj.senderTabId.length === 0) return null;
  if (typeof obj.storyId !== "string" || obj.storyId.length === 0) return null;
  if (typeof obj.version !== "number" || !Number.isFinite(obj.version) || obj.version < 0) {
    return null;
  }
  if (typeof obj.updatedAt !== "number" || !Number.isFinite(obj.updatedAt) || obj.updatedAt < 0) {
    return null;
  }
  return {
    type: "story_saved",
    senderTabId: obj.senderTabId,
    storyId: obj.storyId,
    version: Math.floor(obj.version),
    updatedAt: Math.floor(obj.updatedAt),
    ...(isValidChapterVersions(obj.chapterVersions)
      ? { chapterVersions: obj.chapterVersions }
      : {}),
  };
}

export function isRemoteTabSaveNewer(
  msg: Pick<StoryTabSyncMessage, "version" | "updatedAt">,
  localMeta: { version: number; updatedAt: number }
): boolean {
  if (msg.version > localMeta.version) return true;
  if (msg.version === localMeta.version && msg.updatedAt > localMeta.updatedAt) return true;
  return false;
}

export function broadcastStorySaved(
  payload: Omit<StoryTabSyncMessage, "type" | "senderTabId">,
  senderTabId = DEFAULT_TAB_ID
): void {
  if (typeof BroadcastChannel === "undefined") return;
  if (!payload.storyId) return;
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(STORY_TAB_SYNC_CHANNEL);
    const message: StoryTabSyncMessage = {
      type: "story_saved",
      senderTabId,
      storyId: payload.storyId,
      version: Math.max(0, Math.floor(payload.version)),
      updatedAt: Math.max(0, Math.floor(payload.updatedAt)),
      ...(payload.chapterVersions ? { chapterVersions: payload.chapterVersions } : {}),
    };
    channel.postMessage(message);
  } catch (err: unknown) {
    syncLogger.warn("Failed to broadcast story save across tabs:", err);
  } finally {
    try {
      channel?.close();
    } catch {
      // Ignore close failures on detached channels
    }
  }
}

export function subscribeStoryTabSync(
  onRemoteSave: (msg: StoryTabSyncMessage) => void,
  selfTabId = DEFAULT_TAB_ID
): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(STORY_TAB_SYNC_CHANNEL);
    const handleMessage = (event: MessageEvent) => {
      const parsed = parseStoryTabSyncMessage(event.data);
      if (!parsed || parsed.senderTabId === selfTabId) return;
      onRemoteSave(parsed);
    };
    channel.addEventListener("message", handleMessage);
    return () => {
      channel?.removeEventListener("message", handleMessage);
      try {
        channel?.close();
      } catch {
        // Ignore close failures on detached channels
      }
    };
  } catch (err: unknown) {
    syncLogger.warn("Failed to subscribe to story tab sync:", err);
    try {
      channel?.close();
    } catch {
      // Ignore close failures on detached channels
    }
    return () => {};
  }
}
