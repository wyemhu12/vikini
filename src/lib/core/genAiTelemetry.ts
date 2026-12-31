// src/lib/core/genAiTelemetry.ts
// OpenTelemetry GenAI semantic convention (`gen_ai.*`) emitter & observability-only rollup writer.
// Strictly observational: NEVER imposes token limits or blocks requests (PM Decision 2026-12-31).
// Privacy invariant: NEVER emits raw prompts, completions, or unhashed user emails.

import { MODEL_PRICING_MAP } from "@/lib/core/modelPricing";
import {
  isGroqModel,
  isOpenUncensoredModel,
  isStrataLocalModel,
  isVeniceModel,
} from "@/lib/core/modelRegistry";
import { anonymizeIdentifierForLog, logger } from "@/lib/utils/logger";

export type ChatStreamTelemetryProviderId =
  | "local"
  | "anthropic"
  | "openrouter-pay"
  | "openuncensored"
  | "venice"
  | "groq"
  | "openrouter"
  | "gemini";

/**
 * Mirrors `/api/chat-stream` `createProviderStream` routing precedence for observability-only telemetry.
 * Strictly observational: NEVER imposes token limits or blocks requests.
 */
export function resolveChatStreamTelemetryProvider(
  model: string,
  options?: { hasAnthropicApiKey?: boolean }
): ChatStreamTelemetryProviderId {
  if (isStrataLocalModel(model)) return "local";
  if (model.startsWith("claude-")) {
    const hasKey = options?.hasAnthropicApiKey ?? Boolean(process.env.ANTHROPIC_API_KEY);
    return hasKey ? "anthropic" : "openrouter-pay";
  }
  if (isOpenUncensoredModel(model)) return "openuncensored";
  if (isVeniceModel(model)) return "venice";
  if (isGroqModel(model)) return "groq";
  if (model.includes("/") || model.includes(":free")) return "openrouter";
  return "gemini";
}

const telemetryLogger = logger.withContext("genAiTelemetry");

export interface MinimalOtelSpan {
  setStatus?: (status: { code: number; message?: string }) => void;
  end: (endTime?: number) => void;
}

export interface MinimalOtelTracer {
  startSpan: (
    name: string,
    options?: {
      startTime?: number;
      attributes?: Record<string, string | number | boolean>;
    }
  ) => MinimalOtelSpan;
}

declare global {
  var __VIKINI_OTEL_TRACER__: MinimalOtelTracer | undefined;
}

export interface GenAiTelemetryTurnInput {
  feature: string;
  providerId: string;
  requestModel: string;
  responseModel?: string;
  userId: string;
  startedAtMs: number;
  firstOutputAtMs: number | null;
  settledAtMs: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  isError?: boolean;
  errorType?: string;
}

export interface GenAiSpanAttributes {
  "gen_ai.operation.name": "chat";
  "gen_ai.provider.name": string;
  "gen_ai.system": string;
  "gen_ai.request.model": string;
  "gen_ai.response.model": string;
  "gen_ai.usage.input_tokens": number;
  "gen_ai.usage.output_tokens": number;
  "gen_ai.usage.cache_read.input_tokens": number;
  "gen_ai.server.time_to_first_token"?: number;
  "gen_ai.server.time_per_output_token"?: number;
  duration_ms: number;
  estimated_cost_usd: number;
  "vikini.feature": string;
  "vikini.user_hash": string;
  "error.type"?: string;
}

export interface TelemetryRpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ error: { code?: string; message?: string } | null }>;
}

function toNonNegativeInt(val: number | undefined): number {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) return 0;
  return Math.floor(val);
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

/**
 * Estimate indicative USD cost from `MODEL_PRICING_MAP` (handling `longContext` and cache-read rates).
 */
