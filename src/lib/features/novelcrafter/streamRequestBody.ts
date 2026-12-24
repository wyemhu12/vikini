// /lib/features/novelcrafter/streamRequestBody.ts
// Pure builder for POST /api/novelcrafter/stream request body with Prompt Studio overrides

import { resolveEffectiveSlotModel } from "./aiInheritanceTable";
import { computeDynamicContextBudget } from "./contextBudget";
import type { NovelcrafterContextNode } from "./contextNodes";
import { resolveEffectiveContextNodes, resolvePromptActionKey } from "./promptActions";
import { buildActiveCodexContextText } from "./promptBuilder";
import {
  buildStreamPromptOverridePayload,
  type PromptStudioSettings,
} from "./promptStudioSettings";
import { pruneStoryBibleForStream } from "./pruneStoryBibleForStream";
import type { WrittenChapterContextItem } from "./streamSchemas";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";
import { buildWrittenChaptersContext } from "./writtenChaptersContext";
import type {
  CrossChapterSummaryItem,
  NovelcrafterActionMode,
  NovelcrafterAiOutputLanguage,
  NovelcrafterBibleTarget,
  NovelcrafterBrainstormCategory,
  NovelcrafterChapter,
  NovelcrafterDescribeSense,
  NovelcrafterDevelopmentalCriterion,
  NovelcrafterExpandMode,
  NovelcrafterFeatureSlot,
  NovelcrafterFeedbackMode,
  NovelcrafterRewriteMode,
  NovelcrafterRoutingConfig,
  NovelcrafterToneShift,
  NovelcrafterWizardTask,
  NovelcrafterWriteMode,
  StoryBible,
} from "./types";

export interface StreamBodyTriggerParams {
  feature: NovelcrafterFeatureSlot;
  bibleTarget?: NovelcrafterBibleTarget;
  wizardTask?: NovelcrafterWizardTask;
  actionMode?: NovelcrafterActionMode;
  writeMode?: NovelcrafterWriteMode;
  toneShift?: NovelcrafterToneShift;
  writeLengthWords?: number;
  keyDetails?: string;
  rewriteMode?: NovelcrafterRewriteMode;
  feedbackMode?: NovelcrafterFeedbackMode;
  feedbackCriteria?: NovelcrafterDevelopmentalCriterion[];
  crossChapterSummaries?: readonly CrossChapterSummaryItem[];
  expandMode?: NovelcrafterExpandMode;
  describeSenses?: NovelcrafterDescribeSense[];
  brainstormCategory?: NovelcrafterBrainstormCategory;
  customInstruction?: string;
  selectedText?: string;
  aiOutputLanguage?: NovelcrafterAiOutputLanguage;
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
  chapters?: readonly Pick<
    NovelcrafterChapter,
    "id" | "title" | "actTitle" | "summary" | "content"
  >[];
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
  crossChapterSummaries?: CrossChapterSummaryItem[];
  writtenChapters?: WrittenChapterContextItem[];
  selectedText: string;
  bibleTarget?: NovelcrafterBibleTarget;
  wizardTask?: NovelcrafterWizardTask;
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
  aiOutputLanguage?: NovelcrafterAiOutputLanguage;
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
  const aiOutputLanguage = params.aiOutputLanguage ?? promptSettings?.aiOutputLanguage;

  const isCrossChapterFeedback =
    params.feature === "feedback" && params.feedbackMode === "cross_chapter";
  const crossSummaries = isCrossChapterFeedback ? (params.crossChapterSummaries ?? []) : [];
  const effectiveActiveChapterId =
    isCrossChapterFeedback && crossSummaries.length > 0
      ? crossSummaries[crossSummaries.length - 1].chapterId
      : opts.activeChapterId;

  const cleanChapterProse = isCrossChapterFeedback ? "" : stripInlineBeatBlocks(opts.chapterProse);
  const cleanPreviousTail = isCrossChapterFeedback
    ? ""
    : stripInlineBeatBlocks(opts.previousChapterProseTail);

  const activeContextText = isCrossChapterFeedback
    ? buildActiveCodexContextText({
        feature: "feedback",
        feedbackMode: "cross_chapter",
        crossChapterSummaries: crossSummaries,
        customInstruction: params.customInstruction,
      })
    : buildActiveCodexContextText({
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
    effectiveActiveChapterId,
    opts.chapterIdsOrder,
    params.wizardTask
  );

  const effectiveModel = resolveEffectiveSlotModel(
    params.feature,
    opts.selectedModel,
    opts.routing,
    opts.allowedModelIds
  ).modelId;

  let writtenChapters: WrittenChapterContextItem[] = [];
  if (
    params.feature === "bible" &&
    (params.bibleTarget === "synopsis" || params.bibleTarget === "outline") &&
    opts.chapters?.length
  ) {
    const effectiveChapters = opts.chapters.map((ch) =>
      opts.activeChapterId && ch.id === opts.activeChapterId
        ? { ...ch, content: opts.chapterProse }
        : ch
    );
    writtenChapters = buildWrittenChaptersContext(
      effectiveChapters,
      computeDynamicContextBudget(effectiveModel).crossChapterSummariesChars
    );
  }

  return {
    conversationId,
    model: effectiveModel,
    feature: params.feature,
    routing: opts.routing,
    storyBible: prunedBible,
    ...(effectiveActiveChapterId ? { activeChapterId: effectiveActiveChapterId } : {}),
    ...(opts.chapterIdsOrder ? { chapterIdsOrder: [...opts.chapterIdsOrder] } : {}),
    chapterTitle: isCrossChapterFeedback ? "" : opts.chapterTitle,
    chapterScenes: isCrossChapterFeedback ? "" : opts.chapterScenes,
    chapterExtraInstructions: isCrossChapterFeedback ? "" : opts.chapterExtraInstructions || "",
    chapterSummary: isCrossChapterFeedback ? "" : opts.chapterSummary || "",
    chapterProse: cleanChapterProse,
    previousChapterProseTail: cleanPreviousTail,
    previousChapterSummaries: isCrossChapterFeedback ? "" : opts.previousChapterSummaries || "",
    ...(isCrossChapterFeedback ? { crossChapterSummaries: [...crossSummaries] } : {}),
    ...(writtenChapters.length > 0 ? { writtenChapters } : {}),
    selectedText: isCrossChapterFeedback ? "" : params.selectedText || "",
    bibleTarget: params.bibleTarget,
    ...(params.wizardTask ? { wizardTask: params.wizardTask } : {}),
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
    ...(aiOutputLanguage ? { aiOutputLanguage } : {}),
  };
}
