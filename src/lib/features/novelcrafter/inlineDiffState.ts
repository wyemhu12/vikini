// /lib/features/novelcrafter/inlineDiffState.ts
// Pure state machine and retry parameter builder for Tiptap Inline AI Diff reviews.

import type { StreamBodyTriggerParams } from "./streamRequestBody";

export type InlineAiDiffKind = "write" | "rewrite" | "beat";
export type InlineAiDiffModifier = "same" | "shorter" | "longer";

export interface InlineAiDiffState {
  id: string;
  chapterId: string;
  kind: InlineAiDiffKind;
  status: "streaming" | "pending_review";
  originalRange: { from: number; to: number; text: string } | null;
  generatedRange: { from: number; to: number };
  generatedMarkdown: string;
  retryParams: StreamBodyTriggerParams;
  beatId?: string;
  allowRetry?: boolean;
}

export function createInlineAiDiffSession(params: {
  id: string;
  chapterId: string;
  kind: InlineAiDiffKind;
  originalRange: { from: number; to: number; text: string } | null;
  insertAt: number;
  retryParams: StreamBodyTriggerParams;
  beatId?: string;
  allowRetry?: boolean;
}): InlineAiDiffState {
  return {
    id: params.id,
    chapterId: params.chapterId,
    kind: params.kind,
    status: "streaming",
    originalRange: params.originalRange ? { ...params.originalRange } : null,
    generatedRange: { from: params.insertAt, to: params.insertAt },
    generatedMarkdown: "",
    retryParams: { ...params.retryParams },
    ...(params.beatId ? { beatId: params.beatId } : {}),
    ...(params.allowRetry === false ? { allowRetry: false } : {}),
  };
}

export function buildRetryStreamParams(
  base: StreamBodyTriggerParams,
  modifier: InlineAiDiffModifier = "same"
): StreamBodyTriggerParams {
  if (modifier === "same") {
    return { ...base };
  }
  const lengthAdjustment =
    modifier === "shorter"
      ? "Make this variation ~35% shorter, tighter, and more concise."
      : "Expand this variation with ~40% more vivid sensory detail and pacing depth.";
  const prevCustom = base.customInstruction?.trim();
  const nextCustom = prevCustom ? `${prevCustom}\n${lengthAdjustment}` : lengthAdjustment;

  if (base.feature === "write" && typeof base.writeLengthWords === "number") {
    const factor = modifier === "shorter" ? 0.65 : 1.4;
    const adjustedWords = Math.max(50, Math.min(4000, Math.round(base.writeLengthWords * factor)));
    return { ...base, writeLengthWords: adjustedWords, customInstruction: nextCustom };
  }
  if (modifier === "shorter") {
    return { ...base, rewriteMode: "shorter", customInstruction: nextCustom };
  }
  if (modifier === "longer") {
    return { ...base, rewriteMode: "more_descriptive", customInstruction: nextCustom };
  }
  return { ...base, customInstruction: nextCustom };
}
