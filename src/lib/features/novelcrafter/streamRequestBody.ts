// /lib/features/novelcrafter/streamRequestBody.ts
// Pure builder for POST /api/novelcrafter/stream request body with Prompt Studio overrides

import { resolveEffectiveSlotModel } from "./aiInheritanceTable";
import type { NovelcrafterContextNode } from "./contextNodes";
import { resolveEffectiveContextNodes, resolvePromptActionKey } from "./promptActions";
import { buildActiveCodexContextText } from "./promptBuilder";
import {
  buildStreamPromptOverridePayload,
  type PromptStudioSettings,
} from "./promptStudioSettings";
import { pruneStoryBibleForStream } from "./pruneStoryBibleForStream";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";
import type {
  NovelcrafterActionMode,
  NovelcrafterBibleTarget,
  NovelcrafterBrainstormCategory,
  NovelcrafterDescribeSense,
  NovelcrafterDevelopmentalCriterion,
  NovelcrafterExpandMode,
  NovelcrafterFeatureSlot,
  NovelcrafterFeedbackMode,
  NovelcrafterRewriteMode,
  NovelcrafterRoutingConfig,
  NovelcrafterToneShift,
  NovelcrafterWriteMode,
  StoryBible,
} from "./types";

export interface StreamBodyTriggerParams {
  feature: NovelcrafterFeatureSlot;
  bibleTarget?: NovelcrafterBibleTarget;
  actionMode?: NovelcrafterActionMode;
  writeMode?: NovelcrafterWriteMode;
  toneShift?: NovelcrafterToneShift;
  writeLengthWords?: number;
  keyDetails?: string;
  rewriteMode?: NovelcrafterRewriteMode;
  feedbackMode?: NovelcrafterFeedbackMode;
  feedbackCriteria?: NovelcrafterDevelopmentalCriterion[];
  expandMode?: NovelcrafterExpandMode;
  describeSenses?: NovelcrafterDescribeSense[];
  brainstormCategory?: NovelcrafterBrainstormCategory;
  customInstruction?: string;
  selectedText?: string;
}

export interface StreamBodyContextOptions {
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  storyBible: StoryBible;
  activeChapterId?: string;
  chapterIdsOrder?: readonly string[];
  chapterTitle: string;
  chapterScenes: string;
  chapterExtraInstructions?: string;
  chapterSummary?: string;
  chapterProse: string;
  previousChapterProseTail: string;
  previousChapterSummaries?: string;
}

export interface BuildStreamRequestBodyInput {
  conversationId: string;
  options: StreamBodyContextOptions;
  params: StreamBodyTriggerParams;
  promptSettings?: PromptStudioSettings;
}

export interface NovelcrafterStreamRequestBody {
  conversationId: string;
  model: string;
  feature: NovelcrafterFeatureSlot;
  routing: NovelcrafterRoutingConfig;
  storyBible: StoryBible;
  activeChapterId?: string;
  chapterIdsOrder?: string[];
  chapterTitle: string;
  chapterScenes: string;
  chapterExtraInstructions: string;
  chapterSummary: string;
  chapterProse: string;
  previousChapterProseTail: string;
  previousChapterSummaries: string;
  selectedText: string;
  bibleTarget?: NovelcrafterBibleTarget;
  actionMode: NovelcrafterActionMode;
  writeMode: NovelcrafterWriteMode;
  toneShift?: NovelcrafterToneShift;
  writeLengthWords?: number;
  keyDetails?: string;
  rewriteMode: NovelcrafterRewriteMode;
  feedbackMode: NovelcrafterFeedbackMode;
  feedbackCriteria?: NovelcrafterDevelopmentalCriterion[];
  expandMode: NovelcrafterExpandMode;
  describeSenses?: NovelcrafterDescribeSense[];
  brainstormCategory: NovelcrafterBrainstormCategory;
  customInstruction: string;
  promptDirectiveOverride?: string;
  contextNodes?: NovelcrafterContextNode[];
}

export function buildNovelcrafterStreamRequestBody({
  conversationId,
  options: opts,
  params,
  promptSettings,
}: BuildStreamRequestBodyInput): NovelcrafterStreamRequestBody {
  const actionKey = resolvePromptActionKey(params);
  const rawOverride = promptSettings
    ? buildStreamPromptOverridePayload(actionKey, promptSettings)
    : {};
  const isBibleRewrite = params.feature === "bible" && params.actionMode === "rewrite";
  const promptDirectiveOverride = isBibleRewrite ? undefined : rawOverride.promptDirectiveOverride;
  const contextNodes = rawOverride.contextNodes;

  const effectiveNodes =
    actionKey && contextNodes !== undefined
      ? resolveEffectiveContextNodes(actionKey, contextNodes)
      : undefined;

  const cleanChapterProse = stripInlineBeatBlocks(opts.chapterProse);
  const cleanPreviousTail = stripInlineBeatBlocks(opts.previousChapterProseTail);

  const activeContextText = buildActiveCodexContextText({
    feature: params.feature,
    storyBible: opts.storyBible,
    chapterTitle: opts.chapterTitle,
    chapterScenes: opts.chapterScenes,
    chapterSummary: opts.chapterSummary,
    chapterExtraInstructions: opts.chapterExtraInstructions,
    chapterProse: cleanChapterProse,
    selectedText: params.selectedText,
    keyDetails: params.keyDetails,
    customInstruction: params.customInstruction,
  });

  const prunedBible = pruneStoryBibleForStream(
    opts.storyBible,
    params.feature,
    params.bibleTarget,
    activeContextText,
    params.writeMode,
    effectiveNodes,
    opts.activeChapterId,
    opts.chapterIdsOrder
  );

  return {
    conversationId,
    model: resolveEffectiveSlotModel(
      params.feature,
      opts.selectedModel,
      opts.routing,
      opts.allowedModelIds
    ).modelId,
    feature: params.feature,
    routing: opts.routing,
    storyBible: prunedBible,
    ...(opts.activeChapterId ? { activeChapterId: opts.activeChapterId } : {}),
    ...(opts.chapterIdsOrder ? { chapterIdsOrder: [...opts.chapterIdsOrder] } : {}),
    chapterTitle: opts.chapterTitle,
    chapterScenes: opts.chapterScenes,
    chapterExtraInstructions: opts.chapterExtraInstructions || "",
    chapterSummary: opts.chapterSummary || "",
    chapterProse: cleanChapterProse,
    previousChapterProseTail: cleanPreviousTail,
    previousChapterSummaries: opts.previousChapterSummaries || "",
    selectedText: params.selectedText || "",
    bibleTarget: params.bibleTarget,
    actionMode: params.actionMode || "generate",
    writeMode: params.writeMode || "auto",
    toneShift: params.toneShift,
    writeLengthWords: params.writeLengthWords,
    keyDetails: params.keyDetails,
    rewriteMode: params.rewriteMode || "rephrase",
    feedbackMode: params.feedbackMode || "developmental",
    feedbackCriteria: params.feedbackCriteria,
    expandMode: params.expandMode || "expand",
    describeSenses: params.describeSenses,
    brainstormCategory: params.brainstormCategory || "plot_twists",
    customInstruction: params.customInstruction || "",
    ...(promptDirectiveOverride ? { promptDirectiveOverride } : {}),
    ...(contextNodes ? { contextNodes } : {}),
  };
}
