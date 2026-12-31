import { create } from "zustand";
import type { LocalStreamProgress, ThinkingStatsSnapshot } from "./thinkingStats";
import type { StreamActivity } from "./streamActivity";
import type { AutoRouteMeta, GeneratedChatImage } from "./streamProtocol";

type StateUpdater<T> = T | ((prev: T) => T);

function resolveUpdater<T>(next: StateUpdater<T>, prev: T): T {
  return typeof next === "function" ? (next as (p: T) => T)(prev) : next;
}

export type ChatStreamStatus = "idle" | "streaming" | "completed" | "stopped" | "error";

export interface ChatStreamStoreState {
  streamStatus: ChatStreamStatus;
  streamingAssistant: string | null;
  streamingThinking: string;
  streamingThinkingStats: ThinkingStatsSnapshot | null;
  streamingLocalProgress: LocalStreamProgress | null;
  streamingActivity: StreamActivity | null;
  streamingSources: unknown[];
  streamingRagSources: unknown[];
  streamingUrlContext: unknown[];
  streamingAutoRoute: AutoRouteMeta | null;
  streamingGeneratedImages: GeneratedChatImage[];
  setStreamStatus: (status: ChatStreamStatus) => void;
  setStreamingAssistant: (next: StateUpdater<string | null>) => void;
  appendStreamingAssistant: (chunk: string) => void;
  setStreamingThinking: (next: StateUpdater<string>) => void;
  setStreamingThinkingStats: (next: ThinkingStatsSnapshot | null) => void;
  setStreamingLocalProgress: (next: StateUpdater<LocalStreamProgress | null>) => void;
  setStreamingActivity: (next: StateUpdater<StreamActivity | null>) => void;
  setStreamingSources: (next: StateUpdater<unknown[]>) => void;
  setStreamingRagSources: (next: StateUpdater<unknown[]>) => void;
  setStreamingUrlContext: (next: StateUpdater<unknown[]>) => void;
  setStreamingAutoRoute: (next: StateUpdater<AutoRouteMeta | null>) => void;
  setStreamingGeneratedImages: (next: StateUpdater<GeneratedChatImage[]>) => void;
  resetStreamingState: (
    assistantValue?: string | null,
    activityValue?: StreamActivity | null
  ) => void;
}

export const useChatStreamStore = create<ChatStreamStoreState>((set) => ({
  streamStatus: "idle",
  streamingAssistant: null,
  streamingThinking: "",
  streamingThinkingStats: null,
  streamingLocalProgress: null,
  streamingActivity: null,
  streamingSources: [],
  streamingRagSources: [],
  streamingUrlContext: [],
  streamingAutoRoute: null,
  streamingGeneratedImages: [],

  setStreamStatus: (status) => set({ streamStatus: status }),

  setStreamingAssistant: (next) =>
    set((state) => ({
      streamingAssistant: resolveUpdater(next, state.streamingAssistant),
    })),

  appendStreamingAssistant: (chunk) => {
    if (!chunk) return;
    set((state) => ({
      streamingAssistant: (state.streamingAssistant || "") + chunk,
    }));
  },

  setStreamingThinking: (next) =>
    set((state) => ({
      streamingThinking: resolveUpdater(next, state.streamingThinking),
    })),

  setStreamingThinkingStats: (next) => set({ streamingThinkingStats: next }),

  setStreamingLocalProgress: (next) =>
    set((state) => ({
      streamingLocalProgress: resolveUpdater(next, state.streamingLocalProgress),
    })),

  setStreamingActivity: (next) =>
    set((state) => ({
      streamingActivity: resolveUpdater(next, state.streamingActivity),
    })),

  setStreamingSources: (next) =>
    set((state) => ({
      streamingSources: resolveUpdater(next, state.streamingSources),
    })),

  setStreamingRagSources: (next) =>
    set((state) => ({
      streamingRagSources: resolveUpdater(next, state.streamingRagSources),
    })),

  setStreamingUrlContext: (next) =>
    set((state) => ({
      streamingUrlContext: resolveUpdater(next, state.streamingUrlContext),
    })),

  setStreamingAutoRoute: (next) =>
    set((state) => ({
      streamingAutoRoute: resolveUpdater(next, state.streamingAutoRoute),
    })),

  setStreamingGeneratedImages: (next) =>
    set((state) => ({
      streamingGeneratedImages: resolveUpdater(next, state.streamingGeneratedImages),
    })),

  resetStreamingState: (assistantValue = null, activityValue = null) =>
    set({
      streamStatus: "idle",
      streamingAssistant: assistantValue,
      streamingThinking: "",
      streamingThinkingStats: null,
      streamingLocalProgress: null,
      streamingActivity: activityValue,
      streamingSources: [],
      streamingRagSources: [],
      streamingUrlContext: [],
      streamingAutoRoute: null,
      streamingGeneratedImages: [],
    }),
}));
