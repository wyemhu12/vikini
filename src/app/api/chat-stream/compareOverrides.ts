// /app/api/chat-stream/compareOverrides.ts
// Validates optional compare-mode modelOverride and computes server-enforced ephemeral locks.

import {
  getModelTokenLimit,
  isSelectableChatModelId,
  normalizeModelForApi,
} from "@/lib/core/modelRegistry";

export type CompareModelOverrideValidation =
  | { ok: true; overrideModel?: string }
  | { ok: false; message: string; code: "VALIDATION_ERROR"; status: 400 };

export function validateCompareModelOverride(
  raw: string | undefined
): CompareModelOverrideValidation {
  if (raw === undefined) {
    return { ok: true };
  }
  const trimmed = raw.trim();
  if (!trimmed || !isSelectableChatModelId(trimmed)) {
    return {
      ok: false,
      message: "Invalid modelOverride: model is not selectable for chat",
      code: "VALIDATION_ERROR",
      status: 400,
    };
  }
  return { ok: true, overrideModel: trimmed };
}

export function resolveOverrideModelParams(overrideModel: string): {
  requestedModel: string;
  model: string;
  modelLimitTokens: number;
} {
  return {
    requestedModel: overrideModel,
    model: normalizeModelForApi(overrideModel),
    modelLimitTokens: getModelTokenLimit(overrideModel),
  };
}

export interface CompareStreamLockOptions {
  ephemeral?: boolean;
  skipSaveUserMessage?: boolean;
  skipTitleGeneration?: boolean;
  overrideModel?: string;
  autoRoute?: boolean;
  shouldGenerateTitle: boolean;
  regenerate?: boolean;
}

export interface CompareStreamLocks {
  isEphemeral: boolean;
  requireExistingConversation: boolean;
  skipTruncation: boolean;
  effectiveSkipSaveUserMessage: boolean;
  effectiveShouldGenerateTitle: boolean;
  effectiveAutoRoute: boolean;
}

export function resolveCompareStreamLocks(opts: CompareStreamLockOptions): CompareStreamLocks {
  const isEphemeral = opts.ephemeral === true;
  const forceDisableAutoRoute = isEphemeral || Boolean(opts.overrideModel);
  return {
    isEphemeral,
    requireExistingConversation: isEphemeral,
    skipTruncation: isEphemeral,
    effectiveSkipSaveUserMessage: isEphemeral || Boolean(opts.skipSaveUserMessage),
    effectiveShouldGenerateTitle:
      !isEphemeral && !opts.skipTitleGeneration && opts.shouldGenerateTitle && !opts.regenerate,
    effectiveAutoRoute: forceDisableAutoRoute ? false : Boolean(opts.autoRoute),
  };
}
