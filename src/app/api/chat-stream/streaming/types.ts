// /app/api/chat-stream/streaming/types.ts

import type { ThinkingLevel as GeminiSdkThinkingLevel } from "@google/genai";
import type {
  AutoRouteMeta,
  GeneratedChatImage,
  ThinkingLevel,
} from "@/lib/features/chat/streamProtocolTypes";
import type { ChatToolExecutor } from "../tools/chatToolTypes";

export type { AutoRouteMeta, ThinkingLevel };

// Type definitions for conversation objects
export interface CreatedConversation {
  id: string;
  title?: string;
  model?: string;
  gemId?: string | null;
  [key: string]: unknown;
}

// System instruction type for Gemini API
export interface SystemInstruction {
  role: "system";
  parts: { text: string }[];
}

export interface Message {
  role: string;
  content: string;
  /** @deprecated Use thoughtSignatures array instead */
  thoughtSignature?: string;
  /** Gemini 3 thought signatures for multi-step reasoning */
  thoughtSignatures?: string[];
  [key: string]: unknown;
}

export interface MessagePart {
  text?: string;
  inlineData?: {
    data: string;
    mimeType: string;
  };
  fileData?: {
    fileUri: string;
    mimeType: string;
  };
  /** Optional display filename used ONLY by Claude/OpenRouter PDF mappers (stripped before Gemini API) */
  filename?: string;
  thoughtSignature?: string;
}

export interface MappedMessage {
  role: "user" | "model";
  parts: MessagePart[];
}

/**
 * Token usage metadata from Gemini API response.
 * @see https://ai.google.dev/gemini-api/docs/gemini-3
 */
export interface UsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  cachedContentTokenCount?: number;
  totalTokenCount?: number;
}

export interface StreamResult {
  full: string;
  reasoning?: string;
  ragSources?: Array<{ filename: string; documentId: string; chunkId: string; similarity: number }>;
  groundingMetadata: unknown;
  urlContextMetadata: unknown;
  promptFeedback: unknown;
  finishReason: string;
  safetyRatings: unknown;
  /** @deprecated Use thoughtSignatures array instead */
  thoughtSignature?: string;
  /** All thought signatures collected during streaming (for multi-step function calling) */
  thoughtSignatures: string[];
  /** Token usage metadata from Gemini API */
  usageMetadata?: UsageMetadata;
  /** All response parts from Gemini 3 tool context circulation (toolCall, toolResponse, etc.) */
  allResponseParts?: unknown[];
}

// =====================================================
// TIMEOUT CONFIGURATION
// =====================================================

/**
 * Model-specific timeouts for AI API calls in milliseconds.
 * Pro models need more time for complex reasoning.
 * Deep Thinking (thinkingLevel: "high") requires significantly longer timeouts.
 * Can be overridden via STREAM_TIMEOUT_MS environment variable.
 */
export const TIMEOUT_CONFIG = {
  ARGON: 900000, // 15 minutes for Gemini 4 Argon (per Google migration guide)
  STRATA_LOCAL: 300000, // 5 minutes for Local Strata LLM (Qwen3.8 125B MoE)
  CLAUDE: 300000, // 5 minutes for Claude models (including sandbox code execution)
  CLAUDE_DEEP_THINKING: 600000, // 10 minutes for Claude + Extended Thinking
  PRO: 300000, // 5 minutes for Pro models
  PRO_DEEP_THINKING: 600000, // 10 minutes for Pro + Deep Thinking
  FLASH: 240000, // 4 minutes for Flash models
  FLASH_DEEP_THINKING: 480000, // 8 minutes for Flash + Deep Thinking
  OPENUNCENSORED: 300000, // 5 minutes for OpenUncensored models
  OPENUNCENSORED_DEEP_THINKING: 480000, // 8 minutes for OpenUncensored + Deep Thinking
  VENICE: 300000, // 5 minutes for Venice AI models
  DEFAULT: 180000, // 3 minutes for other models
} as const;

/**
 * Custom error for stream timeout
 */
export class StreamTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`AI stream timed out after ${timeoutMs}ms`);
    this.name = "StreamTimeoutError";
  }
}

/**
 * Dummy signature for model migration scenarios.
 * Per Gemini 3 docs: use this when migrating from Gemini 2.5 or injecting custom function calls.
 * @see https://ai.google.dev/gemini-api/docs/gemini-3#thought_signatures
 */
