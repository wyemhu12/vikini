// /lib/features/novelcrafter/workshopChatPrompt.ts
// Workshop Chat Zod schema, XML context assembly (Context Chips + 20-turn window), and token estimator (Phase 4).

import { z } from "zod";
import { stripThinkTags } from "@/lib/core/thinkTags";
import { UUID_REGEX } from "@/lib/utils/constants";
import { resolveCodexContextForChapter, serializeUnifiedCodexEntries } from "./codexContextEngine";
import { getEffectiveCodexEntries } from "./codexMigration";
import {
  MAX_WORKSHOP_MESSAGE_CHARS,
  MAX_WORKSHOP_SELECTED_CODEX,
  type CodexCategory,
} from "./codexSchemas";
import {
  MAX_CHAPTERS,
  MAX_CHAPTER_PROSE_CHARS,
  NOVELCRAFTER_AI_OUTPUT_LANGUAGES,
  type ProviderChatMessage,
} from "./storyConstants";
import { escapeXmlPromptText } from "./storyBibleSerializer";
import { NovelcrafterRoutingConfigSchema, StoryBibleSchema } from "./storySchemas";
import {
  ANTI_AI_SLOP_RULES,
  resolveEffectiveStylePrompt,
  shouldApplyAntiAiSlop,
} from "./stylePresets";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";
import { WORKSHOP_ROLE_MODES, type WorkshopRoleMode } from "./workshopHelpers";

export const MAX_WORKSHOP_HISTORY_TURNS = 20 as const;

const WORKSHOP_ROLE_INSTRUCTIONS: Record<Exclude<WorkshopRoleMode, "free">, string> = {
  plotter:
    "Role: Story Plotter. Focus on cause-and-effect escalation, dramatic tension, earned twists, and concrete actionable scene beats.",
  editor:
    "Role: Sharp Line & Logic Editor. Spot continuity slips, weak motivations, pacing drags, and flat clichés, giving concise fix suggestions.",
  dialogue:
    "Role: Dialogue & Psychology Coach. Focus on subtext, distinct character voice, unspoken tension, and vivid show-don't-tell sample exchanges.",
};

export const WorkshopContextSelectionSchema = z.object({
  includeCurrentChapter: z.boolean().default(true),
  includePreviousSummaries: z.boolean().default(false),
  includeFullOutline: z.boolean().default(false),
  includeStoryStyle: z.boolean().optional(),
  autoMatchCodex: z.boolean().optional(),
  roleMode: z.enum(WORKSHOP_ROLE_MODES).optional(),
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
  aiOutputLanguage: z.enum(NOVELCRAFTER_AI_OUTPUT_LANGUAGES).optional(),
});
export type WorkshopChatRequest = z.infer<typeof WorkshopChatRequestSchema>;

export interface WorkshopChatMessagesPayload {
  /** Normalized alternating multi-turn messages: starts with "user", ends with "user" (carrying <workshop_context> + <task>). */
  messages: ProviderChatMessage[];
  /** Latest user prompt string for telemetry / single-turn fallback callers. */
  latestUserPrompt: string;
}

