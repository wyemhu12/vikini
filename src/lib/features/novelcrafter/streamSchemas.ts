// /lib/features/novelcrafter/streamSchemas.ts
// Request/response Zod v4 schemas and prompt input contract (no dependency on ./types to avoid ESM TDZ cycles).

import { z } from "zod";
import { UUID_REGEX } from "@/lib/utils/constants";
import {
  MAX_PROMPT_DIRECTIVE_OVERRIDE_CHARS,
  NOVELCRAFTER_CONTEXT_NODES,
  type NovelcrafterContextNode,
} from "./contextNodes";
import {
  MAX_CHAPTERS,
  MAX_CHAPTER_ACT_CHARS,
  MAX_CHAPTER_PROSE_CHARS,
  MAX_CHAPTER_SNAPSHOTS,
  MAX_CHAPTER_SUMMARY_CHARS,
  MAX_CROSS_CHAPTER_SUMMARIES,
  MAX_CUSTOM_INSTRUCTION_CHARS,
  MAX_FEEDBACK_ITEMS_PER_CHAPTER,
  MAX_WRITE_LENGTH_WORDS,
  MAX_WRITTEN_CHAPTER_CONTEXT_ITEMS,
  MAX_WRITTEN_CHAPTER_EXCERPT_CHARS,
  MIN_CROSS_CHAPTER_SUMMARIES,
  MIN_WRITE_LENGTH_WORDS,
  NOVELCRAFTER_ACTION_MODES,
  NOVELCRAFTER_AI_OUTPUT_LANGUAGES,
  NOVELCRAFTER_BIBLE_TARGETS,
  NOVELCRAFTER_BRAINSTORM_CATEGORIES,
  NOVELCRAFTER_DESCRIBE_SENSES,
  NOVELCRAFTER_DEVELOPMENTAL_CRITERIA,
  NOVELCRAFTER_EXPAND_MODES,
  NOVELCRAFTER_FEATURE_SLOTS,
  NOVELCRAFTER_FEEDBACK_MODES,
  NOVELCRAFTER_REWRITE_MODES,
  NOVELCRAFTER_TONE_SHIFTS,
  NOVELCRAFTER_WIZARD_TASKS,
  NOVELCRAFTER_WRITE_MODES,
  type NovelcrafterActionMode,
  type NovelcrafterAiOutputLanguage,
  type NovelcrafterBibleTarget,
  type NovelcrafterBrainstormCategory,
  type NovelcrafterDescribeSense,
  type NovelcrafterDevelopmentalCriterion,
  type NovelcrafterExpandMode,
  type NovelcrafterFeatureSlot,
  type NovelcrafterFeedbackMode,
  type NovelcrafterRewriteMode,
  type NovelcrafterToneShift,
  type NovelcrafterWizardTask,
  type NovelcrafterWriteMode,
} from "./storyConstants";
import {
  NovelcrafterChapterSnapshotSchema,
  NovelcrafterFeedbackItemSchema,
  NovelcrafterRoutingConfigSchema,
  NovelcrafterStoryStateSchema,
  StoryBibleSchema,
  type StoryBible,
} from "./storySchemas";

export const NovelcrafterPutStateRequestSchema = z.object({
  conversationId: z.string().regex(UUID_REGEX, "Invalid conversationId"),
  state: NovelcrafterStoryStateSchema,
  allowDestructive: z.boolean().optional().default(false),
});
export type NovelcrafterPutStateRequest = z.infer<typeof NovelcrafterPutStateRequestSchema>;

export const NovelcrafterChapterPatchSchema = z
  .object({
    title: z.string().min(1).max(200).optional(),
    actTitle: z.string().max(MAX_CHAPTER_ACT_CHARS).nullable().optional(),
    scenes: z.string().max(30_000).optional(),
    extraInstructions: z.string().max(4_000).optional(),
    summary: z.string().max(MAX_CHAPTER_SUMMARY_CHARS).nullable().optional(),
    content: z.string().max(MAX_CHAPTER_PROSE_CHARS).optional(),
    feedbackItems: z
      .array(NovelcrafterFeedbackItemSchema)
      .max(MAX_FEEDBACK_ITEMS_PER_CHAPTER)
      .optional(),
    snapshots: z.array(NovelcrafterChapterSnapshotSchema).max(MAX_CHAPTER_SNAPSHOTS).optional(),
    updatedAt: z.number().int().nonnegative().optional(),
  })
  .refine((patch) => Object.values(patch).some((val) => val !== undefined), {
    message: "At least one chapter patch field must be provided",
  });
export type NovelcrafterChapterPatch = z.infer<typeof NovelcrafterChapterPatchSchema>;

