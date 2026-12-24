// /lib/features/novelcrafter/storyConstants.ts
// Leaf domain constants, literal enums, union types, and field limits for Novelcrafter Studio.

export const STALE_STORY_STATE_MESSAGE = "Stale story state rejected" as const;
export const STALE_CHAPTER_STATE_MESSAGE = "Stale chapter state rejected" as const;

export const NOVELCRAFTER_HISTORY_CARD_FEATURE_SLOTS = [
  "bible",
  "write",
  "rewrite",
  "expand",
  "brainstorm",
] as const;
export type NovelcrafterHistoryCardFeatureSlot =
  (typeof NOVELCRAFTER_HISTORY_CARD_FEATURE_SLOTS)[number];

export const NOVELCRAFTER_FEATURE_SLOTS = [
  "bible",
  "write",
  "rewrite",
  "feedback",
  "expand",
  "brainstorm",
] as const;
export type NovelcrafterFeatureSlot = (typeof NOVELCRAFTER_FEATURE_SLOTS)[number];

export const NOVELCRAFTER_BIBLE_TARGETS = [
  "synopsis",
  "characters",
  "worldbuilding",
  "outline",
  "scenes",
  "draft",
  "chapter_summary",
] as const;
export type NovelcrafterBibleTarget = (typeof NOVELCRAFTER_BIBLE_TARGETS)[number];

export const NOVELCRAFTER_ACTION_MODES = ["generate", "rewrite"] as const;
export type NovelcrafterActionMode = (typeof NOVELCRAFTER_ACTION_MODES)[number];

export const NOVELCRAFTER_WRITE_MODES = [
  "auto",
  "guided",
  "tone_shift",
  "first_draft_rough",
  "openings_3",
] as const;
export type NovelcrafterWriteMode = (typeof NOVELCRAFTER_WRITE_MODES)[number];

export const NOVELCRAFTER_TONE_SHIFTS = [
  "ominous",
  "whimsical",
  "fast_paced",
  "intimate",
  "melancholic",
  "suspenseful",
  "humorous",
  "epic",
] as const;
export type NovelcrafterToneShift = (typeof NOVELCRAFTER_TONE_SHIFTS)[number];

export const NOVELCRAFTER_WRITE_LENGTH_OPTIONS = [300, 600, 1000, 2000] as const;
export type NovelcrafterWriteLengthOption = (typeof NOVELCRAFTER_WRITE_LENGTH_OPTIONS)[number];
export const MIN_WRITE_LENGTH_WORDS = 50 as const;
export const MAX_WRITE_LENGTH_WORDS = 4000 as const;

export const NOVELCRAFTER_REWRITE_MODES = [
  "rephrase",
  "shorter",
  "more_descriptive",
  "show_dont_tell",
  "more_inner_conflict",
  "more_intense",
  "custom",
] as const;
export type NovelcrafterRewriteMode = (typeof NOVELCRAFTER_REWRITE_MODES)[number];

export const NOVELCRAFTER_FEEDBACK_MODES = [
  "developmental",
  "line_editing",
  "dialogue",
  "copy_editing",
  "beta_read",
  "cross_chapter",
  "custom",
] as const;
export type NovelcrafterFeedbackMode = (typeof NOVELCRAFTER_FEEDBACK_MODES)[number];

export const MIN_CROSS_CHAPTER_SUMMARIES = 2 as const;
export const MAX_CROSS_CHAPTER_SUMMARIES = 50 as const;

export const NOVELCRAFTER_DEVELOPMENTAL_CRITERIA = [
  "consistency",
  "believability",
  "pacing",
  "clarity",
  "originality",
] as const;
export type NovelcrafterDevelopmentalCriterion =
  (typeof NOVELCRAFTER_DEVELOPMENTAL_CRITERIA)[number];

export const NOVELCRAFTER_EXPAND_MODES = ["expand", "describe"] as const;
export type NovelcrafterExpandMode = (typeof NOVELCRAFTER_EXPAND_MODES)[number];

export const NOVELCRAFTER_DESCRIBE_SENSES = [
  "sight",
  "sound",
  "smell",
  "taste",
  "touch",
  "metaphor",
] as const;
export type NovelcrafterDescribeSense = (typeof NOVELCRAFTER_DESCRIBE_SENSES)[number];

export const NOVELCRAFTER_BRAINSTORM_CATEGORIES = [
  "plot_twists",
  "character_names",
  "world_objects",
  "dialogue",
  "scene_ideas",
  "characters",
  "settings",
  "magic_systems",
  "conflicts",
  "titles",
] as const;
export type NovelcrafterBrainstormCategory = (typeof NOVELCRAFTER_BRAINSTORM_CATEGORIES)[number];

