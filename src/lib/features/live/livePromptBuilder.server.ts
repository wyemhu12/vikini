// /lib/features/live/livePromptBuilder.server.ts
// Server-side system prompt assembly for Vikini Live (GEM/Persona authorization, ownership checks, Workshop context).

import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { assertConversationOwner, getConversation } from "@/lib/features/chat/conversations";
import { composeSystemPromptWithBudget } from "@/lib/features/chat/systemPromptBudget";
import { verifyNovelcrafterConversationOwnership } from "@/lib/features/novelcrafter/storyPersistence.server";
import { buildPersonaSystemPrompt } from "@/lib/features/personas/prompt-builder";
import { ForbiddenError, NotFoundError, ServiceUnavailableError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import type { PersonaTone } from "@/types/persona";
import type { LiveContextType, WorkshopLiveContextInput } from "./liveTypes";

const promptLogger = logger.withContext("livePromptBuilder");

const MAX_SYSTEM_PROMPT_CHARS = 12_000;

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function loadAuthorizedGemInstructionsById(
  userId: string,
  gemId: string | null | undefined
): Promise<string> {
  if (!gemId) return "";
  const supabase = getSupabaseAdmin();

  const { data: gem, error: gemError } = await supabase
    .from("gems")
    .select("id, is_premade, user_id")
    .eq("id", gemId)
    .is("deleted_at", null)
    .maybeSingle();

  if (gemError) {
    promptLogger.error("Failed to fetch Gem metadata:", gemError);
    throw new ServiceUnavailableError("Unable to load Gem configuration");
  }
  if (!gem) {
    throw new NotFoundError("Gem");
  }
  if (!gem.is_premade && gem.user_id !== userId) {
    throw new ForbiddenError("You do not have access to this Gem");
  }

  const { data: versionRow, error: verError } = await supabase
    .from("gem_versions")
    .select("instructions")
    .eq("gem_id", gemId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (verError) {
    promptLogger.error("Failed to fetch Gem version instructions:", verError);
    throw new ServiceUnavailableError("Unable to load Gem instructions");
  }

  return versionRow?.instructions?.trim() ?? "";
}

export async function loadAuthorizedPersonaInstructionsById(
  userId: string,
  personaId: string | null | undefined
): Promise<string> {
  if (!personaId) return "";
  const supabase = getSupabaseAdmin();

  const { data: persona, error: personaError } = await supabase
    .from("personas")
    .select(
      "id, is_premade, user_id, tone, use_emojis, use_headers_lists, user_context, custom_instructions"
    )
    .eq("id", personaId)
    .maybeSingle();

  if (personaError) {
    promptLogger.error("Failed to fetch Persona:", personaError);
    throw new ServiceUnavailableError("Unable to load Persona configuration");
  }
  if (!persona) {
    throw new NotFoundError("Persona");
  }
  if (!persona.is_premade && persona.user_id !== userId) {
    throw new ForbiddenError("You do not have access to this Persona");
  }

  return buildPersonaSystemPrompt({
    tone: (persona.tone || "default") as PersonaTone,
    useEmojis: persona.use_emojis ?? true,
    useHeadersLists: persona.use_headers_lists ?? true,
    userContext: persona.user_context ?? "",
    customInstructions: persona.custom_instructions ?? "",
  });
}

function buildWorkshopContextBlock(workshopContext?: WorkshopLiveContextInput): string {
  if (!workshopContext) return "";
  const parts: string[] = [];
  if (workshopContext.storyTitle?.trim()) {
    parts.push(`<story_title>${escapeXml(workshopContext.storyTitle.trim())}</story_title>`);
  }
  if (workshopContext.chapterTitle?.trim()) {
    parts.push(`<chapter_title>${escapeXml(workshopContext.chapterTitle.trim())}</chapter_title>`);
  }
  if (workshopContext.storyBibleSummary?.trim()) {
    parts.push(
      `<story_bible_summary>${escapeXml(workshopContext.storyBibleSummary.trim().slice(0, 6000))}</story_bible_summary>`
    );
  }
  if (workshopContext.selectedCodexLabels && workshopContext.selectedCodexLabels.length > 0) {
    parts.push(
      `<selected_codex>${escapeXml(workshopContext.selectedCodexLabels.join(", "))}</selected_codex>`
    );
  }
  if (workshopContext.chapterProse?.trim()) {
    parts.push(
      `<chapter_excerpt>${escapeXml(workshopContext.chapterProse.trim().slice(-6000))}</chapter_excerpt>`
    );
  }
  if (parts.length === 0) return "";
  return `<novelcrafter_workshop>\n${parts.join("\n")}\n</novelcrafter_workshop>`;
}

export interface BuildLiveSystemInstructionInput {
  userId: string;
  contextType: LiveContextType;
  conversationId?: string | null;
  gemId?: string | null;
  personaId?: string | null;
  languageCode?: "vi-VN" | "en-US";
  workshopContext?: WorkshopLiveContextInput;
  resumeSummary?: string;
}

export interface LiveSystemInstructionResult {
  systemInstruction: string;
  projectId: string | null;
  effectiveGemId: string | null;
  effectivePersonaId: string | null;
}

export async function buildLiveSystemInstruction(
  input: BuildLiveSystemInstructionInput
): Promise<LiveSystemInstructionResult> {
  let convoGemId: string | null = null;
  let convoPersonaId: string | null = null;
  let projectId: string | null = null;

  if (input.conversationId) {
    if (input.contextType === "novelcrafter_workshop") {
      // NOTE: verifyNovelcrafterConversationOwnership takes (userId, conversationId)
      await verifyNovelcrafterConversationOwnership(input.userId, input.conversationId);
    } else {
      await assertConversationOwner(input.conversationId, input.userId);
      const convo = await getConversation(input.conversationId);
      convoGemId = convo?.gemId ?? null;
      convoPersonaId = convo?.personaId ?? null;
      projectId = convo?.projectId ?? null;
    }
  }

  const effectiveGemId = input.gemId !== undefined ? input.gemId : convoGemId;
  const effectivePersonaId = input.personaId !== undefined ? input.personaId : convoPersonaId;

  const [gemPrompt, personaPrompt] = await Promise.all([
    loadAuthorizedGemInstructionsById(input.userId, effectiveGemId),
    loadAuthorizedPersonaInstructionsById(input.userId, effectivePersonaId),
  ]);

  const budgeted = composeSystemPromptWithBudget({
    gemPrompt,
    personaPrompt,
    maxChars: MAX_SYSTEM_PROMPT_CHARS,
  });

  const sections: string[] = [
    input.languageCode === "en-US"
      ? "You are Vikini Live, a responsive real-time voice assistant. Keep spoken answers concise and natural without reading markdown symbols or raw code blocks aloud unless asked."
      : "Bạn là Vikini Live, trợ lý thoại thời gian thực. Hãy trả lời tự nhiên, súc tích bằng văn nói; tránh đọc thành tiếng các ký hiệu markdown hoặc khối mã dài trừ khi người dùng yêu cầu.",
  ];

  if (budgeted.sysPrompt) {
    sections.push(budgeted.sysPrompt);
  }

  if (input.contextType === "novelcrafter_workshop") {
    const workshopBlock = buildWorkshopContextBlock(input.workshopContext);
    if (workshopBlock) {
      sections.push(workshopBlock);
    }
  }

  if (input.resumeSummary?.trim()) {
    sections.push(
      `<session_resume_summary>\n${escapeXml(input.resumeSummary.trim().slice(0, 2000))}\n</session_resume_summary>`
    );
  }

  return {
    systemInstruction: sections.join("\n\n"),
    projectId,
    effectiveGemId,
    effectivePersonaId,
  };
}