function buildWorkshopContextAndTask(request: WorkshopChatRequest): {
  contextXml: string;
  taskXml: string;
} {
  const { contextSelection: sel, storyBible } = request;
  const contextBlocks: string[] = [];

  if (storyBible.genre.trim() && storyBible.genreVisibleToAI !== false) {
    contextBlocks.push(`  <genre>${escapeXmlPromptText(storyBible.genre.trim())}</genre>`);
  }
  if (storyBible.storyFormat || storyBible.targetChapterWords) {
    const formatParts: string[] = [];
    if (storyBible.storyFormat) formatParts.push(`format=${storyBible.storyFormat}`);
    if (storyBible.targetChapterWords) {
      formatParts.push(`target_chapter_words=${storyBible.targetChapterWords}`);
    }
    contextBlocks.push(
      `  <story_format>${escapeXmlPromptText(formatParts.join(" | "))}</story_format>`
    );
  }
  contextBlocks.push(
    `  <pov_tense>${escapeXmlPromptText(`POV: ${storyBible.pov} | Tense: ${storyBible.tense}`)}</pov_tense>`
  );
  if (sel.includeStoryStyle !== false) {
    const styleParts: string[] = [];
    const effectiveStyle = resolveEffectiveStylePrompt(storyBible);
    if (effectiveStyle) styleParts.push(effectiveStyle);
    if (shouldApplyAntiAiSlop(storyBible)) styleParts.push(ANTI_AI_SLOP_RULES);
    if (styleParts.length > 0) {
      contextBlocks.push(
        `  <style_guidelines>\n${escapeXmlPromptText(styleParts.join("\n\n"))}\n  </style_guidelines>`
      );
    }
  }
  if (storyBible.synopsis.trim() && storyBible.synopsisVisibleToAI !== false) {
    contextBlocks.push(
      `  <synopsis>\n${escapeXmlPromptText(storyBible.synopsis.trim())}\n  </synopsis>`
    );
  }

  const combinedCodexIds = new Set(sel.selectedCodexIds);
  if (sel.autoMatchCodex === true) {
    const activeContextText = `${request.chapterTitle}\n${request.chapterScenes}\n${stripInlineBeatBlocks(request.chapterProse).slice(-30_000)}`;
    const autoResolved = resolveCodexContextForChapter(storyBible, {
      activeContextText,
      activeChapterId: request.activeChapterId,
      chapterIdsOrder: request.chapterIdsOrder,
      mode: "ai",
    });
    for (const entry of autoResolved.directEntries) {
      combinedCodexIds.add(entry.id);
    }
    for (const entry of autoResolved.oneHopEntries) {
      combinedCodexIds.add(entry.id);
    }
  }

  if (combinedCodexIds.size > 0) {
    const chosenEntries = getEffectiveCodexEntries(storyBible).filter(
      (entry) => combinedCodexIds.has(entry.id) && entry.visibleToAI !== false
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

  const isShortStory =
    storyBible.storyFormat === "one_shot" || storyBible.storyFormat === "short_series";
  const chapterExcerptCap = isShortStory ? 30_000 : 24_000;

  if (sel.includeCurrentChapter) {
    const cleanProse = stripInlineBeatBlocks(request.chapterProse).trim().slice(-chapterExcerptCap);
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

  const roleDirective =
    sel.roleMode && sel.roleMode !== "free" ? `\n${WORKSHOP_ROLE_INSTRUCTIONS[sel.roleMode]}` : "";
  let taskLead =
    "Collaborate with the author on their novel in their language. Ground advice and ideas in the provided <workshop_context>.";
  if (request.aiOutputLanguage === "off") {
    taskLead =
      "Collaborate with the author on their novel. Ground advice and ideas in the provided <workshop_context>. Write in the exact same language and script as the author's text; never mix stray characters from other scripts or unrelated languages.";
  } else if (request.aiOutputLanguage === "vi") {
    taskLead =
      "Collaborate with the author on their novel. Ground advice and ideas in the provided <workshop_context>. Write your entire response in natural Vietnamese (Tiếng Việt). Never emit stray Hanzi/CJK characters or broken foreign calques.";
  } else if (request.aiOutputLanguage === "en") {
    taskLead =
      "Collaborate with the author on their novel. Ground advice and ideas in the provided <workshop_context>. Write your entire response in natural English. Never emit stray Hanzi/CJK characters or broken foreign calques.";
  }

  return {
    contextXml:
      contextBlocks.length > 0
        ? `<workshop_context>\n${contextBlocks.join("\n")}\n</workshop_context>`
        : "",
    taskXml: `<task>\n${taskLead}${roleDirective} If XML entities (&amp; &lt; &gt;) appear above, always write literal characters in your response.\n</task>`,
  };
}

export function buildWorkshopChatPrompt(request: WorkshopChatRequest): string {
  const { contextXml, taskXml } = buildWorkshopContextAndTask(request);
  const recentTurns = request.messages.slice(-MAX_WORKSHOP_HISTORY_TURNS);
  const turnsXml = recentTurns
    .map(
      (msg) => `  <turn role="${msg.role}">\n${escapeXmlPromptText(msg.content.trim())}\n  </turn>`
    )
    .join("\n");

  const blocks: string[] = [];
  if (contextXml) blocks.push(contextXml);
  blocks.push(`<conversation_history>\n${turnsXml}\n</conversation_history>`);
  blocks.push(taskXml);
  return blocks.join("\n\n");
}

/**
 * Builds normalized native multi-turn messages for Workshop Chat:
 * - Capped at MAX_WORKSHOP_HISTORY_TURNS (20)
 * - Strips <think> blocks from assistant turns & drops empty turns
 * - Removes leading assistant turns so turn 0 is always "user"
 * - Merges consecutive same-role turns with "\n\n" for strict alternation
 * - Embeds <workshop_context> + <task> into the final "user" turn so context chips
 *   always reflect the latest selection and survive Strata history trimming.
 */
export function buildWorkshopChatMessages(
  request: WorkshopChatRequest
): WorkshopChatMessagesPayload {
  const { contextXml, taskXml } = buildWorkshopContextAndTask(request);
  const recentTurns = request.messages.slice(-MAX_WORKSHOP_HISTORY_TURNS);

  const normalized: ProviderChatMessage[] = [];
  for (const turn of recentTurns) {
    const cleaned =
      turn.role === "assistant" ? stripThinkTags(turn.content).trim() : turn.content.trim();
    if (!cleaned) continue;

    if (normalized.length === 0 && turn.role === "assistant") {
      continue;
    }

    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === turn.role) {
      prev.content = `${prev.content}\n\n${cleaned}`;
    } else {
      normalized.push({ role: turn.role, content: cleaned });
    }
  }

  if (normalized.length === 0 || normalized[normalized.length - 1].role !== "user") {
    normalized.push({
      role: "user",
      content: "Continue assisting with the current chapter context.",
    });
  }

  const lastTurn = normalized[normalized.length - 1];
  const latestParts: string[] = [];
  if (contextXml) latestParts.push(contextXml);
  latestParts.push(`<author_message>\n${escapeXmlPromptText(lastTurn.content)}\n</author_message>`);
  latestParts.push(taskXml);

  const latestUserPrompt = latestParts.join("\n\n");
  normalized[normalized.length - 1] = { role: "user", content: latestUserPrompt };

  return {
    messages: normalized,
    latestUserPrompt,
  };
}

export function estimateWorkshopContextTokens(input: {
  chapterProse: string;
  chapterScenes: string;
  previousChapterSummaries: string;
  fullOutlineText: string;
  codexEntries: readonly { description: string; summary: string }[];
  autoMatchedCodexEntries?: readonly { description: string; summary: string }[];
  styleChars?: number;
  contextSelection: WorkshopContextSelection;
  messages: readonly { content: string }[];
}): number {
  let chars = 0;
  const sel = input.contextSelection;
  if (sel.includeCurrentChapter) {
    chars +=
      Math.min(30_000, stripInlineBeatBlocks(input.chapterProse).length) +
      input.chapterScenes.length;
  }
  if (sel.includePreviousSummaries) chars += input.previousChapterSummaries.length;
  if (sel.includeFullOutline) chars += input.fullOutlineText.length;
  if (sel.includeStoryStyle !== false && input.styleChars) chars += input.styleChars;
  for (const entry of input.codexEntries) {
    chars += entry.summary.length + entry.description.length + 60;
  }
  if (input.autoMatchedCodexEntries) {
    for (const entry of input.autoMatchedCodexEntries) {
      chars += entry.summary.length + entry.description.length + 60;
    }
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