export const NovelcrafterPatchChapterRequestSchema = z.object({
  conversationId: z.string().regex(UUID_REGEX, "Invalid conversationId"),
  expectedVersion: z.number().int().positive(),
  patch: NovelcrafterChapterPatchSchema,
  allowDestructive: z.boolean().optional().default(false),
});
export type NovelcrafterPatchChapterRequest = z.infer<typeof NovelcrafterPatchChapterRequestSchema>;

export const CrossChapterSummaryItemSchema = z.object({
  chapterId: z.string().min(1).max(100),
  chapterIndex: z.number().int().min(1).max(MAX_CHAPTERS),
  title: z.string().min(1).max(200),
  actTitle: z.string().max(MAX_CHAPTER_ACT_CHARS).optional(),
  summary: z
    .string()
    .max(MAX_CHAPTER_SUMMARY_CHARS)
    .refine((v) => v.trim().length > 0, {
      message: "Cross-chapter summary item cannot be empty",
    }),
});
export type CrossChapterSummaryItem = z.infer<typeof CrossChapterSummaryItemSchema>;

export const WrittenChapterContextItemSchema = z.object({
  chapterId: z.string().min(1).max(100),
  chapterIndex: z.number().int().min(1).max(MAX_CHAPTERS),
  title: z.string().min(1).max(200),
  actTitle: z.string().max(MAX_CHAPTER_ACT_CHARS).optional(),
  source: z.enum(["summary", "prose"]),
  text: z
    .string()
    .max(MAX_WRITTEN_CHAPTER_EXCERPT_CHARS)
    .refine((v) => v.trim().length > 0, {
      message: "Written chapter context item cannot be empty",
    }),
});
export type WrittenChapterContextItem = z.infer<typeof WrittenChapterContextItemSchema>;

export interface BuildUserPromptInput {
  model?: string;
  feature: NovelcrafterFeatureSlot;
  storyBible: StoryBible;
  chapterTitle?: string;
  activeChapterId?: string;
  chapterIdsOrder?: readonly string[];
  chapterScenes?: string;
  chapterExtraInstructions?: string;
  chapterSummary?: string;
  chapterProse?: string;
  previousChapterProseTail?: string;
  previousChapterSummaries?: string;
  crossChapterSummaries?: readonly CrossChapterSummaryItem[];
  writtenChapters?: readonly WrittenChapterContextItem[];
  selectedText?: string;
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
  expandMode?: NovelcrafterExpandMode;
  describeSenses?: NovelcrafterDescribeSense[];
  brainstormCategory?: NovelcrafterBrainstormCategory;
  customInstruction?: string;
  promptDirectiveOverride?: string;
  contextNodes?: NovelcrafterContextNode[];
  aiOutputLanguage?: NovelcrafterAiOutputLanguage;
}

