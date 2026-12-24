// /lib/core/veniceHelpers.ts
// Shared pure helpers for Venice AI Chat Completions requests, web search citations, and error classification.

import type OpenAI from "openai";
import { sanitizeError } from "@/lib/utils/errors";

export const VENICE_DEFAULT_MAX_TOKENS = 8192 as const;

export interface VeniceWebSearchCitation {
  uri: string;
  title: string;
}

export type VeniceErrorCode =
  | "VENICE_INSUFFICIENT_CREDITS"
  | "VENICE_RATE_LIMIT"
  | "VENICE_UNAVAILABLE"
  | "TOKEN_LIMIT_EXCEEDED"
  | "STREAM_ERROR";

export interface VeniceClassifiedError {
  code: VeniceErrorCode;
  status: number;
  message: string;
  isRateLimit?: boolean;
  isTokenLimit?: boolean;
  retryAfter?: number;
}

export interface BuildVeniceRequestParamsInput {
  model: string;
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[];
  maxTokens?: number;
  temperature?: number;
  includeUsage?: boolean;
  enableWebSearch?: boolean;
  tools?: OpenAI.Chat.Completions.ChatCompletionTool[];
  toolChoice?: OpenAI.Chat.Completions.ChatCompletionToolChoiceOption;
}

function clampVeniceMaxTokens(maxTokens: number | undefined): number {
  if (typeof maxTokens !== "number" || !Number.isFinite(maxTokens)) {
    return VENICE_DEFAULT_MAX_TOKENS;
  }
  const rounded = Math.trunc(maxTokens);
  if (rounded <= 0) return 1;
  return Math.min(rounded, VENICE_DEFAULT_MAX_TOKENS);
}

/**
 * Builds a Venice AI Chat Completions request body with `venice_parameters`.
 * Always clamps `max_tokens` to [1, 8192] and disables Venice's default system prompt injection.
 */
export function buildVeniceRequestParams(
  input: BuildVeniceRequestParamsInput
): Record<string, unknown> {
  const {
    model,
    messages,
    maxTokens,
    temperature,
    includeUsage = true,
    enableWebSearch = false,
    tools,
    toolChoice,
  } = input;

  const params: Record<string, unknown> = {
    model,
    messages,
    stream: true,
    max_tokens: clampVeniceMaxTokens(maxTokens),
    venice_parameters: enableWebSearch
      ? {
          enable_web_search: "on",
          enable_web_citations: true,
          include_search_results_in_stream: true,
          include_venice_system_prompt: false,
        }
      : {
          enable_web_search: "off",
          include_venice_system_prompt: false,
        },
  };

  if (includeUsage) {
    params.stream_options = { include_usage: true };
  }

  if (temperature !== undefined) {
    params.temperature = temperature;
  }

  if (Array.isArray(tools) && tools.length > 0) {
    params.tools = tools;
    if (toolChoice !== undefined) {
      params.tool_choice = toolChoice;
    }
  }

  return params;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Extracts validated `http:`/`https:` web search citations from any Venice SSE chunk
 * (including trailing `choices: []` chunks).
 */
export function extractVeniceWebSearchCitations(chunk: unknown): VeniceWebSearchCitation[] {
  if (typeof chunk !== "object" || chunk === null) return [];
  const vp = (chunk as { venice_parameters?: unknown }).venice_parameters;
  if (typeof vp !== "object" || vp === null) return [];
  const rawCitations = (vp as { web_search_citations?: unknown }).web_search_citations;
  if (!Array.isArray(rawCitations)) return [];

  const result: VeniceWebSearchCitation[] = [];
  for (const item of rawCitations) {
    if (typeof item !== "object" || item === null) continue;
    const rec = item as { url?: unknown; uri?: unknown; title?: unknown };
    const candidateUrl =
      typeof rec.url === "string"
        ? rec.url.trim()
        : typeof rec.uri === "string"
          ? rec.uri.trim()
          : "";
    if (!candidateUrl || !isSafeHttpUrl(candidateUrl)) continue;
    const title =
      typeof rec.title === "string" && rec.title.trim() ? rec.title.trim() : candidateUrl;
    result.push({ uri: candidateUrl, title });
  }
  return result;
}

/**
 * Deduplicates Venice citations by exact `uri`, preserving first-seen order.
 */
export function dedupeVeniceCitations(
  citations: readonly VeniceWebSearchCitation[]
): VeniceWebSearchCitation[] {
  const seen = new Set<string>();
  const unique: VeniceWebSearchCitation[] = [];
  for (const item of citations) {
    if (!item.uri || seen.has(item.uri)) continue;
    seen.add(item.uri);
    unique.push(item);
  }
  return unique;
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
 * Classifies Venice AI API errors into structured SSE payloads with secret redaction.
 */
export function classifyVeniceError(err: unknown): VeniceClassifiedError {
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
      (err instanceof Error ? err.message : "Venice AI stream error")
  );
  const combined = `${rawCode} ${rawMessage}`;

  if (
    status === 402 ||
    /insufficient_quota|insufficient_credit|insufficient credits|credit balance/i.test(combined)
  ) {
    return {
      code: "VENICE_INSUFFICIENT_CREDITS",
      status: 402,
      message: "Venice AI credit balance is insufficient. Top up credits or choose another model.",
    };
  }

  if (status === 429 || /concurrency_limit|rate_limit_exceeded|too many requests/i.test(combined)) {
    const retryAfter = parseRetryAfterSeconds(errObj as Record<string, unknown>);
    return {
      code: "VENICE_RATE_LIMIT",
      status: 429,
      message: "Venice AI concurrency or rate limit reached. Try again in a few seconds.",
      isRateLimit: true,
      ...(retryAfter !== undefined ? { retryAfter } : {}),
    };
  }

  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /provider.*offline|model.*offline|service unavailable|no available provider|upstream.*unavailable/i.test(
      combined
    )
  ) {
    return {
      code: "VENICE_UNAVAILABLE",
      status: status && status >= 500 ? status : 503,
      message:
        "The Venice AI upstream host for this model is temporarily offline. Retry shortly or switch models.",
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
