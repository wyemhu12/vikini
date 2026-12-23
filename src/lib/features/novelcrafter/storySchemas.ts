// /lib/features/novelcrafter/storySchemas.ts
// Core domain Zod v4 schemas and state defaults for Novelcrafter Studio.

import { z } from "zod";
import { DEFAULT_MODEL } from "@/lib/core/modelRegistry";
import {
  CodexEntrySchema,
  MAX_CODEX_ENTRIES,
  MAX_WORKSHOP_MESSAGES,
  PlotMatrixDataSchema,
  WorkshopChatMessageSchema,
} from "./codexSchemas";
import {
  MAX_CHAPTERS,
  MAX_CHAPTER_ACT_CHARS,
  MAX_CHAPTER_PROSE_CHARS,
  MAX_CHAPTER_SNAPSHOTS,
  MAX_CHAPTER_SUMMARY_CHARS,
  MAX_CHARACTER_CARDS,
  MAX_CODEX_ALIASES,
  MAX_CODEX_ALIAS_CHARS,
  MAX_FEEDBACK_ITEMS_PER_CHAPTER,
  MAX_HISTORY_CARDS,
  MAX_OUTLINE_ITEMS,
  MAX_SNAPSHOT_LABEL_CHARS,
  MAX_STYLE_DNA_CHARS,
  MAX_STYLE_SAMPLE_CHARS,
  MAX_TARGET_CHAPTER_WORDS,
  MAX_WORLD_ELEMENTS,
  MIN_TARGET_CHAPTER_WORDS,
  NOVELCRAFTER_BIBLE_TARGETS,
  NOVELCRAFTER_FEATURE_SLOTS,
  NOVELCRAFTER_FINISH_REASONS,
  NOVELCRAFTER_HISTORY_CARD_FEATURE_SLOTS,
  NOVELCRAFTER_POV_OPTIONS,
  NOVELCRAFTER_STORY_FORMATS,
  NOVELCRAFTER_STYLE_MODES,
  NOVELCRAFTER_TENSE_OPTIONS,
  type NovelcrafterStoryFormat,
} from "./storyConstants";

export const StoryBibleCharacterCardSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(150),
  role: z.string().max(150).default(""),
  traits: z.string().max(4_000).default(""),
  traitsVisibleToAI: z.boolean().optional(),
  appearance: z.string().max(2_000).optional(),
  appearanceVisibleToAI: z.boolean().optional(),
  relationships: z.string().max(2_000).optional(),
  relationshipsVisibleToAI: z.boolean().optional(),
  secret: z.string().max(2_000).optional(),
  secretVisibleToAI: z.boolean().optional(),
  visibleToAI: z.boolean().default(true),
  aliases: z.array(z.string().min(1).max(MAX_CODEX_ALIAS_CHARS)).max(MAX_CODEX_ALIASES).optional(),
  alwaysInclude: z.boolean().optional(),
});
export type StoryBibleCharacterCard = z.infer<typeof StoryBibleCharacterCardSchema>;

export const StoryBibleWorldElementSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(150),
  category: z.string().max(100).default(""),
  description: z.string().max(4_000).default(""),
  visibleToAI: z.boolean().default(true),
  aliases: z.array(z.string().min(1).max(MAX_CODEX_ALIAS_CHARS)).max(MAX_CODEX_ALIASES).optional(),
  alwaysInclude: z.boolean().optional(),
});
export type StoryBibleWorldElement = z.infer<typeof StoryBibleWorldElementSchema>;

export const StoryBibleOutlineItemSchema = z.object({
  id: z.string().min(1).max(100),
  type: z.enum(["act", "chapter"]).default("chapter"),
  title: z.string().min(1).max(200),
  summary: z.string().max(4_000).default(""),
  linkedChapterId: z.string().max(100).optional(),
});
export type StoryBibleOutlineItem = z.infer<typeof StoryBibleOutlineItemSchema>;

