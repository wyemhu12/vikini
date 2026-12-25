// /lib/features/novelcrafter/streamRouting.server.ts
// SSE framing helpers, finish-reason normalization, and GEM/Persona instruction resolver for Novelcrafter streams.

import { formatRedactedError, redactApiSecrets } from "@/lib/core/byokHelpers";
import { classifyOpenUncensoredError } from "@/lib/core/openUncensoredHelpers";
import { classifyVeniceError } from "@/lib/core/veniceHelpers";
import { getGemsForUser } from "@/lib/features/gems/gems";
import { getPersonasForUser } from "@/lib/features/personas/personas";
import type { PersonaPromptInput } from "@/lib/features/personas/prompt-builder";
import { AppError, redactAlertContext, sanitizeError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import type { PersonaTone } from "@/types/persona";
import { buildNovelcrafterSystemInstruction, resolveEffectivePersonaId } from "./promptBuilder";
import type {
  NovelcrafterFeatureSlot,
  NovelcrafterRoutingConfig,
  NovelcrafterStreamRequest,
} from "./types";

export const NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS = 270_000 as const;
export const NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS = 180_000 as const;
export const NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS = 540_000 as const;
export const NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS = 240_000 as const;

export interface NovelcrafterStreamTimeouts {
  totalTimeoutMs: number;
  idleTimeoutMs: number;
}

export function resolveNovelcrafterStreamTimeouts(
  request: Pick<NovelcrafterStreamRequest, "wizardTask" | "feature" | "bibleTarget">
): NovelcrafterStreamTimeouts {
  const isLongTask =
    request.wizardTask === "blueprint" ||
    (request.feature === "bible" && request.bibleTarget === "outline");
  return isLongTask
    ? {
        totalTimeoutMs: NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS,
        idleTimeoutMs: NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS,
      }
    : {
        totalTimeoutMs: NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS,
        idleTimeoutMs: NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS,
      };
}

/** Local client-safe AppError code allowlist — avoids importing local-llm/errors (AF-06). */
const CLIENT_SAFE_APP_ERROR_CODES: ReadonlySet<string> = new Set([
  "STREAM_TIMEOUT",
  "LOCAL_LLM_OFFLINE",
  "LOCAL_LLM_DISABLED",
  "LOCAL_LLM_BUSY",
  "LOCAL_QUEUE_TIMEOUT",
  "LOCAL_CONTEXT_OVERFLOW",
  "LOCAL_IMAGES_UNSUPPORTED",
]);

export class NovelcrafterStreamTimeoutError extends AppError {
  readonly reason: "total" | "idle";
  readonly timeoutMs: number;

  constructor(reason: "total" | "idle", timeoutMs: number) {
    const seconds = Math.round(timeoutMs / 1000);
    super(
      reason === "total"
        ? `Generation timed out after ${seconds}s. Please try again or switch to a faster model.`
        : `No response received from the model for ${seconds}s. Please try again or switch models.`,
      504,
      "STREAM_TIMEOUT"
    );
    this.reason = reason;
    this.timeoutMs = timeoutMs;
  }
}

export interface StreamTimeoutGuard {
  /** Resets idle timer on every thinking OR token chunk. */
  touch: () => void;
  getTimeoutError: () => NovelcrafterStreamTimeoutError | null;
  dispose: () => void;
}

export function createStreamTimeoutGuard(params: {
  controller: AbortController;
  totalTimeoutMs?: number;
  idleTimeoutMs?: number;
}): StreamTimeoutGuard {
  const {
    controller,
    totalTimeoutMs = NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS,
    idleTimeoutMs = NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS,
  } = params;

  let disposed = false;
  let timeoutError: NovelcrafterStreamTimeoutError | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  const clearIdle = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  const triggerTimeout = (reason: "total" | "idle", timeoutMs: number) => {
    if (disposed || timeoutError !== null || controller.signal.aborted) return;
    timeoutError = new NovelcrafterStreamTimeoutError(reason, timeoutMs);
    clearIdle();
    clearTotal();
    controller.abort();
  };

  let totalTimer: ReturnType<typeof setTimeout> | null = null;
  const clearTotal = () => {
    if (totalTimer !== null) {
      clearTimeout(totalTimer);
      totalTimer = null;
    }
  };

  const armIdle = () => {
    if (disposed || controller.signal.aborted) return;
    clearIdle();
    if (idleTimeoutMs > 0 && Number.isFinite(idleTimeoutMs)) {
      idleTimer = setTimeout(() => triggerTimeout("idle", idleTimeoutMs), idleTimeoutMs);
    }
  };

  if (totalTimeoutMs > 0 && Number.isFinite(totalTimeoutMs)) {
    totalTimer = setTimeout(() => triggerTimeout("total", totalTimeoutMs), totalTimeoutMs);
  }
  armIdle();

  return {
    touch: () => {
      if (disposed || timeoutError !== null || controller.signal.aborted) return;
      armIdle();
    },
    getTimeoutError: () => timeoutError,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      clearIdle();
      clearTotal();
    },
  };
}

/**
 * Races an upstream provider promise against an AbortSignal so a hung provider
 * that ignores AbortSignal cannot hold the SSE stream past maxDuration.
 * Always suppresses orphaned rejections and removes the abort listener on settle.
 */