export const NOVELCRAFTER_STYLE_MODES = ["featured", "match", "custom"] as const;
export type NovelcrafterStyleMode = (typeof NOVELCRAFTER_STYLE_MODES)[number];

export const NOVELCRAFTER_POV_OPTIONS = [
  "first_person",
  "second_person",
  "third_person_limited",
  "third_person_omniscient",
  "third_person_objective",
] as const;
export type NovelcrafterPovOption = (typeof NOVELCRAFTER_POV_OPTIONS)[number];

export const NOVELCRAFTER_TENSE_OPTIONS = ["past", "present", "future"] as const;
export type NovelcrafterTenseOption = (typeof NOVELCRAFTER_TENSE_OPTIONS)[number];

export const NOVELCRAFTER_FINISH_REASONS = [
  "stop",
  "length",
  "safety",
  "error",
  "aborted",
] as const;
export type NovelcrafterFinishReason = (typeof NOVELCRAFTER_FINISH_REASONS)[number];

export const MAX_CHAPTER_CONTEXT_CHARS = 8_000 as const;
export const MAX_PREVIOUS_CHAPTER_TAIL_CHARS = 2_000 as const;
export const MAX_HISTORY_CARDS = 50 as const;
export const MAX_CHAPTERS = 100 as const;
export const MAX_FEEDBACK_ITEMS_PER_CHAPTER = 50 as const;
export const MAX_CHARACTER_CARDS = 15 as const;
export const MAX_WORLD_ELEMENTS = 15 as const;
export const MAX_OUTLINE_ITEMS = 40 as const;
export const MAX_CHAPTER_PROSE_CHARS = 150_000 as const;
export const MAX_CODEX_ALIASES = 10 as const;
export const MAX_CODEX_ALIAS_CHARS = 80 as const;
export const MAX_CHAPTER_SUMMARY_CHARS = 4_000 as const;
export const MAX_CHAPTER_ACT_CHARS = 120 as const;
export const MAX_STORY_SO_FAR_CHARS = 6_000 as const;
export const MAX_CHAPTER_SNAPSHOTS = 15 as const;
export const NOVELCRAFTER_TRASH_RETENTION_DAYS = 30 as const;
export const MAX_TRASH_ITEMS_PER_STORY = 100 as const;
export const MAX_SNAPSHOT_LABEL_CHARS = 120 as const;
export const MAX_CUSTOM_INSTRUCTION_CHARS = 15_000 as const;

export const NOVELCRAFTER_STORY_FORMATS = ["one_shot", "short_series", "novella", "novel"] as const;
export type NovelcrafterStoryFormat = (typeof NOVELCRAFTER_STORY_FORMATS)[number];

export const NOVELCRAFTER_TARGET_CHAPTER_WORDS_OPTIONS = [1000, 2500, 3500, 5000] as const;
export type NovelcrafterTargetChapterWordsOption =
  (typeof NOVELCRAFTER_TARGET_CHAPTER_WORDS_OPTIONS)[number];
export const MIN_TARGET_CHAPTER_WORDS = 500 as const;
export const MAX_TARGET_CHAPTER_WORDS = 6_000 as const;

export const NOVELCRAFTER_WIZARD_TASKS = [
  "style_dna",
  "interview",
  "blueprint",
  "next_choices",
  "polish",
] as const;
export type NovelcrafterWizardTask = (typeof NOVELCRAFTER_WIZARD_TASKS)[number];

export const NOVELCRAFTER_AI_OUTPUT_LANGUAGES = ["off", "vi", "en"] as const;
export type NovelcrafterAiOutputLanguage = (typeof NOVELCRAFTER_AI_OUTPUT_LANGUAGES)[number];

export const MAX_STYLE_SAMPLE_CHARS = 8_000 as const;
export const MAX_STYLE_DNA_CHARS = 3_000 as const;
export const MAX_WRITTEN_CHAPTER_CONTEXT_ITEMS = 50 as const;
export const MAX_WRITTEN_CHAPTER_EXCERPT_CHARS = 12_000 as const;

/** Single source of truth for normalized multi-turn chat messages across server providers and client-reachable builders (AF-02). */
export interface ProviderChatMessage {
  role: "user" | "assistant";
  content: string;
}

export const POV_LABELS: Record<NovelcrafterPovOption, string> = {
  first_person: "1st Person (I/We)",
  second_person: "2nd Person (You)",
  third_person_limited: "3rd Person Limited",
  third_person_omniscient: "3rd Person Omniscient",
  third_person_objective: "3rd Person Objective",
};

export const TENSE_LABELS: Record<NovelcrafterTenseOption, string> = {
  past: "Past Tense",
  present: "Present Tense",
  future: "Future Tense",
};