export const StoryBibleSchema = z.object({
  braindump: z.string().max(50_000).default(""),
  braindumpVisibleToAI: z.boolean().optional(),
  genre: z.string().max(2_000).default(""),
  genreVisibleToAI: z.boolean().optional(),
  style: z.string().max(10_000).default(""),
  styleVisibleToAI: z.boolean().optional(),
  styleMode: z.enum(NOVELCRAFTER_STYLE_MODES).default("custom"),
  stylePresetId: z.string().max(80).optional(),
  styleSample: z.string().max(MAX_STYLE_SAMPLE_CHARS).optional(),
  styleDna: z.string().max(MAX_STYLE_DNA_CHARS).optional(),
  antiAiSlop: z.boolean().optional(),
  storyFormat: z.enum(NOVELCRAFTER_STORY_FORMATS).optional(),
  targetChapterWords: z
    .number()
    .int()
    .min(MIN_TARGET_CHAPTER_WORDS)
    .max(MAX_TARGET_CHAPTER_WORDS)
    .optional(),
  pov: z.enum(NOVELCRAFTER_POV_OPTIONS).default("third_person_limited"),
  tense: z.enum(NOVELCRAFTER_TENSE_OPTIONS).default("past"),
  synopsis: z.string().max(30_000).default(""),
  synopsisVisibleToAI: z.boolean().optional(),
  characters: z.string().max(50_000).default(""),
  charactersVisibleToAI: z.boolean().default(true),
  characterCards: z.array(StoryBibleCharacterCardSchema).max(MAX_CHARACTER_CARDS).default([]),
  worldbuilding: z.string().max(50_000).default(""),
  worldbuildingVisibleToAI: z.boolean().default(true),
  worldElements: z.array(StoryBibleWorldElementSchema).max(MAX_WORLD_ELEMENTS).default([]),
  outline: z.string().max(50_000).default(""),
  outlineVisibleToAI: z.boolean().optional(),
  outlineItems: z.array(StoryBibleOutlineItemSchema).max(MAX_OUTLINE_ITEMS).default([]),
  codexEntries: z.array(CodexEntrySchema).max(MAX_CODEX_ENTRIES).optional(),
  codexMigrated: z.boolean().optional(),
});
export type StoryBible = z.infer<typeof StoryBibleSchema>;

export function resolveEffectiveStoryFormat(
  storyBible: Pick<StoryBible, "storyFormat">,
  chapterCount: number
): NovelcrafterStoryFormat {
  if (storyBible.storyFormat) {
    return storyBible.storyFormat;
  }
  return chapterCount > 10 ? "novel" : "short_series";
}

export const NovelcrafterFeedbackItemSchema = z.object({
  id: z.string().min(1).max(100),
  category: z.string().min(1).max(80),
  quote: z.string().max(10_000).default(""),
  comment: z.string().min(1).max(10_000),
  suggestion: z.string().max(15_000).default(""),
  status: z.enum(["open", "resolved"]).default("open"),
  rating: z.enum(["up", "down"]).optional(),
  userReply: z.string().max(2_000).optional(),
  createdAt: z.number().int().nonnegative().default(0),
});
export type NovelcrafterFeedbackItem = z.infer<typeof NovelcrafterFeedbackItemSchema>;

export const NovelcrafterChapterSnapshotSchema = z.object({
  id: z.string().min(1).max(100),
  label: z.string().max(MAX_SNAPSHOT_LABEL_CHARS).optional(),
  content: z.string().max(MAX_CHAPTER_PROSE_CHARS),
  wordCount: z.number().int().nonnegative(),
  createdAt: z.number().int().nonnegative(),
});
export type NovelcrafterChapterSnapshot = z.infer<typeof NovelcrafterChapterSnapshotSchema>;

export const NovelcrafterChapterSchema = z.object({
  id: z.string().min(1).max(100),
  version: z.number().int().positive().optional(),
  title: z.string().min(1).max(200),
  actTitle: z.string().max(MAX_CHAPTER_ACT_CHARS).optional(),
  scenes: z.string().max(30_000).default(""),
  extraInstructions: z.string().max(4_000).default(""),
  summary: z.string().max(MAX_CHAPTER_SUMMARY_CHARS).optional(),
  content: z.string().max(MAX_CHAPTER_PROSE_CHARS).default(""),
  feedbackItems: z
    .array(NovelcrafterFeedbackItemSchema)
    .max(MAX_FEEDBACK_ITEMS_PER_CHAPTER)
    .default([]),
  snapshots: z.array(NovelcrafterChapterSnapshotSchema).max(MAX_CHAPTER_SNAPSHOTS).optional(),
  updatedAt: z.number().int().nonnegative(),
});
export type NovelcrafterChapter = z.infer<typeof NovelcrafterChapterSchema>;

export const NovelcrafterFeaturePersonasSchema = z.object({
  bible: z.string().min(1).max(100).default("inherit"),
  write: z.string().min(1).max(100).default("inherit"),
  rewrite: z.string().min(1).max(100).default("inherit"),
  feedback: z.string().min(1).max(100).default("inherit"),
  expand: z.string().min(1).max(100).default("inherit"),
  brainstorm: z.string().min(1).max(100).default("inherit"),
});
export type NovelcrafterFeaturePersonas = z.infer<typeof NovelcrafterFeaturePersonasSchema>;

