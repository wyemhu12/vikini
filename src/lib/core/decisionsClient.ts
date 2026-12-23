// /lib/core/decisionsClient.ts
// Fail-open core wrapper around Gemini Decisions API (`gemini-decision-1`, v1beta).

import { formatRedactedError } from "@/lib/core/byokHelpers";
import { createGenAIClient, getGenAIClient } from "@/lib/core/genaiClient";
import { DECISIONS_DEFAULTS } from "@/lib/utils/constants";
import { logger } from "@/lib/utils/logger";

const decisionsLogger = logger.withContext("decisionsClient");

export interface NoulQuestionCriteria {
  true_description?: string;
  false_description?: string;
}

export type DecisionQuestionSpec =
  | {
      type: "noul";
      instructions: string;
      criteria?: NoulQuestionCriteria;
    }
  | {
      type: "choice";
      instructions: string;
      criteria: Record<string, string>;
    }
  | {
      type: "score";
      instructions: string;
      criteria: string[];
    };

export interface DecisionNoulAnswer {
  type: "noul";
  noul: number;
  confidence: number;
}

export interface DecisionChoiceAnswer {
  type: "choice";
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

export interface DecisionScoreAnswer {
  type: "score";
  score: number;
  probabilities: Record<string, number>;
  legend: Record<string, string>;
  confidence: number;
}

export type DecisionAnswer = DecisionNoulAnswer | DecisionChoiceAnswer | DecisionScoreAnswer;

export interface EvaluateDecisionsOptions {
  input: string;
  questions: Record<string, DecisionQuestionSpec>;
  timeoutMs?: number;
  signal?: AbortSignal;
  model?: string;
  /** Optional user-supplied Gemini BYOK API key (bypasses shared server client). */
  apiKey?: string;
}

export interface EvaluateDecisionsResult {
  answers: Record<string, DecisionAnswer>;
  latencyMs: number;
  model: string;
}

const DISABLED_FLAGS = new Set(["0", "false", "no", "off"]);

export function isDecisionsApiEnabled(): boolean {
  const raw = process.env.DECISIONS_API_ENABLED;
  if (raw === undefined || raw.trim() === "") return true;
  return !DISABLED_FLAGS.has(raw.trim().toLowerCase());
}

export function clampDecisionsTimeoutMs(value: number): number {
  if (!Number.isFinite(value)) return DECISIONS_DEFAULTS.TIMEOUT_MS;
  return Math.min(
    DECISIONS_DEFAULTS.MAX_TIMEOUT_MS,
    Math.max(DECISIONS_DEFAULTS.MIN_TIMEOUT_MS, Math.round(value))
  );
}

export function getDecisionsTimeoutMs(): number {
  const raw = process.env.DECISIONS_TIMEOUT_MS;
  if (!raw || !raw.trim()) return DECISIONS_DEFAULTS.TIMEOUT_MS;
  const parsed = Number(raw.trim());
  return clampDecisionsTimeoutMs(parsed);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumberRecord(value: unknown): value is Record<string, number> {
  if (!isRecord(value)) return false;
  return Object.values(value).every((v) => typeof v === "number" && Number.isFinite(v));
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) return false;
  return Object.values(value).every((v) => typeof v === "string");
}

export function isNoulAnswer(value: unknown): value is DecisionNoulAnswer {
  return (
    isRecord(value) &&
    value.type === "noul" &&
    typeof value.noul === "number" &&
    Number.isFinite(value.noul) &&
    typeof value.confidence === "number" &&
    Number.isFinite(value.confidence)
  );
}

export function isChoiceAnswer(value: unknown): value is DecisionChoiceAnswer {
  return (
    isRecord(value) &&
    value.type === "choice" &&
    typeof value.choice === "string" &&
    typeof value.confidence === "number" &&
    Number.isFinite(value.confidence) &&
    isFiniteNumberRecord(value.probabilities)
  );
}

export function isScoreAnswer(value: unknown): value is DecisionScoreAnswer {
  return (
    isRecord(value) &&
    value.type === "score" &&
    typeof value.score === "number" &&
    Number.isFinite(value.score) &&
    typeof value.confidence === "number" &&
    Number.isFinite(value.confidence) &&
    isFiniteNumberRecord(value.probabilities) &&
    isStringRecord(value.legend)
  );
}

export function getNoulAnswer(
  answers: Record<string, DecisionAnswer>,
  key: string
): DecisionNoulAnswer | null {
  const candidate = answers[key];
  return isNoulAnswer(candidate) ? candidate : null;
}

export function getChoiceAnswer(
  answers: Record<string, DecisionAnswer>,
  key: string
): DecisionChoiceAnswer | null {
  const candidate = answers[key];
  return isChoiceAnswer(candidate) ? candidate : null;
}

export function getScoreAnswer(
  answers: Record<string, DecisionAnswer>,
  key: string
): DecisionScoreAnswer | null {
  const candidate = answers[key];
  return isScoreAnswer(candidate) ? candidate : null;
}

function parseAnswersMap(raw: unknown): Record<string, DecisionAnswer> {
  const parsed: Record<string, DecisionAnswer> = {};
  if (!isRecord(raw)) return parsed;
  for (const [key, value] of Object.entries(raw)) {
    if (isNoulAnswer(value) || isChoiceAnswer(value) || isScoreAnswer(value)) {
      parsed[key] = value;
    }
  }
  return parsed;
}

function createAbortRace(signal: AbortSignal): {
  promise: Promise<never>;
  cleanup: () => void;
} {
  let onAbort: (() => void) | null = null;
  const promise = new Promise<never>((_, reject) => {
    const abortError = new Error("Decision request aborted");
    abortError.name = "AbortError";
    if (signal.aborted) {
      reject(abortError);
      return;
    }
    onAbort = () => reject(abortError);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  return {
    promise,
    cleanup: () => {
      if (onAbort) {
        signal.removeEventListener("abort", onAbort);
        onAbort = null;
      }
    },
  };
}

/**
 * Evaluates a batch of closed-set questions via Gemini Decisions API (`gemini-decision-1`).
 * Fail-open contract: NEVER throws; returns `null` when disabled, missing key,
 * timed out, aborted, or when the upstream API fails.
 */
export async function evaluateDecisions(
  options: EvaluateDecisionsOptions
): Promise<EvaluateDecisionsResult | null> {
  if (!isDecisionsApiEnabled()) return null;
  if (!options.input.trim() || Object.keys(options.questions).length === 0) return null;
  if (options.signal?.aborted) return null;

  const model = options.model ?? DECISIONS_DEFAULTS.MODEL_ID;
  const timeoutMs = clampDecisionsTimeoutMs(options.timeoutMs ?? getDecisionsTimeoutMs());
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const mergedSignal = options.signal
    ? AbortSignal.any([timeoutSignal, options.signal])
    : timeoutSignal;

  const abortRace = createAbortRace(mergedSignal);
  // Prevent unhandled rejection if SDK settles before abort triggers
  abortRace.promise.catch(() => {});

  const startedAt = Date.now();

  try {
    const trimmedKey = options.apiKey?.trim();
    const client = trimmedKey ? createGenAIClient(trimmedKey) : getGenAIClient();
    const response = await Promise.race([
      client.decisions.create(
        {
          model,
          input: options.input,
          questions: options.questions,
          api_version: DECISIONS_DEFAULTS.API_VERSION,
        },
        {
          timeout: timeoutMs,
          maxRetries: 0,
          fetchOptions: { signal: mergedSignal },
        }
      ),
      abortRace.promise,
    ]);

    const answers = parseAnswersMap(response?.answers);
    if (Object.keys(answers).length === 0) {
      decisionsLogger.warn("Decisions API returned empty answers payload");
      return null;
    }

    return {
      answers,
      latencyMs: Math.max(0, Date.now() - startedAt),
      model,
    };
  } catch (err: unknown) {
    const safeMsg = formatRedactedError(err);
    decisionsLogger.warn(`Decisions API fail-open (${model}): ${safeMsg}`);
    return null;
  } finally {
    abortRace.cleanup();
  }
}
