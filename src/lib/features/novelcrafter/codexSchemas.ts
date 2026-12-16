// /lib/features/novelcrafter/codexSchemas.ts
// Unified Codex, Codex Progressions, Workshop Chat, and Plot Matrix Zod v4 schemas & constants (Phase 4).

import { z } from "zod";
import { MAX_CODEX_ALIASES, MAX_CODEX_ALIAS_CHARS } from "./storyConstants";

export const CODEX_CATEGORIES = [
  "character",
  "location",
  "faction",
  "item",
  "lore",
  "subplot",
] as const;
export type CodexCategory = (typeof CODEX_CATEGORIES)[number];

export const MAX_CODEX_ENTRIES = 120 as const;
export const MAX_CODEX_RELATIONS = 20 as const;
export const MAX_CODEX_PROGRESSIONS = 30 as const;
export const MAX_CODEX_TAGS = 12 as const;
export const MAX_CODEX_TAG_CHARS = 40 as const;
export const MAX_CODEX_SUMMARY_CHARS = 600 as const;
export const MAX_CODEX_DESCRIPTION_CHARS = 6_000 as const;
export const MAX_CODEX_APPEARANCE_CHARS = 2_000 as const;
export const MAX_CODEX_PRIVATE_NOTES_CHARS = 3_000 as const;
export const MAX_CODEX_PROGRESSION_NOTE_CHARS = 1_000 as const;

export const MAX_WORKSHOP_MESSAGES = 60 as const;
export const MAX_WORKSHOP_MESSAGE_CHARS = 20_000 as const;
export const MAX_WORKSHOP_THINKING_CHARS = 20_000 as const;
export const MAX_WORKSHOP_SELECTED_CODEX = 5 as const;

export const MAX_PLOT_MATRIX_CELLS = 500 as const;
export const MAX_PLOT_MATRIX_NOTE_CHARS = 400 as const;

export const CodexRelationSchema = z.object({
  id: z.string().min(1).max(100),
  targetId: z.string().min(1).max(100),
  label: z.string().max(120).default(""),
});
export type CodexRelation = z.infer<typeof CodexRelationSchema>;

export const CodexProgressionSchema = z.object({
  id: z.string().min(1).max(100),
  chapterId: z.string().min(1).max(100),
  note: z.string().min(1).max(MAX_CODEX_PROGRESSION_NOTE_CHARS),
  createdAt: z.number().int().nonnegative().default(0),
});
export type CodexProgression = z.infer<typeof CodexProgressionSchema>;

export const CODEX_MIGRATED_SOURCES = [
  "legacy_characters",
  "legacy_worldbuilding",
  "legacy_character_card",
  "legacy_world_element",
] as const;
export type CodexMigratedSource = (typeof CODEX_MIGRATED_SOURCES)[number];

export const CodexEntrySchema = z.object({
  id: z.string().min(1).max(100),
  category: z.enum(CODEX_CATEGORIES),
  name: z.string().min(1).max(150),
  role: z.string().max(150).default(""),
  summary: z.string().max(MAX_CODEX_SUMMARY_CHARS).default(""),
  description: z.string().max(MAX_CODEX_DESCRIPTION_CHARS).default(""),
  appearance: z.string().max(MAX_CODEX_APPEARANCE_CHARS).optional(),
  aliases: z.array(z.string().min(1).max(MAX_CODEX_ALIAS_CHARS)).max(MAX_CODEX_ALIASES).optional(),
  tags: z.array(z.string().min(1).max(MAX_CODEX_TAG_CHARS)).max(MAX_CODEX_TAGS).optional(),
  relations: z.array(CodexRelationSchema).max(MAX_CODEX_RELATIONS).optional(),
  relationsText: z.string().max(2_000).optional(),
  privateNotes: z.string().max(MAX_CODEX_PRIVATE_NOTES_CHARS).optional(),
  visibleToAI: z.boolean().default(true),
  alwaysInclude: z.boolean().optional(),
  descriptionVisibleToAI: z.boolean().optional(),
  appearanceVisibleToAI: z.boolean().optional(),
  relationsVisibleToAI: z.boolean().optional(),
  privateNotesVisibleToAI: z.boolean().optional(),
  progressions: z.array(CodexProgressionSchema).max(MAX_CODEX_PROGRESSIONS).optional(),
  isPovCharacter: z.boolean().optional(),
  migratedFrom: z.enum(CODEX_MIGRATED_SOURCES).optional(),
});
export type CodexEntry = z.infer<typeof CodexEntrySchema>;

export const WorkshopChatMessageSchema = z.object({
  id: z.string().min(1).max(100),
  role: z.enum(["user", "assistant"]),
  content: z.string().max(MAX_WORKSHOP_MESSAGE_CHARS),
  thinking: z.string().max(MAX_WORKSHOP_THINKING_CHARS).optional(),
  model: z.string().max(100).optional(),
  routedModel: z.string().max(150).optional(),
  contextSummary: z.array(z.string().max(160)).max(10).optional(),
  createdAt: z.number().int().nonnegative(),
});
export type WorkshopChatMessage = z.infer<typeof WorkshopChatMessageSchema>;

export const PlotMatrixCellSchema = z.object({
  tagged: z.boolean().optional(),
  isPov: z.boolean().optional(),
  note: z.string().max(MAX_PLOT_MATRIX_NOTE_CHARS).optional(),
});
export type PlotMatrixCell = z.infer<typeof PlotMatrixCellSchema>;

export const PlotMatrixDataSchema = z.object({
  cells: z
    .record(z.string().min(1).max(220), PlotMatrixCellSchema)
    .refine((cells) => Object.keys(cells).length <= MAX_PLOT_MATRIX_CELLS, {
      message: `Plot matrix cells exceed limit of ${MAX_PLOT_MATRIX_CELLS}`,
    })
    .default({}),
});
export type PlotMatrixData = z.infer<typeof PlotMatrixDataSchema>;

export function createEmptyPlotMatrixData(): PlotMatrixData {
  return { cells: {} };
}
