// /lib/features/novelcrafter/workshopChatPrompt.ts
// Workshop Chat Zod schema, XML context assembly (Context Chips + 20-turn window), and token estimator (Phase 4).

import { z } from "zod";
import { UUID_REGEX } from "@/lib/utils/constants";
import { serializeUnifiedCodexEntries } from "./codexContextEngine";
import { getEffectiveCodexEntries } from "./codexMigration";
import {
  MAX_WORKSHOP_MESSAGE_CHARS,
  MAX_WORKSHOP_SELECTED_CODEX,
  type CodexCategory,
} from "./codexSchemas";
import { MAX_CHAPTERS, MAX_CHAPTER_PROSE_CHARS } from "./storyConstants";
import { escapeXmlPromptText } from "./storyBibleSerializer";
import { NovelcrafterRoutingConfigSchema, StoryBibleSchema } from "./storySchemas";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";

export const MAX_WORKSHOP_HISTORY_TURNS = 20 as const;

export const WorkshopContextSelectionSchema = z.object({
  includeCurrentChapter: z.boolean().default(true),
  includePreviousSummaries: z.boolean().default(false),
  includeFullOutline: z.boolean().default(false),
  selectedCodexIds: z
    .array(z.string().min(1).max(100))
    .max(MAX_WORKSHOP_SELECTED_CODEX)
    .default([]),
});
export type WorkshopContextSelection = z.infer<typeof WorkshopContextSelectionSchema>;

export const WorkshopChatRequestSchema = z.object({
  conversationId: z.string().regex(UUID_REGEX, "Invalid conversationId"),
  model: z.string().min(1).max(100),
  routing: NovelcrafterRoutingConfigSchema,
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(MAX_WORKSHOP_MESSAGE_CHARS),
      })
    )
    .min(1)
    .max(100),
  storyBible: StoryBibleSchema,
  activeChapterId: z.string().min(1).max(100),
  chapterIdsOrder: z.array(z.string().min(1).max(100)).max(MAX_CHAPTERS).default([]),
  chapterTitle: z.string().max(200).default(""),
  chapterProse: z.string().max(MAX_CHAPTER_PROSE_CHARS).default(""),
  chapterScenes: z.string().max(30_000).default(""),
  previousChapterSummaries: z.string().max(36_000).default(""),
  fullOutlineText: z.string().max(50_000).default(""),
  contextSelection: WorkshopContextSelectionSchema,
});
export type WorkshopChatRequest = z.infer<typeof WorkshopChatRequestSchema>;

