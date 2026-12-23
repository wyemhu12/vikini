// /lib/features/novelcrafter/trashSchemas.ts
// Shared Zod v4 schemas and DTOs for the 30-day encrypted Novelcrafter Trash Bin.

import { z } from "zod";
import { UUID_REGEX } from "@/lib/utils/constants";
import { CodexEntrySchema } from "./codexSchemas";
import { NOVELCRAFTER_TRASH_RETENTION_DAYS } from "./storyConstants";
import { NovelcrafterChapterSchema } from "./storySchemas";

export const TrashItemTypeSchema = z.enum(["chapter", "codex"]);
export type TrashItemType = z.infer<typeof TrashItemTypeSchema>;

export interface TrashItemSummary {
  id: string;
  itemType: TrashItemType;
  originalItemId: string;
  itemSubtype: string | null;
  title: string;
  preview: string;
  wordCount: number;
  deletedAt: string;
  expiresAt: string;
  remainingDays: number;
}

const ConversationIdSchema = z.string().regex(UUID_REGEX, "Invalid conversationId");
const TrashItemIdSchema = z.string().regex(UUID_REGEX, "Invalid trashItemId");

export const TrashActionRequestSchema = z.union([
  z.object({
    action: z.literal("trash"),
    conversationId: ConversationIdSchema,
    itemType: z.literal("chapter"),
    item: NovelcrafterChapterSchema,
  }),
  z.object({
    action: z.literal("trash"),
    conversationId: ConversationIdSchema,
    itemType: z.literal("codex"),
    item: CodexEntrySchema,
  }),
  z.object({
    action: z.literal("restore"),
    conversationId: ConversationIdSchema,
    trashItemId: TrashItemIdSchema,
  }),
]);

export type TrashActionRequest = z.infer<typeof TrashActionRequestSchema>;

const MS_PER_DAY = 86_400_000;

export function computeTrashRemainingDays(expiresAtIso: string, nowMs = Date.now()): number {
  const expiresMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiresMs)) return 0;
  const diff = expiresMs - nowMs;
  if (diff <= 0) return 0;
  return Math.min(NOVELCRAFTER_TRASH_RETENTION_DAYS, Math.ceil(diff / MS_PER_DAY));
}
