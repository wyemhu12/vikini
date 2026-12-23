import type { ThinkingLevel } from "@/lib/core/modelRegistry";
import type { LocalStreamProgress, ThinkingStatsSnapshot } from "./thinkingStats";

export interface GeneratedChatImage {
  url: string;
  storagePath: string;
  prompt: string;
  model: string;
  aspectRatio?: string;
  resolution?: string;
  mimeType?: string;
  width?: number;
  height?: number;
}

export type StreamActivityPhase =
  | "connecting"
  | "thinking"
  | "code_writing"
  | "code_running"
  | "web_searching"
  | "web_fetching"
  | "image_generating"
  | "tool_running"
  | "local_queue"
  | "local_prompt"
  | "responding";

export interface StreamActivity {
  phase: StreamActivityPhase;
  startedAt: number;
  updatedAt: number;
  chars?: number;
  toolName?: string;
  imageModel?: string;
  queuePosition?: number;
  promptPercent?: number;
}

export type AutoRouteTier = "fast" | "balanced" | "deep_reasoning" | "coding" | "creative";

export type AutoRouteThinkingLevel = ThinkingLevel;
export type { ThinkingLevel };

export interface WebSearchConfig {
  enableWebSearch: boolean;
  alwaysSearch: boolean;
  WEB_SEARCH_AVAILABLE: boolean;
}

export interface AutoRouteMeta {
  routedModel: string;
  originalModel: string;
  thinkingLevel?: AutoRouteThinkingLevel;
  tier: AutoRouteTier;
  complexityScore?: number;
  confidence?: number;
}

export interface ChatFrontendMessage {
  id?: string;
  role: string;
  content: string;
  sources?: unknown[];
  urlContext?: unknown[];
  meta?: {
    thinkingStats?: ThinkingStatsSnapshot;
    localProgress?: LocalStreamProgress;
    streamActivity?: StreamActivity;
    autoRoute?: AutoRouteMeta;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface StreamError {
  message: string;
  code?: string;
  status?: number;
  isTokenLimit?: boolean;
  tokenInfo?: { limit?: number; requested?: number } | null;
  isRateLimit?: boolean;
  retryAfter?: number;
}

export interface CoreSendOptions {
  regenerate?: boolean;
  skipUserAppend?: boolean;
  truncateFromIndex?: number;
  truncateMessageId?: string;
  truncateClientMessageId?: string;
  skipSaveUserMessage?: boolean;
  skipRestoreInput?: boolean;
  fileIds?: string[];
}

export interface ParsedSSEEvent {
  event: string;
  data: {
    type?: string;
    conversation?: { id?: string; [key: string]: unknown };
    conversationId?: string;
    title?: string;
    sources?: unknown[];
    urls?: unknown[];
    enabled?: boolean;
    available?: boolean;
    smartSuppressed?: boolean;
    autoRoute?: AutoRouteMeta;
    gemId?: string | null;
    hasSystemInstruction?: boolean;
    systemInstructionChars?: number;
    t?: string;
    thinking?: string;
    error?: string;
    message?: string;
    code?: string;
    status?: number | string;
    chars?: number;
    name?: string;
    model?: string;
    image?: GeneratedChatImage;
    isTokenLimit?: boolean;
    tokenInfo?: { limit?: number; requested?: number } | null;
    isRateLimit?: boolean;
    retryAfter?: number;
    reason?: string;
    position?: number;
    total?: number;
    cache?: number;
    processed?: number;
    time_ms?: number;
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
    totalTokenCount?: number;
    thoughtSignatures?: string[];
    [key: string]: unknown;
  };
}

export interface MutableRefBox<T> {
  current: T;
}

export interface StreamExecutionRefs {
  abortControllerRef: MutableRefBox<AbortController | null>;
  currentClientMessageIdRef: MutableRefBox<string | null>;
  currentTruncateClientMessageIdRef: MutableRefBox<string | null>;
  localSourcesRef: MutableRefBox<unknown[]>;
  localRagSourcesRef: MutableRefBox<unknown[]>;
  localUrlContextRef: MutableRefBox<unknown[]>;
  hasStreamErrorRef: MutableRefBox<boolean>;
  lastStreamErrorRef: MutableRefBox<StreamError | null>;
  accumulatedAssistantRef: MutableRefBox<string>;
  accumulatedThinkingRef: MutableRefBox<string>;
  emptyAnswerReasonRef: MutableRefBox<"length" | "no_content" | null>;
  streamingAutoRouteRef?: MutableRefBox<AutoRouteMeta | null>;
  localGeneratedImagesRef?: MutableRefBox<GeneratedChatImage[]>;
}

export interface ChatStreamRequestParams {
  conversationId: string | null;
  content: string;
  clientMessageId: string | null;
  truncateMessageId?: string;
  truncateClientMessageId?: string;
  regenerate: boolean;
  skipSaveUserMessage?: boolean;
  thinkingLevel?: string;
  strataSampling?: unknown;
  fileIds?: string[];
  autoRoute?: boolean;
  modelOverride?: string;
  ephemeral?: boolean;
  skipTitleGeneration?: boolean;
  signal: AbortSignal;
}

export type ChatStreamFetchResult =
  | { ok: true; reader: ReadableStreamDefaultReader<Uint8Array> }
  | { ok: false; error: StreamError };