export function buildWorkshopChatPrompt(request: WorkshopChatRequest): string {
  const { contextSelection: sel, storyBible } = request;
  const contextBlocks: string[] = [];

  if (storyBible.genre.trim() && storyBible.genreVisibleToAI !== false) {
    contextBlocks.push(`  <genre>${escapeXmlPromptText(storyBible.genre.trim())}</genre>`);
  }
  if (storyBible.synopsis.trim() && storyBible.synopsisVisibleToAI !== false) {
    contextBlocks.push(
      `  <synopsis>\n${escapeXmlPromptText(storyBible.synopsis.trim())}\n  </synopsis>`
    );
  }

  if (sel.selectedCodexIds.length > 0) {
    const selectedSet = new Set(sel.selectedCodexIds);
    const chosenEntries = getEffectiveCodexEntries(storyBible).filter((entry) =>
      selectedSet.has(entry.id)
    );
    const filteredBible = {
      ...storyBible,
      characters: "",
      worldbuilding: "",
      characterCards: [],
      worldElements: [],
      outline: "",
      outlineItems: [],
      codexEntries: chosenEntries,
    };
    const serialized = serializeUnifiedCodexEntries(filteredBible, {
      activeChapterId: request.activeChapterId,
      chapterIdsOrder: request.chapterIdsOrder,
      mode: "ai",
    });
    const combinedCodex = [serialized.charactersText, serialized.worldbuildingText]
      .filter(Boolean)
      .join("\n\n");
    if (combinedCodex) {
      contextBlocks.push(
        `  <selected_codex>\n${escapeXmlPromptText(combinedCodex)}\n  </selected_codex>`
      );
    }
  }

  if (sel.includeFullOutline && request.fullOutlineText.trim()) {
    contextBlocks.push(
      `  <full_outline>\n${escapeXmlPromptText(request.fullOutlineText.trim())}\n  </full_outline>`
    );
  }

  if (sel.includePreviousSummaries && request.previousChapterSummaries.trim()) {
    contextBlocks.push(
      `  <previous_summaries>\n${escapeXmlPromptText(request.previousChapterSummaries.trim())}\n  </previous_summaries>`
    );
  }

  if (sel.includeCurrentChapter) {
    const cleanProse = stripInlineBeatBlocks(request.chapterProse).trim().slice(-24_000);
    const chapterParts: string[] = [];
    if (request.chapterTitle.trim()) {
      chapterParts.push(`Title: ${request.chapterTitle.trim()}`);
    }
    if (request.chapterScenes.trim()) {
      chapterParts.push(`Scene Beats:\n${request.chapterScenes.trim()}`);
    }
    if (cleanProse) {
      chapterParts.push(`Draft Excerpt:\n${cleanProse}`);
    }
    if (chapterParts.length > 0) {
      contextBlocks.push(
        `  <current_chapter>\n${escapeXmlPromptText(chapterParts.join("\n\n"))}\n  </current_chapter>`
      );
    }
  }

  const recentTurns = request.messages.slice(-MAX_WORKSHOP_HISTORY_TURNS);
  const turnsXml = recentTurns
    .map(
      (msg) => `  <turn role="${msg.role}">\n${escapeXmlPromptText(msg.content.trim())}\n  </turn>`
    )
    .join("\n");

  const blocks: string[] = [];
  if (contextBlocks.length > 0) {
    blocks.push(`<workshop_context>\n${contextBlocks.join("\n")}\n</workshop_context>`);
  }
  blocks.push(`<conversation_history>\n${turnsXml}\n</conversation_history>`);
  blocks.push(
    `<task>\nCollaborate with the author on their novel in their language. Ground advice and ideas in the provided <workshop_context>. If XML entities (&amp; &lt; &gt;) appear above, always write literal characters in your response.\n</task>`
  );
  return blocks.join("\n\n");
}

export function estimateWorkshopContextTokens(input: {
  chapterProse: string;
  chapterScenes: string;
  previousChapterSummaries: string;
  fullOutlineText: string;
  codexEntries: readonly { description: string; summary: string }[];
  contextSelection: WorkshopContextSelection;
  messages: readonly { content: string }[];
}): number {
  let chars = 0;
  const sel = input.contextSelection;
  if (sel.includeCurrentChapter) {
    chars +=
      Math.min(24_000, stripInlineBeatBlocks(input.chapterProse).length) +
      input.chapterScenes.length;
  }
  if (sel.includePreviousSummaries) chars += input.previousChapterSummaries.length;
  if (sel.includeFullOutline) chars += input.fullOutlineText.length;
  for (const entry of input.codexEntries) {
    chars += entry.summary.length + entry.description.length + 60;
  }
  for (const m of input.messages.slice(-MAX_WORKSHOP_HISTORY_TURNS)) {
    chars += m.content.length;
  }
  return Math.max(1, Math.ceil(chars / 4));
}

export function extractCodexDraftFromReply(replyText: string): {
  name: string;
  category: CodexCategory;
  summary: string;
  description: string;
} {
  const clean = replyText.trim();
  const firstHeading = clean.match(/^#{1,3}\s+([^\n]+)/m)?.[1]?.trim();
  const firstLine = clean
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•#\d.)\s]+/, "").trim())
    .find(Boolean);
  const name = (firstHeading || firstLine || "Ý tưởng Codex mới").slice(0, 80);
  const lower = clean.toLowerCase();
  let category: CodexCategory = "lore";
  if (/nhân vật|character|tính cách|ngoại hình/.test(lower)) category = "character";
  else if (/địa điểm|location|thành phố|vùng đất/.test(lower)) category = "location";
  else if (/phe phái|tổ chức|faction|hội/.test(lower)) category = "faction";
  else if (/vật phẩm|bảo vật|vũ khí|item|artifact/.test(lower)) category = "item";
  else if (/tuyến truyện|subplot|mạch phụ/.test(lower)) category = "subplot";

  return {
    name,
    category,
    summary: (firstLine || name).slice(0, 220),
    description: clean.slice(0, 4_000),
  };
}