export function estimateGenAiCostUsd(params: {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
}): number {
  const modelKey = params.model.trim();
  if (!modelKey || !Object.hasOwn(MODEL_PRICING_MAP, modelKey)) {
    return 0;
  }
  const spec = MODEL_PRICING_MAP[modelKey];
  if (!spec) return 0;

  const inputTokens = toNonNegativeInt(params.inputTokens);
  const outputTokens = toNonNegativeInt(params.outputTokens);
  const cachedTokens = Math.min(inputTokens, toNonNegativeInt(params.cachedInputTokens));
  const uncachedInputTokens = Math.max(0, inputTokens - cachedTokens);

  const useLongContext =
    spec.longContext !== undefined && inputTokens > spec.longContext.thresholdTokens;
  const inputRate =
    useLongContext && spec.longContext ? spec.longContext.inputPer1M : spec.inputPer1M;
  const outputRate =
    useLongContext && spec.longContext ? spec.longContext.outputPer1M : spec.outputPer1M;
  const cacheRate =
    (useLongContext && spec.longContext ? spec.longContext.cacheReadPer1M : spec.cacheReadPer1M) ??
    inputRate;

  const usd =
    (uncachedInputTokens * inputRate + cachedTokens * cacheRate + outputTokens * outputRate) /
    1_000_000;
  if (!Number.isFinite(usd) || usd <= 0) return 0;
  return roundTo(usd, 8);
}

/**
 * Build OpenTelemetry GenAI (`gen_ai.*`) span attributes with anonymized user hash and zero prompt PII.
 */
export function buildGenAiSpanAttributes(input: GenAiTelemetryTurnInput): GenAiSpanAttributes {
  const inputTokens = toNonNegativeInt(input.inputTokens);
  const outputTokens = toNonNegativeInt(input.outputTokens);
  const cachedInputTokens = Math.min(inputTokens, toNonNegativeInt(input.cachedInputTokens));
  const durationMs = Math.max(0, Math.round(input.settledAtMs - input.startedAtMs));
  const responseModel = (input.responseModel || input.requestModel || "unknown").slice(0, 120);
  const requestModel = (input.requestModel || "unknown").slice(0, 120);
  const provider = (input.providerId || "unknown").slice(0, 64);
  const feature = (input.feature || "unknown").slice(0, 64);
  const userHash = anonymizeIdentifierForLog(input.userId) ?? "usr_0000000000000000";

  const hasTtft =
    typeof input.firstOutputAtMs === "number" &&
    Number.isFinite(input.firstOutputAtMs) &&
    input.firstOutputAtMs >= input.startedAtMs;
  const ttftMs = hasTtft ? Math.max(0, input.firstOutputAtMs! - input.startedAtMs) : undefined;

  let tpotSeconds: number | undefined;
  if (hasTtft && input.firstOutputAtMs !== null && outputTokens > 0) {
    const genWindowMs = Math.max(0, input.settledAtMs - input.firstOutputAtMs);
    const divisor = outputTokens > 1 ? outputTokens - 1 : 1;
    tpotSeconds = roundTo(genWindowMs / divisor / 1000, 6);
  }

  const estimatedCostUsd = estimateGenAiCostUsd({
    model: Object.hasOwn(MODEL_PRICING_MAP, requestModel) ? requestModel : responseModel,
    inputTokens,
    outputTokens,
    cachedInputTokens,
  });

  return {
    "gen_ai.operation.name": "chat",
    "gen_ai.provider.name": provider,
    "gen_ai.system": provider,
    "gen_ai.request.model": requestModel,
    "gen_ai.response.model": responseModel,
    "gen_ai.usage.input_tokens": inputTokens,
    "gen_ai.usage.output_tokens": outputTokens,
    "gen_ai.usage.cache_read.input_tokens": cachedInputTokens,
    ...(ttftMs !== undefined
      ? { "gen_ai.server.time_to_first_token": roundTo(ttftMs / 1000, 4) }
      : {}),
    ...(tpotSeconds !== undefined ? { "gen_ai.server.time_per_output_token": tpotSeconds } : {}),
    duration_ms: durationMs,
    estimated_cost_usd: estimatedCostUsd,
    "vikini.feature": feature,
    "vikini.user_hash": userHash,
    ...(input.isError && input.errorType ? { "error.type": input.errorType.slice(0, 64) } : {}),
  };
}