export const NovelcrafterFeatureModelsSchema = z.object({
  bible: z.string().min(1).max(100).default("inherit"),
  write: z.string().min(1).max(100).default("inherit"),
  rewrite: z.string().min(1).max(100).default("inherit"),
  feedback: z.string().min(1).max(100).default("inherit"),
  expand: z.string().min(1).max(100).default("inherit"),
  brainstorm: z.string().min(1).max(100).default("inherit"),
});
export type NovelcrafterFeatureModels = z.infer<typeof NovelcrafterFeatureModelsSchema>;

export const NovelcrafterRoutingConfigSchema = z.object({
  masterGemId: z.string().max(100).nullable().default(null),
  masterPersonaId: z.string().max(100).nullable().default(null),
  featureModels: NovelcrafterFeatureModelsSchema.optional(),
  featurePersonas: NovelcrafterFeaturePersonasSchema.default({
    bible: "inherit",
    write: "inherit",
    rewrite: "inherit",
    feedback: "inherit",
    expand: "inherit",
    brainstorm: "inherit",
  }),
});
export type NovelcrafterRoutingConfig = z.infer<typeof NovelcrafterRoutingConfigSchema>;

export const NovelcrafterHistoryCardSchema = z.object({
  id: z.string().min(1).max(100),
  feature: z.enum(NOVELCRAFTER_HISTORY_CARD_FEATURE_SLOTS),
  subSlot: z.enum(NOVELCRAFTER_FEATURE_SLOTS).optional(),
  subLabel: z.string().max(200).optional(),
  actionLabel: z.string().max(200).optional(),
  bibleTarget: z.enum(NOVELCRAFTER_BIBLE_TARGETS).optional(),
  chapterId: z.string().max(100).optional(),
  content: z.string().max(150_000),
  thinking: z.string().max(100_000).optional(),
  model: z.string().max(100),
  routedModel: z.string().max(150).optional(),
  finishReason: z.enum(NOVELCRAFTER_FINISH_REASONS).optional(),
  gemName: z.string().max(200).nullable().optional(),
  personaName: z.string().max(200).nullable().optional(),
  createdAt: z.number().int().nonnegative(),
});
export type NovelcrafterHistoryCard = z.infer<typeof NovelcrafterHistoryCardSchema>;

export const NovelcrafterStoryStateSchema = z.object({
  version: z.number().int().nonnegative(),
  selectedModel: z.string().min(1).max(100),
  isStoryBibleOpen: z.boolean().default(true),
  activeChapterId: z.string().min(1).max(100),
  storyBible: StoryBibleSchema,
  chapters: z.array(NovelcrafterChapterSchema).min(1).max(MAX_CHAPTERS),
  routing: NovelcrafterRoutingConfigSchema,
  historyCards: z.array(NovelcrafterHistoryCardSchema).max(MAX_HISTORY_CARDS),
  workshopMessages: z.array(WorkshopChatMessageSchema).max(MAX_WORKSHOP_MESSAGES).optional(),
  plotMatrix: PlotMatrixDataSchema.optional(),
  updatedAt: z.number().int().nonnegative(),
});
export type NovelcrafterStoryState = z.infer<typeof NovelcrafterStoryStateSchema>;

export function createDefaultStoryState(defaultChapterTitle = "Chapter 1"): NovelcrafterStoryState {
  const now = Date.now();
  const chapterId = "ch-1";
  return {
    version: 1,
    selectedModel: DEFAULT_MODEL,
    isStoryBibleOpen: true,
    activeChapterId: chapterId,
    storyBible: {
      braindump: "",
      genre: "",
      style: "",
      styleMode: "custom",
      pov: "third_person_limited",
      tense: "past",
      synopsis: "",
      characters: "",
      charactersVisibleToAI: true,
      characterCards: [],
      worldbuilding: "",
      worldbuildingVisibleToAI: true,
      worldElements: [],
      outline: "",
      outlineItems: [],
      codexEntries: [],
      codexMigrated: true,
    },
    chapters: [
      {
        id: chapterId,
        version: 1,
        title: defaultChapterTitle,
        scenes: "",
        extraInstructions: "",
        content: "",
        feedbackItems: [],
        updatedAt: now,
      },
    ],
    routing: {
      masterGemId: null,
      masterPersonaId: null,
      featurePersonas: {
        bible: "inherit",
        write: "inherit",
        rewrite: "inherit",
        feedback: "inherit",
        expand: "inherit",
        brainstorm: "inherit",
      },
    },
    historyCards: [],
    updatedAt: now,
  };
}
