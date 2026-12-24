// /lib/core/openUncensoredHelpers.ts
// Shared pure helpers for OpenUncensored requests, reasoning extraction, and error classification
// Used by both Chat (/api/chat-stream) and Novelcrafter (novelcrafterStreamRunner.server.ts).

import type OpenAI from "openai";
import {
  getModelMaxOutputTokens,
  modelSupportsOpenUncensoredReasoningEffort,
  modelSupportsOpenUncensoredVision,
  normalizeModelForApi,
  type ThinkingLevel,
} from "./modelRegistry";
import { MODEL_IDS } from "@/lib/utils/constants";
import { sanitizeError } from "@/lib/utils/errors";

export const OPENUNCENSORED_DEFAULT_MAX_TOKENS = 65536 as const;
export const OPENUNCENSORED_REASONING_MIN_MAX_TOKENS = 16384 as const;
export const OPENUNCENSORED_TEXT_ONLY_IMAGE_NOTE = "[Image omitted: model supports text only]";

export type OpenUncensoredErrorCode =
  | "OPENUNCENSORED_INSUFFICIENT_CREDITS"
  | "OPENUNCENSORED_RATE_LIMIT"
  | "OPENUNCENSORED_UNAVAILABLE"
  | "TOKEN_LIMIT_EXCEEDED"
  | "STREAM_ERROR";

export interface OpenUncensoredClassifiedError {
  code: OpenUncensoredErrorCode;
  status: number;
  message: string;
  isRateLimit?: boolean;
  isTokenLimit?: boolean;
  retryAfter?: number;
}

export type OpenUncensoredReasoningEffort = "none" | "low" | "high" | "xhigh";

function mapThinkingLevelToEffort(level: ThinkingLevel): OpenUncensoredReasoningEffort {
  if (level === "off") return "none";
  if (level === "high") return "high";
  if (level === "xhigh") return "xhigh";
  return "low";
}

function isReasoningActiveForModel(
  normalizedModel: string,
  thinkingLevel?: ThinkingLevel
): boolean {
  if (
    normalizedModel === MODEL_IDS.GLM_53_UNCENSORED ||
    normalizedModel === MODEL_IDS.KIMI_K31_PRO_UNCENSORED ||
    normalizedModel === MODEL_IDS.MIMO_V26_FLASH_UNCENSORED
  ) {
    return true;
  }
  if (normalizedModel === MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED) {
    return thinkingLevel !== "off";
  }
  if (normalizedModel === MODEL_IDS.QWEN4_35B_A3B_UNCENSORED) {
    return thinkingLevel !== undefined && thinkingLevel !== "off";
  }
  return thinkingLevel !== undefined && thinkingLevel !== "off";
}

function sanitizeMessagesForModel(
  model: string,
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[]
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  if (modelSupportsOpenUncensoredVision(model)) {
    return messages;
  }

  return messages.map((msg) => {
    if (!Array.isArray(msg.content)) {
      return msg;
    }

    const filtered = msg.content.filter(
      (part) =>
        typeof part === "object" &&
        part !== null &&
        (part as { type?: string }).type !== "image_url"
    );

    if (filtered.length === 0) {
      return {
        ...msg,
        content: OPENUNCENSORED_TEXT_ONLY_IMAGE_NOTE,
      } as OpenAI.Chat.Completions.ChatCompletionMessageParam;
    }

    if (filtered.length < msg.content.length) {
      const textOnly = filtered
        .map((part) => {
          const rec = part as { type?: string; text?: string };
          return rec.type === "text" && typeof rec.text === "string" ? rec.text : "";
        })
        .filter(Boolean)
        .join("\n");

      return {
        ...msg,
        content: textOnly
          ? `${textOnly}\n${OPENUNCENSORED_TEXT_ONLY_IMAGE_NOTE}`
          : OPENUNCENSORED_TEXT_ONLY_IMAGE_NOTE,
      } as OpenAI.Chat.Completions.ChatCompletionMessageParam;
    }

    return msg;
  });
}

/**
 * Builds an OpenUncensored Chat Completions request body.
 * Never attaches OpenRouter-only fields (`provider`, `include_reasoning`, `plugins`, `reasoning`),
 * and only attaches `tools` / `tool_choice` when callers explicitly supply non-empty `tools`.
 */
export function buildOpenUncensoredRequestParams(input: {
  model: string;
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[];
  thinkingLevel?: ThinkingLevel;
  maxTokens?: number;
  temperature?: number;
  includeUsage?: boolean;
  tools?: OpenAI.Chat.Completions.ChatCompletionTool[];
  toolChoice?: OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
}): Record<string, unknown> {
  const {
    model,
    messages,
    thinkingLevel,
    maxTokens,
    temperature,
    includeUsage = true,
    tools,
    toolChoice,
  } = input;

  const normalizedModel = normalizeModelForApi(model);
  const isReasoningActive = isReasoningActiveForModel(normalizedModel, thinkingLevel);
  const baseMaxTokens =
    maxTokens ?? getModelMaxOutputTokens(normalizedModel) ?? OPENUNCENSORED_DEFAULT_MAX_TOKENS;
  const effectiveMaxTokens = Math.max(
    baseMaxTokens,
    isReasoningActive ? OPENUNCENSORED_REASONING_MIN_MAX_TOKENS : 8192
  );

  const sanitizedMessages = sanitizeMessagesForModel(normalizedModel, messages);

  const params: Record<string, unknown> = {
    model,
    messages: sanitizedMessages,
    stream: true,
    max_tokens: effectiveMaxTokens,
  };

  if (includeUsage) {
    params.stream_options = { include_usage: true };
  }

  if (temperature !== undefined) {
    params.temperature = temperature;
  }

  if (modelSupportsOpenUncensoredReasoningEffort(normalizedModel) && thinkingLevel !== undefined) {
    params.reasoning_effort = mapThinkingLevelToEffort(thinkingLevel);
  }

  if (Array.isArray(tools) && tools.length > 0) {
    params.tools = tools;
    if (toolChoice !== undefined) {
      params.tool_choice = toolChoice;
    }
  }

  return params;
}

