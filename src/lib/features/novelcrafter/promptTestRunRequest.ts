// /lib/features/novelcrafter/promptTestRunRequest.ts
// Safe non-mutating stream request builder for Prompt Studio "Test-Run on Current Chapter" (Phase 4 Wave 7).

import type { NovelcrafterContextNode } from "./contextNodes";
import type { NovelcrafterPromptActionKey } from "./promptActions";
import {
  createDefaultPromptStudioSettings,
  type PromptStudioSettings,
} from "./promptStudioSettings";
import { buildCrossChapterSelection } from "./crossChapterFeedback";
import {
  buildNovelcrafterStreamRequestBody,
  type NovelcrafterStreamRequestBody,
  type StreamBodyTriggerParams,
} from "./streamRequestBody";
import type { CrossChapterSummaryItem } from "./streamSchemas";
import type {
  NovelcrafterAiOutputLanguage,
  NovelcrafterBibleTarget,
  NovelcrafterBrainstormCategory,
  NovelcrafterChapter,
  NovelcrafterExpandMode,
  NovelcrafterFeedbackMode,
  NovelcrafterRewriteMode,
  NovelcrafterRoutingConfig,
  NovelcrafterWriteMode,
  StoryBible,
} from "./types";

const SAMPLE_PROSE =
  "Cơn mưa cuối thu gõ nhẹ lên mái ngói cũ, mang theo mùi đất ẩm và tiếng chuông chùa vọng từ triền đồi.";
const SAMPLE_SELECTION =
  "Ánh đèn dầu hắt bóng dài trên vách gỗ khi cô mở lá thư chưa từng được gửi đi.";
const SAMPLE_CROSS_CHAPTER_SUMMARIES: CrossChapterSummaryItem[] = [
  {
    chapterId: "sample-ch-1",
    chapterIndex: 1,
    title: "Chương 1: Khởi đầu",
    summary: "Nhân vật chính rời làng mang theo chiếc chìa khóa đồng của người cha mất tích.",
  },
  {
    chapterId: "sample-ch-2",
    chapterIndex: 2,
    title: "Chương 2: Cánh cổng",
    summary:
      "Tại thành phố cổ, chìa khóa phản ứng trước cánh cổng phong ấn dưới tầng hầm thư viện.",
  },
];

export interface BuildPromptTestRunInput {
  actionKey: NovelcrafterPromptActionKey;
  draftDirective: string;
  draftNodes: readonly NovelcrafterContextNode[];
  conversationId: string;
  selectedModel: string;
  allowedModelIds?: ReadonlySet<string>;
  routing: NovelcrafterRoutingConfig;
  storyBible: StoryBible;
  activeChapter: NovelcrafterChapter;
  chapters: readonly NovelcrafterChapter[];
  previousChapterProseTail?: string;
  previousChapterSummaries?: string;
  aiOutputLanguage?: NovelcrafterAiOutputLanguage;
}

export function triggerParamsFromActionKey(
  actionKey: NovelcrafterPromptActionKey,
  selectedText: string
): StreamBodyTriggerParams {
  const [feature, sub] = actionKey.split(":") as [string, string];
  switch (feature) {
    case "bible":
      return {
        feature: "bible",
        bibleTarget: sub as NovelcrafterBibleTarget,
        actionMode: "generate",
      };
    case "write":
      return {
        feature: "write",
        writeMode: sub as NovelcrafterWriteMode,
        writeLengthWords: 220,
      };
    case "rewrite":
      return {
        feature: "rewrite",
        rewriteMode: sub as NovelcrafterRewriteMode,
        selectedText,
      };
    case "feedback":
      return {
        feature: "feedback",
        feedbackMode: sub as NovelcrafterFeedbackMode,
      };
    case "expand":
      return {
        feature: "expand",
        expandMode: sub as NovelcrafterExpandMode,
        selectedText,
      };
    case "brainstorm":
    default:
      return {
        feature: "brainstorm",
        brainstormCategory: (sub || "plot_twists") as NovelcrafterBrainstormCategory,
      };
  }
}

export function buildPromptTestRunRequest(input: BuildPromptTestRunInput): {
  body: NovelcrafterStreamRequestBody;
  usedSampleFallback: boolean;
} {
  const cleanProse = input.activeChapter.content.trim();
  const needsSelection =
    input.actionKey.startsWith("rewrite:") || input.actionKey.startsWith("expand:");

  const selectedText = needsSelection ? cleanProse.slice(0, 600) || SAMPLE_SELECTION : "";
  const effectiveChapterProse = cleanProse || SAMPLE_PROSE;

  const baseSettings = createDefaultPromptStudioSettings();
  const tempSettings: PromptStudioSettings = {
    ...baseSettings,
    ...(input.aiOutputLanguage ? { aiOutputLanguage: input.aiOutputLanguage } : {}),
    overrides: {
      [input.actionKey]: {
        directive: input.draftDirective,
        contextNodes: [...input.draftNodes],
      },
    },
  };

  const triggerParams = triggerParamsFromActionKey(input.actionKey, selectedText);
  let usedSampleFallback = cleanProse.length === 0;
  if (input.actionKey === "feedback:cross_chapter") {
    const selection = buildCrossChapterSelection({
      chapters: input.chapters,
      scope: "all",
      rangeStart: 1,
      rangeEnd: input.chapters.length,
    });
    if (selection.summarizedItems.length >= 2 && !selection.exceedsCap) {
      triggerParams.crossChapterSummaries = selection.summarizedItems;
      usedSampleFallback = false;
    } else {
      triggerParams.crossChapterSummaries = SAMPLE_CROSS_CHAPTER_SUMMARIES;
      usedSampleFallback = true;
    }
  }
  const body = buildNovelcrafterStreamRequestBody({
    conversationId: input.conversationId,
    options: {
      selectedModel: input.selectedModel,
      allowedModelIds: input.allowedModelIds,
      routing: input.routing,
      storyBible: input.storyBible,
      activeChapterId: input.activeChapter.id,
      chapterIdsOrder: input.chapters.map((c) => c.id),
      chapterTitle: input.activeChapter.title || "Chương 1",
      chapterScenes: input.activeChapter.scenes,
      chapterExtraInstructions: input.activeChapter.extraInstructions,
      chapterSummary: input.activeChapter.summary ?? "",
      chapterProse: effectiveChapterProse,
      previousChapterProseTail: input.previousChapterProseTail ?? "",
      previousChapterSummaries: input.previousChapterSummaries ?? "",
    },
    params: triggerParams,
    promptSettings: tempSettings,
  });

  return { body, usedSampleFallback };
}
