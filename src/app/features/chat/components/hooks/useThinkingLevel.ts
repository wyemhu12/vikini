// /app/features/chat/components/hooks/useThinkingLevel.ts
"use client";

import { useCallback, useEffect, useState } from "react";
import {
  MODEL_ALIASES,
  getSupportedGeminiThinkingLevels,
  clampGeminiThinkingLevel,
  isGLMModel,
  isGemini4Model,
  isStrataLocalModel,
  modelSupportsClaudeThinking,
  modelSupportsOpenUncensoredReasoningEffort,
  normalizeModelForApi,
} from "@/lib/core/modelRegistry";
import { MODEL_IDS } from "@/lib/utils/constants";

/**
 * Thinking levels supported by AI models.
 * - "off" (default): No thinking mode
 * - "low": Faster responses, less reasoning
 * - "medium": Balanced (Gemini Flash / Gemini 4)
 * - "high": Deep reasoning (default on Gemini 4 Hydrogen & Neon)
 * - "xhigh": Maximum reasoning depth (Gemini 4 Hydrogen & Neon)
 * - "minimal": Near-zero thinking (Gemini Flash-Lite only)
 */
export type ThinkingLevel = "off" | "high" | "low" | "medium" | "minimal" | "xhigh";

/**
 * Check if a model is a Gemini 3 or Gemini 4 model (supports thinkingLevel config)
 */
export function isGemini3Model(model: string): boolean {
  const id = Object.hasOwn(MODEL_ALIASES, model) ? MODEL_ALIASES[model] : model;
  return id.includes("gemini-3") || id.includes("gemini-4");
}

/**
 * Check if a model is a Claude model that supports thinking (Sonnet, Opus, Claude 5.5 Haiku).
 */
export function isClaudeThinkingModel(model: string): boolean {
  return modelSupportsClaudeThinking(model);
}

/**
 * Check if a model has thinking enabled by default upstream when user has not explicitly stored a preference.
 */
export function isThinkingDefaultOnModel(model: string): boolean {
  const raw = String(model || "").trim();
  if (!raw) return false;
  return normalizeModelForApi(raw) === MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED;
}

/**
 * Check if a model is the local Strata LLM model (supports off/low/medium/high thinking budget)
 */
export function isStrataLocalThinkingModel(model: string): boolean {
  return isStrataLocalModel(model);
}

/**
 * Check if a model supports thinking UI toggle
 * - Gemini 3+/4+: thinkingLevel
 * - Claude Sonnet/Opus/Haiku 5.5: extended/adaptive thinking
 * - OpenUncensored reasoning_effort models (DeepSeek V4.1 Flash Uncensored Thinking, Qwen4 35B A3B Uncensored)
 * - OpenRouter GLM 5.2: off/high
 * - Local Strata LLM: reasoning_effort + reasoning_budget_tokens
 */
export function modelSupportsThinkingUI(model: string): boolean {
  return (
    isStrataLocalThinkingModel(model) ||
    isGemini3Model(model) ||
    isClaudeThinkingModel(model) ||
    modelSupportsOpenUncensoredReasoningEffort(model) ||
    isGLMModel(model)
  );
}

interface UseThinkingLevelResult {
  /** Current thinking level preference */
  thinkingLevel: ThinkingLevel;
  /** Update thinking level */
  setThinkingLevel: (level: ThinkingLevel) => void;
  /** Whether current model supports thinking level config */
  isThinkingEnabled: boolean;
  /** Whether current model supports extended levels (medium/minimal) */
  hasExtendedLevels: boolean;
  /** Available options for current model */
  availableLevels: ThinkingLevel[];
}

/**
 * Get available thinking levels for a model.
 */
export function getAvailableThinkingLevels(currentModel: string): ThinkingLevel[] {
  if (isStrataLocalThinkingModel(currentModel)) {
    return ["off", "low", "medium", "high"];
  }
  if (isGLMModel(currentModel)) return ["off", "high"];
  if (isClaudeThinkingModel(currentModel)) return ["off", "high"];
  if (modelSupportsOpenUncensoredReasoningEffort(currentModel)) {
    return ["off", "low", "high", "xhigh"];
  }
  if (isGemini4Model(currentModel)) {
    // Gemini 4 cannot disable thinking; expose only ["low", "medium", "high", "xhigh"]
    return [...getSupportedGeminiThinkingLevels(currentModel)];
  }
  const geminiSupported = getSupportedGeminiThinkingLevels(currentModel);
  if (geminiSupported.length > 0) {
    return ["off", ...geminiSupported];
  }
  return ["off", "low", "high"];
}