/**
 * Extracts reasoning deltas emitted by OpenUncensored upstreams (`reasoning_content`, `reasoning`, `reasoning_details`).
 */
export function extractOpenUncensoredReasoning(delta: Record<string, unknown>): string {
  const candidates = [delta.reasoning_content, delta.reasoning, delta.reasoning_details];

  for (const raw of candidates) {
    if (!raw) continue;
    if (typeof raw === "string") {
      if (raw.length > 0) return raw;
      continue;
    }
    if (Array.isArray(raw)) {
      const joined = raw
        .map((item: unknown) => {
          if (typeof item === "string") return item;
          if (typeof item === "object" && item !== null) {
            const rec = item as Record<string, unknown>;
            if (typeof rec.text === "string") return rec.text;
            if (typeof rec.content === "string") return rec.content;
            if (typeof rec.summary === "string") return rec.summary;
          }
          return "";
        })
        .join("");
      if (joined.length > 0) return joined;
      continue;
    }
    if (typeof raw === "object") {
      const rec = raw as Record<string, unknown>;
      const text =
        (typeof rec.text === "string" && rec.text) ||
        (typeof rec.content === "string" && rec.content) ||
        (typeof rec.summary === "string" && rec.summary) ||
        "";
      if (text.length > 0) return text;
    }
  }

  return "";
}

function parseRetryAfterSeconds(errObj: Record<string, unknown>): number | undefined {
  const headers = errObj.headers;
  let raw: unknown;

  if (headers && typeof headers === "object") {
    const maybeHeaders = headers as {
      get?: (key: string) => string | null;
      [key: string]: unknown;
    };
    if (typeof maybeHeaders.get === "function") {
      raw = maybeHeaders.get("retry-after");
    } else {
      raw = maybeHeaders["retry-after"] ?? maybeHeaders["Retry-After"];
    }
  }

  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.ceil(raw);
  }
  if (typeof raw === "string") {
    const parsed = Number.parseInt(raw.trim(), 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return undefined;
}

/**
 * Classifies OpenUncensored API errors into structured SSE error payloads.
 * Never mentions OpenRouter and always sanitizes fallback errors against secret leakage.
 */
export function classifyOpenUncensoredError(err: unknown): OpenUncensoredClassifiedError {
  const errObj = (typeof err === "object" && err !== null ? err : {}) as {
    status?: number;
    code?: string;
    message?: string;
    error?: { message?: string; code?: string; type?: string };
    headers?: unknown;
  };

  const status = typeof errObj.status === "number" ? errObj.status : undefined;
  const rawCode = String(
    errObj.error?.code || errObj.code || errObj.error?.type || ""
  ).toLowerCase();
  const rawMessage = String(
    errObj.error?.message ||
      errObj.message ||
      (err instanceof Error ? err.message : "OpenUncensored stream error")
  );
  const combined = `${rawCode} ${rawMessage}`;

  if (
    status === 402 ||
    /insufficient_quota|insufficient_credit|insufficient credits|credit balance/i.test(combined)
  ) {
    return {
      code: "OPENUNCENSORED_INSUFFICIENT_CREDITS",
      status: 402,
      message: "OpenUncensored credit balance is insufficient. Please top up credits.",
    };
  }

  if (status === 429 || /concurrency_limit|rate_limit_exceeded|too many requests/i.test(combined)) {
    const retryAfter = parseRetryAfterSeconds(errObj as Record<string, unknown>);
    return {
      code: "OPENUNCENSORED_RATE_LIMIT",
      status: 429,
      message: "OpenUncensored rate limit or concurrency limit reached. Please retry shortly.",
      isRateLimit: true,
      ...(retryAfter !== undefined ? { retryAfter } : {}),
    };
  }

  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /circuit[\s_-]?breaker|provider.*offline|model.*offline|service unavailable|no available provider|upstream.*unavailable/i.test(
      combined
    )
  ) {
    return {
      code: "OPENUNCENSORED_UNAVAILABLE",
      status: status && status >= 500 ? status : 503,
      message:
        "OpenUncensored upstream host is temporarily unavailable. Please try again shortly or switch models.",
    };
  }

  const isContextOverflow =
    status === 400 && /context length|maximum context|context_length_exceeded/i.test(combined);
  if (status === 413 || isContextOverflow) {
    return {
      code: "TOKEN_LIMIT_EXCEEDED",
      status: status || 400,
      message: sanitizeError(new Error(rawMessage), true),
      isTokenLimit: true,
    };
  }

  return {
    code: "STREAM_ERROR",
    status: status || 500,
    message: sanitizeError(err instanceof Error ? err : new Error(rawMessage), true),
  };
}
