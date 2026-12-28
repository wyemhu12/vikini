// /lib/core/modelAccess.ts
// Pure, client-safe helper for checking if a model is allowed based on user limits.
// Shares exact normalization logic with limits.ts without requiring server-side database dependencies.

import {
  DEFAULT_MODEL,
  SELECTABLE_MODELS,
  isSelectableChatModelId,
  isSelectableModelId,
  isStrataLocalModel,
  normalizeModelForApi,
  coerceStoredModel,
  MODEL_ALIASES,
} from "./modelRegistry";
import { MODEL_IDS } from "../utils/constants";

/**
 * Count of publicly visible chat models (excludes personal Strata Local LLM).
 */
export const PUBLIC_MODEL_COUNT = SELECTABLE_MODELS.filter(
  (model) => !isStrataLocalModel(model.id)
).length;

/**
 * Canonicalizes an untrusted or DB-stored list of model IDs into deduplicated,
 * currently selectable chat model IDs.
 * Unknown/stale/prototype strings are dropped — NEVER silently mapped to DEFAULT_MODEL.
 */
export function canonicalizeAllowedModels(rawIds: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rawIds) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    let canonical: string | null = null;
    if (isSelectableChatModelId(trimmed)) {
      canonical = trimmed;
    } else if (Object.hasOwn(MODEL_ALIASES, trimmed)) {
      const mapped = MODEL_ALIASES[trimmed];
      if (typeof mapped === "string" && isSelectableChatModelId(mapped)) {
        canonical = mapped;
      }
    }

    if (canonical && !seen.has(canonical)) {
      seen.add(canonical);
      result.push(canonical);
    }
  }

  return result;
}

/**
 * Checks if a model ID is allowed given a user's allowed model list/set.
 * - Handles exact IDs, API normalized IDs, and stored coerced aliases.
 * - Blocks unknown/garbage strings from false-positive matching DEFAULT_MODEL.
 * - If allowedModelIds is empty, permits all valid models (e.g. unconstrained or loading).
 */
export function isModelAllowedById(
  modelId: string,
  allowedModelIds: ReadonlySet<string> | readonly string[]
): boolean {
  const trimmed = modelId.trim();
  if (!trimmed) return false;

  const allowedSet = allowedModelIds instanceof Set ? allowedModelIds : new Set(allowedModelIds);

  // If no restrictions are specified, permit any valid selectable model
  if (allowedSet.size === 0) {
    return isSelectableModelId(trimmed) || Object.hasOwn(MODEL_ALIASES, trimmed);
  }

  // Studios are internal models and always permitted for whitelisted users
  if (trimmed === MODEL_IDS.NOVELCRAFTER || trimmed === MODEL_IDS.IMAGE_STUDIO) {
    return true;
  }

  const isKnown = isSelectableModelId(trimmed) || Object.hasOwn(MODEL_ALIASES, trimmed);
  if (!isKnown) {
    return false;
  }

  const normalized = normalizeModelForApi(trimmed);
  const coerced = coerceStoredModel(trimmed);

  // Check direct match on the requested model
  if (allowedSet.has(trimmed) || allowedSet.has(normalized) || allowedSet.has(coerced)) {
    return true;
  }

  // Check reverse match against allowed items (if user has alias or normalized form in allowed list)
  for (const rawItem of allowedSet) {
    const item = rawItem.trim();
    if (!item || (!isSelectableModelId(item) && !Object.hasOwn(MODEL_ALIASES, item))) {
      continue;
    }
    if (
      item === trimmed ||
      item === normalized ||
      item === coerced ||
      normalizeModelForApi(item) === normalized ||
      coerceStoredModel(item) === coerced
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Reconciles a persisted/selected story model against the user's resolved allowed models.
 * Never overwrites the user's selection while permissions are loading or if the permission
 * fetch failed (!isPermissionsResolved), or if no selectable models match the allowlist.
 */
export function reconcileAllowedStoryModel(
  selectedModel: string,
  allowedModelIds: ReadonlySet<string>,
  modelsLoading: boolean,
  isPermissionsResolved: boolean,
  fallbackModel: string = DEFAULT_MODEL
): { model: string; didFallback: boolean } {
  if (!isPermissionsResolved || modelsLoading || allowedModelIds.size === 0) {
    return { model: selectedModel, didFallback: false };
  }
  if (isModelAllowedById(selectedModel, allowedModelIds)) {
    return { model: selectedModel, didFallback: false };
  }
  let targetFallback = fallbackModel;
  if (!isModelAllowedById(targetFallback, allowedModelIds)) {
    const firstAllowed = SELECTABLE_MODELS.find((m) => isModelAllowedById(m.id, allowedModelIds));
    if (!firstAllowed) {
      return { model: selectedModel, didFallback: false };
    }
    targetFallback = firstAllowed.id;
  }
  return { model: targetFallback, didFallback: true };
}