/**
 * Single Source of Truth for effective thinking level derived at render time.
 * Maps requested thinking level to valid supported level for the current model.
 */
export function getEffectiveThinkingLevel(
  currentModel: string,
  requestedLevel: ThinkingLevel
): ThinkingLevel {
  if (isGemini4Model(currentModel)) {
    // Thinking cannot be disabled on Gemini 4; map "off" or "minimal" to "low"
    return clampGeminiThinkingLevel(
      currentModel,
      requestedLevel === "off" ? "low" : requestedLevel
    );
  }

  if (requestedLevel === "off" || !modelSupportsThinkingUI(currentModel)) {
    return "off";
  }

  if (isStrataLocalThinkingModel(currentModel)) {
    if (requestedLevel === "minimal") return "low";
    if (requestedLevel === "xhigh") return "high";
    if (requestedLevel === "low" || requestedLevel === "medium" || requestedLevel === "high") {
      return requestedLevel;
    }
    return "off";
  }

  if (isGLMModel(currentModel)) {
    // GLM only supports off/high; any non-off level activates high reasoning
    return "high";
  }

  if (isClaudeThinkingModel(currentModel)) {
    // Claude only supports off/high; any non-off level activates thinking (high)
    return "high";
  }

  if (modelSupportsOpenUncensoredReasoningEffort(currentModel)) {
    // OpenUncensored reasoning_effort: minimal/low/medium -> low, high -> high, xhigh -> xhigh
    if (requestedLevel === "xhigh") return "xhigh";
    if (requestedLevel === "high") return "high";
    return "low";
  }

  if (isGemini3Model(currentModel)) {
    // Gemini 3+: clamp directly based on model capabilities
    return clampGeminiThinkingLevel(currentModel, requestedLevel);
  }

  return "off";
}

/**
 * Client-side preference store for Thinking Level.
 * - Persists to localStorage key: vikini.thinkingLevel
 * - Active for Gemini 3+/4+, Claude Sonnet/Opus, DeepSeek V4, GLM, and Strata Local
 * - Default: "off" (no thinking mode)
 */
export function useThinkingLevel(currentModel: string): UseThinkingLevelResult {
  const [storedPreference, setStoredPreference] = useState<ThinkingLevel | null>(null);

  const thinkingLevel: ThinkingLevel =
    storedPreference ??
    (isThinkingDefaultOnModel(currentModel)
      ? "high"
      : isGemini4Model(currentModel)
        ? "high"
        : "off");

  // Thinking toggle visible for Gemini 3+, Claude, OpenUncensored reasoning_effort, OpenRouter GLM 5.2, and Strata Local
  const isThinkingEnabled = modelSupportsThinkingUI(currentModel);
  // Extended levels check via supported levels
  const hasExtendedLevels = getSupportedGeminiThinkingLevels(currentModel).includes("minimal");
  // Available levels based on model
  const availableLevels = getAvailableThinkingLevels(currentModel);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem("vikini.thinkingLevel");
      if (stored && ["off", "high", "low", "medium", "minimal", "xhigh"].includes(stored)) {
        setStoredPreference(stored as ThinkingLevel);
      }
    } catch {
      // Ignore errors
    }
  }, []);

  const setThinkingLevel = useCallback((level: ThinkingLevel) => {
    setStoredPreference(level);
    try {
      localStorage.setItem("vikini.thinkingLevel", level);
    } catch {
      // Ignore errors
    }
  }, []);

  return {
    thinkingLevel,
    setThinkingLevel,
    isThinkingEnabled,
    hasExtendedLevels,
    availableLevels,
  };
}

const LEVEL_ORDER: Record<ThinkingLevel, number> = {
  off: 0,
  minimal: 1,
  low: 2,
  medium: 3,
  high: 4,
  xhigh: 5,
};

/**
 * Returns the next lower thinking level from the available levels.
 * Only degrades to active thinking levels (minimal, low, medium, high), never to "off".
 * Returns null if current level is already at the lowest active level or no lower level is available.
 */
export function getLowerThinkingLevel(
  current: ThinkingLevel,
  availableLevels: ThinkingLevel[]
): ThinkingLevel | null {
  const currentRank = LEVEL_ORDER[current] ?? 0;
  const lowerCandidates = availableLevels
    .filter((lvl) => lvl !== "off" && (LEVEL_ORDER[lvl] ?? 0) < currentRank)
    .sort((a, b) => (LEVEL_ORDER[b] ?? 0) - (LEVEL_ORDER[a] ?? 0));

  return lowerCandidates[0] ?? null;
}