export const DUMMY_THOUGHT_SIGNATURE = "context_engineering_is_the_way_to_go";

export interface ChatStreamParams {
  ai: {
    models: {
      generateContentStream: (params: {
        model: string;
        contents: unknown[];
        config: {
          systemInstruction?: string | unknown;
          tools?: unknown[];
          toolConfig?: unknown;
          safetySettings?: unknown[];
          maxOutputTokens?: number;
          thinkingConfig?: {
            thinkingLevel?: GeminiSdkThinkingLevel;
            includeThoughts?: boolean;
          };
          cachedContent?: string;
          abortSignal?: AbortSignal;
        };
      }) => Promise<AsyncGenerator<unknown, unknown, unknown>> | AsyncIterable<unknown>;
    };
  };
  model: string;
  contents: unknown[];
  sysPrompt: string;
  tools: unknown[];
  safetySettings: unknown[] | null;
  /** Tool config for Gemini 3 Tool Context Circulation */
  toolConfig?: Record<string, unknown>;
  gemMeta: {
    gemId?: string | null;
    hasSystemInstruction?: boolean;
    systemInstructionChars?: number;
    error?: string;
  };
  modelMeta: {
    model?: string;
    requestedModel?: string;
    apiModel?: string;
    normalized?: boolean;
    isDefault?: boolean;
    maxOutputTokens?: number;
    autoRoute?: AutoRouteMeta;
    webSearchSmartSuppressed?: boolean;
  };
  createdConversation: unknown | null;
  shouldGenerateTitle: boolean;
  enableWebSearch: boolean;
  WEB_SEARCH_AVAILABLE: boolean;
  cookieWeb: string;
  regenerate: boolean;
  content: string;
  conversationId: string;
  userId: string;
  contextMessages: Message[];
  appendToContext: (
    conversationId: string,
    message: {
      role: string;
      content: string;
      thoughtSignature?: string;
      thoughtSignatures?: string[];
    }
  ) => Promise<void>;
  upsertAssistantMessage: (params: {
    conversationId: string;
    userId: string;
    role: string;
    content: string;
    meta?: Record<string, unknown>;
  }) => Promise<unknown>;
  setConversationAutoTitle: (
    userId: string,
    conversationId: string,
    title: string
  ) => Promise<void>;
  generateOptimisticTitle: (content: string) => Promise<string | null>;
  generateFinalTitle: (params: {
    userId: string;
    conversationId: string;
    messages: Message[];
  }) => Promise<string | null>;
  thinkingLevel?: ThinkingLevel;
  /** Explicit context cache name (from contextCache.ts). When set, system instruction is omitted (it's in the cache). */
  cachedContent?: string;
  clientMessageId?: string;
  signal?: AbortSignal;
  ragSources?: Array<{
    filename: string;
    documentId: string;
    chunkId: string;
    similarity: number;
  }>;
  /** Pre-resolved URL context entries (e.g. Google Workspace public links) emitted at stream start and persisted */
  initialUrlContext?: Array<{ retrievedUrl: string; status: string }>;
  /** Idempotent cleanup callback invoked in stream finally/cancel (e.g. temporary Gemini Files API deletion) */
  onStreamFinally?: () => Promise<void>;
  /** Per-request tool executor (generate_image + pure functionRegistry helpers) */
  executeTool?: ChatToolExecutor;
  /** Returns generated images accumulated during the current turn */
  getGeneratedImages?: () => GeneratedChatImage[];
  /** Marks uploaded chat images as persisted in DB so finally rollback skips deleting them */
  markImagesPersisted?: () => void;
  /** Runs ONLY in start()'s finally AFTER savePartialOnce/processPostStream settles (never in cancel()) */
  cleanupUnpersistedImages?: () => Promise<void>;
  /** Optional extra Anthropic beta tool declarations (e.g. generate_image) */
  extraAnthropicTools?: Array<Record<string, unknown>>;
  /** Optional OpenAI-format tools for OpenUncensored chat models */
  openUncensoredTools?: Array<Record<string, unknown>>;
  /** Optional OpenAI-format tools for Venice AI chat models */
  veniceTools?: Array<Record<string, unknown>>;
}