export const NovelcrafterStreamRequestSchema = z
  .object({
    conversationId: z.string().regex(UUID_REGEX, "Invalid conversationId"),
    model: z.string().min(1).max(100),
    feature: z.enum(NOVELCRAFTER_FEATURE_SLOTS),
    routing: NovelcrafterRoutingConfigSchema,
    storyBible: StoryBibleSchema,
    chapterTitle: z.string().max(200).optional().default(""),
    activeChapterId: z.string().max(100).optional(),
    chapterIdsOrder: z.array(z.string().max(100)).max(MAX_CHAPTERS).optional(),
    chapterScenes: z.string().max(30_000).optional().default(""),
    chapterExtraInstructions: z.string().max(4_000).optional().default(""),
    chapterSummary: z.string().max(MAX_CHAPTER_SUMMARY_CHARS).optional(),
    chapterProse: z.string().max(MAX_CHAPTER_PROSE_CHARS).optional().default(""),
    previousChapterProseTail: z.string().max(30_000).optional().default(""),
    previousChapterSummaries: z.string().max(36_000).optional(),
    crossChapterSummaries: z
      .array(CrossChapterSummaryItemSchema)
      .max(MAX_CROSS_CHAPTER_SUMMARIES)
      .optional(),
    writtenChapters: z
      .array(WrittenChapterContextItemSchema)
      .max(MAX_WRITTEN_CHAPTER_CONTEXT_ITEMS)
      .optional(),
    selectedText: z.string().max(MAX_CHAPTER_PROSE_CHARS).optional().default(""),
    bibleTarget: z.enum(NOVELCRAFTER_BIBLE_TARGETS).optional(),
    wizardTask: z.enum(NOVELCRAFTER_WIZARD_TASKS).optional(),
    actionMode: z.enum(NOVELCRAFTER_ACTION_MODES).optional().default("generate"),
    writeMode: z.enum(NOVELCRAFTER_WRITE_MODES).optional().default("auto"),
    toneShift: z.enum(NOVELCRAFTER_TONE_SHIFTS).optional(),
    writeLengthWords: z
      .number()
      .int()
      .min(MIN_WRITE_LENGTH_WORDS)
      .max(MAX_WRITE_LENGTH_WORDS)
      .optional(),
    keyDetails: z.string().max(4_000).optional().default(""),
    rewriteMode: z.enum(NOVELCRAFTER_REWRITE_MODES).optional().default("rephrase"),
    feedbackMode: z.enum(NOVELCRAFTER_FEEDBACK_MODES).optional().default("developmental"),
    feedbackCriteria: z.array(z.enum(NOVELCRAFTER_DEVELOPMENTAL_CRITERIA)).max(5).optional(),
    expandMode: z.enum(NOVELCRAFTER_EXPAND_MODES).optional().default("expand"),
    describeSenses: z.array(z.enum(NOVELCRAFTER_DESCRIBE_SENSES)).max(6).optional(),
    brainstormCategory: z
      .enum(NOVELCRAFTER_BRAINSTORM_CATEGORIES)
      .optional()
      .default("plot_twists"),
    customInstruction: z.string().max(MAX_CUSTOM_INSTRUCTION_CHARS).optional().default(""),
    promptDirectiveOverride: z.string().max(MAX_PROMPT_DIRECTIVE_OVERRIDE_CHARS).optional(),
    contextNodes: z
      .array(z.enum(NOVELCRAFTER_CONTEXT_NODES))
      .max(NOVELCRAFTER_CONTEXT_NODES.length)
      .optional(),
    aiOutputLanguage: z.enum(NOVELCRAFTER_AI_OUTPUT_LANGUAGES).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.feature === "bible" && !val.bibleTarget && !val.wizardTask) {
      ctx.addIssue({
        code: "custom",
        path: ["bibleTarget"],
        message: "bibleTarget or wizardTask is required when feature is 'bible'",
      });
    }
    if (val.wizardTask === "style_dna") {
      const sampleLen = val.storyBible.styleSample?.trim().length ?? 0;
      const customLen = val.customInstruction.trim().length;
      if (sampleLen < 50 && customLen < 50) {
        ctx.addIssue({
          code: "custom",
          path: ["storyBible", "styleSample"],
          message: "styleSample (at least 50 characters) is required for wizardTask 'style_dna'",
        });
      }
    }
    if (val.wizardTask === "interview" || val.wizardTask === "blueprint") {
      if (!val.storyBible.braindump.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["storyBible", "braindump"],
          message: "A story idea is required for the Guided Story Wizard",
        });
      }
    }
    if (val.wizardTask === "next_choices") {
      if (
        !val.chapterProse.trim() &&
        !val.chapterScenes.trim() &&
        !val.storyBible.synopsis.trim()
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["chapterProse"],
          message:
            "chapterProse, chapterScenes, or synopsis is required for wizardTask 'next_choices'",
        });
      }
    }
    if (val.wizardTask === "polish" && !val.chapterProse.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["chapterProse"],
        message: "chapterProse is required for wizardTask 'polish'",
      });
    }
    if ((val.feature === "rewrite" || val.feature === "expand") && !val.selectedText.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["selectedText"],
        message: "selectedText is required when feature is 'rewrite' or 'expand'",
      });
    }
    if (val.feature === "feedback") {
      if (val.feedbackMode === "cross_chapter") {
        const summaries = val.crossChapterSummaries ?? [];
        if (summaries.length < MIN_CROSS_CHAPTER_SUMMARIES) {
          ctx.addIssue({
            code: "custom",
            path: ["crossChapterSummaries"],
            message: `At least ${MIN_CROSS_CHAPTER_SUMMARIES} summarized chapters are required when feedbackMode is 'cross_chapter'`,
          });
        } else if (new Set(summaries.map((s) => s.chapterId)).size !== summaries.length) {
          ctx.addIssue({
            code: "custom",
            path: ["crossChapterSummaries"],
            message: "crossChapterSummaries must have unique chapterId entries",
          });
        }
      } else if (!val.chapterProse.trim() && !val.selectedText.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["chapterProse"],
          message: "chapterProse or selectedText is required when feature is 'feedback'",
        });
      }
    }
    if (val.contextNodes && new Set(val.contextNodes).size !== val.contextNodes.length) {
      ctx.addIssue({
        code: "custom",
        path: ["contextNodes"],
        message: "contextNodes must be unique",
      });
    }
    if (
      val.writtenChapters &&
      new Set(val.writtenChapters.map((c) => c.chapterId)).size !== val.writtenChapters.length
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["writtenChapters"],
        message: "writtenChapters must have unique chapterId entries",
      });
    }
  });
export type NovelcrafterStreamRequest = z.infer<typeof NovelcrafterStreamRequestSchema>;