export function raceWithAbortSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    promise.catch(() => undefined);
    return Promise.reject(
      signal.reason instanceof Error ? signal.reason : new Error("Stream aborted")
    );
  }

  let onAbort: (() => void) | null = null;
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = () => {
      promise.catch(() => undefined);
      reject(signal.reason instanceof Error ? signal.reason : new Error("Stream aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });

  return Promise.race([promise, abortPromise]).finally(() => {
    if (onAbort) {
      signal.removeEventListener("abort", onAbort);
      onAbort = null;
    }
  });
}

function redactStreamErrorMessage(message: string): string {
  return redactApiSecrets(redactAlertContext(message));
}

export function formatNovelcrafterStreamErrorPayload(
  err: unknown,
  providerId: string
): { message: string; code: string } {
  // 1. Always check NovelcrafterStreamTimeoutError BEFORE openuncensored classification.
  if (err instanceof NovelcrafterStreamTimeoutError) {
    return {
      code: "STREAM_TIMEOUT",
      message: redactStreamErrorMessage(err.message),
    };
  }

  // 2. Allowlist strictly client-safe AppError codes; all other 5xx stay fail-closed.
  if (err instanceof AppError && CLIENT_SAFE_APP_ERROR_CODES.has(err.code)) {
    return {
      code: err.code,
      message: redactStreamErrorMessage(err.message),
    };
  }

  // 3. Classify OpenUncensored / Venice AI HTTP/upstream errors.
  if (providerId === "openuncensored") {
    const classified = classifyOpenUncensoredError(err);
    return {
      code: classified.code,
      message: redactStreamErrorMessage(classified.message),
    };
  }
  if (providerId === "venice") {
    const classified = classifyVeniceError(err);
    return {
      code: classified.code,
      message: redactStreamErrorMessage(classified.message),
    };
  }

  // 4. Default fail-closed sanitization for DatabaseError, ExternalServiceError, and unknown errors.
  return {
    code: "STREAM_ERROR",
    message: redactStreamErrorMessage(sanitizeError(err, true)),
  };
}

export function formatRedactedStreamLogError(err: unknown): string {
  return redactAlertContext(formatRedactedError(err));
}

const routingLogger = logger.withContext("novelcrafterStreamRouting");
const textEncoder = new TextEncoder();

const VALID_PERSONA_TONES: ReadonlySet<string> = new Set([
  "default",
  "professional",
  "friendly",
  "candid",
  "quirky",
  "efficient",
  "cynical",
  "lawyer",
]);

function isValidPersonaTone(tone: string): tone is PersonaTone {
  return VALID_PERSONA_TONES.has(tone);
}

export type NovelcrafterSseEventType = "meta" | "thinking" | "token" | "done" | "error";

export type NovelcrafterStreamFinishReason = "stop" | "length" | "safety";

export type EmitModelOutputFn = (type: "thinking" | "token", content: string) => void;

export interface ResolvedNovelcrafterRouting {
  systemInstruction: string;
  gemName: string | null;
  personaName: string | null;
}

export function formatSseEvent(
  event: NovelcrafterSseEventType,
  data: Record<string, unknown>
): Uint8Array {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  return textEncoder.encode(payload);
}

export function normalizeFinishReason(raw?: string): NovelcrafterStreamFinishReason {
  const upper = (raw || "").toUpperCase();
  if (upper.includes("MAX_TOKENS") || upper.includes("LENGTH")) return "length";
  if (upper.includes("SAFETY") || upper.includes("BLOCK") || upper.includes("PROHIBITED")) {
    return "safety";
  }
  return "stop";
}

export async function resolveNovelcrafterRouting(
  userId: string,
  feature: NovelcrafterFeatureSlot,
  routing: NovelcrafterRoutingConfig
): Promise<ResolvedNovelcrafterRouting> {
  const masterGemId = routing.masterGemId?.trim();
  const effectivePersonaId = resolveEffectivePersonaId(feature, routing);

  const loadGems = async () => {
    if (!masterGemId) return null;
    try {
      return await getGemsForUser(userId);
    } catch (err: unknown) {
      routingLogger.warn("Failed to load Master GEM, falling back to default:", err);
      return null;
    }
  };

  const loadPersonas = async () => {
    if (!effectivePersonaId) return null;
    try {
      return await getPersonasForUser(userId);
    } catch (err: unknown) {
      routingLogger.warn("Failed to load Persona, falling back to null:", err);
      return null;
    }
  };

  const [gems, personas] = await Promise.all([loadGems(), loadPersonas()]);

  let masterGemInstructions: string | null = null;
  let gemName: string | null = null;
  if (masterGemId && gems) {
    const foundGem = gems.find((g) => g.id === masterGemId);
    if (foundGem) {
      gemName = typeof foundGem.name === "string" ? foundGem.name : null;
      masterGemInstructions =
        (typeof foundGem.instructions === "string" && foundGem.instructions) ||
        (typeof foundGem.instruction === "string" && foundGem.instruction) ||
        null;
    }
  }

  let personaInput: PersonaPromptInput | null = null;
  let personaName: string | null = null;
  if (effectivePersonaId && personas) {
    const foundPersona = personas.find((p) => p.id === effectivePersonaId);
    if (foundPersona) {
      personaName = foundPersona.name || null;
      personaInput = {
        tone: isValidPersonaTone(foundPersona.tone) ? foundPersona.tone : "default",
        useEmojis: foundPersona.use_emojis ?? true,
        useHeadersLists: foundPersona.use_headers_lists ?? true,
        userContext: foundPersona.user_context ?? "",
        customInstructions: foundPersona.custom_instructions ?? "",
      };
    }
  }

  const systemInstruction = buildNovelcrafterSystemInstruction({
    masterGemInstructions,
    persona: personaInput,
  });

  return { systemInstruction, gemName, personaName };
}