function emitExternalOtelSpan(input: GenAiTelemetryTurnInput, attrs: GenAiSpanAttributes): void {
  const tracer = globalThis.__VIKINI_OTEL_TRACER__;
  if (!tracer || typeof tracer.startSpan !== "function") return;
  try {
    const span = tracer.startSpan(`chat ${attrs["gen_ai.request.model"]}`, {
      startTime: input.startedAtMs,
      attributes: attrs as unknown as Record<string, string | number | boolean>,
    });
    if (input.isError && typeof span.setStatus === "function") {
      span.setStatus({ code: 2, message: input.errorType || "stream_error" });
    }
    span.end(input.settledAtMs);
  } catch (err: unknown) {
    telemetryLogger.warn(
      "Optional OTel tracer bridge failed:",
      err instanceof Error ? err.message : "unknown"
    );
  }
}

async function persistTelemetryRollup(
  input: GenAiTelemetryTurnInput,
  attrs: GenAiSpanAttributes,
  injectedSupabase?: TelemetryRpcClient
): Promise<void> {
  const supabase =
    injectedSupabase ??
    ((
      await import("@/lib/core/supabase.server")
    ).getSupabaseAdmin() as unknown as TelemetryRpcClient);

  const hasTtft = attrs["gen_ai.server.time_to_first_token"] !== undefined;
  const ttftMs = hasTtft ? Math.round((attrs["gen_ai.server.time_to_first_token"] ?? 0) * 1000) : 0;
  const utcDate = new Date(Number.isFinite(input.settledAtMs) ? input.settledAtMs : Date.now())
    .toISOString()
    .slice(0, 10);

  const { error } = await supabase.rpc("record_ai_telemetry_rollup", {
    p_date: utcDate,
    p_feature: attrs["vikini.feature"],
    p_model: attrs["gen_ai.response.model"],
    p_provider: attrs["gen_ai.provider.name"],
    p_input_tokens: attrs["gen_ai.usage.input_tokens"],
    p_output_tokens: attrs["gen_ai.usage.output_tokens"],
    p_cached_input_tokens: attrs["gen_ai.usage.cache_read.input_tokens"],
    p_estimated_cost_usd: attrs.estimated_cost_usd,
    p_duration_ms: attrs.duration_ms,
    p_ttft_ms: ttftMs,
    p_has_ttft: hasTtft,
    p_is_error: Boolean(input.isError),
  });

  if (error) {
    if (error.code === "42P01" || error.code === "PGRST202") {
      return;
    }
    telemetryLogger.warn("Failed to persist AI telemetry rollup:", error.message ?? "unknown");
  }
}

/**
 * Emit structured `gen_ai.*` span attributes, notify optional OTel tracer, and persist
 * non-blocking daily aggregate rollup. Never throws and never blocks user requests.
 */
export function completeGenAiTelemetryTurn(
  input: GenAiTelemetryTurnInput,
  options?: {
    allowInTestEnv?: boolean;
    supabase?: TelemetryRpcClient;
  }
): GenAiSpanAttributes {
  const attrs = buildGenAiSpanAttributes(input);
  emitExternalOtelSpan(input, attrs);
  telemetryLogger.info("gen_ai.turn.completed", attrs);

  const shouldPersist =
    options?.supabase !== undefined ||
    process.env.NODE_ENV !== "test" ||
    options?.allowInTestEnv === true;

  if (shouldPersist) {
    void persistTelemetryRollup(input, attrs, options?.supabase).catch((err: unknown) => {
      telemetryLogger.warn(
        "AI telemetry rollup write rejected:",
        err instanceof Error ? err.message : "unknown"
      );
    });
  }

  return attrs;
}
