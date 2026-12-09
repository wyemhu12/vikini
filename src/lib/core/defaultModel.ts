// /lib/core/defaultModel.ts
// Pure, client- and server-safe default model resolution helpers.

import { DEFAULT_MODEL, SELECTABLE_MODELS, isSelectableChatModelId } from "./modelRegistry";
import { isModelAllowedById } from "./modelAccess";

export const LANDING_MODEL_SCHEMA_KEY = "vikini-landing-model-schema";
export const LANDING_MODEL_SCHEMA_VERSION = "v2";
export const LEGACY_LANDING_MODEL_KEY = "vikini-landing-model";

function hasRestrictions(allowedModelIds: ReadonlySet<string> | readonly string[]): boolean {
  return "size" in allowedModelIds ? allowedModelIds.size > 0 : allowedModelIds.length > 0;
}

/**
 * Resolves the effective default chat model for a user.
 *
 * Priority:
 * 1. User's stored `default_model` if it is a valid selectable chat model AND permitted by rank.
 * 2. System `DEFAULT_MODEL` ("openai/gpt-oss-120b") if permitted (or while permissions are unresolved / unconstrained).
 * 3. First selectable model permitted by `allowedModelIds`.
 * 4. Final fallback to `DEFAULT_MODEL`.
 */
export function resolveEffectiveDefaultModel(
  userDefaultModel: string | null | undefined,
  allowedModelIds: ReadonlySet<string> | readonly string[],
  isPermissionsResolved: boolean = true
): string {
  const candidate = typeof userDefaultModel === "string" ? userDefaultModel.trim() : "";
  const constrained = isPermissionsResolved && hasRestrictions(allowedModelIds);

  if (candidate && isSelectableChatModelId(candidate)) {
    if (!constrained || isModelAllowedById(candidate, allowedModelIds)) {
      return candidate;
    }
  }

  if (!constrained || isModelAllowedById(DEFAULT_MODEL, allowedModelIds)) {
    return DEFAULT_MODEL;
  }

  const firstAllowed = SELECTABLE_MODELS.find((m) => isModelAllowedById(m.id, allowedModelIds));
  return firstAllowed?.id ?? DEFAULT_MODEL;
}

export interface ResolveLandingModelInput {
  userDefaultModel: string | null;
  allowedModelIds: ReadonlySet<string>;
  isPermissionsResolved: boolean;
  manualOverrideModel: string | null;
}

/**
 * Resolves the active model shown on the Landing / New Chat composer.
 * Preserves an in-session manual override if it remains valid and allowed;
 * otherwise falls back to `resolveEffectiveDefaultModel(...)`.
 */
export function resolveLandingModelOnLoad(input: ResolveLandingModelInput): string {
  const { userDefaultModel, allowedModelIds, isPermissionsResolved, manualOverrideModel } = input;
  const override = typeof manualOverrideModel === "string" ? manualOverrideModel.trim() : "";
  const constrained = isPermissionsResolved && allowedModelIds.size > 0;

  if (override && isSelectableChatModelId(override)) {
    if (!constrained || isModelAllowedById(override, allowedModelIds)) {
      return override;
    }
  }

  return resolveEffectiveDefaultModel(userDefaultModel, allowedModelIds, isPermissionsResolved);
}
