// /lib/features/novelcrafter/codexExtract.server.ts
// Server prompt & execution logic for Auto-Extract Codex from manuscript chapters (Phase 4).

import { AppError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import {
  collectNovelcrafterText,
  type CollectNovelcrafterTextResult,
} from "./collectNovelcrafterText.server";
import { raceWithAbortSignal } from "./streamRouting.server";
import {
  extractJsonObjectFromModelText,
  reconcileCodexExtractProposals,
  type CodexExtractProposals,
  type CodexExtractRequest,
} from "./codexExtract";
import { escapeXmlPromptText } from "./storyBibleSerializer";
import { stripInlineBeatBlocks } from "./tiptapMarkdown";

const codexExtractLogger = logger.withContext("codexExtract");

export const MAX_CODEX_EXTRACT_INPUT_CHARS = 48_000 as const;
export const CODEX_EXTRACT_TIMEOUT_MS = 150_000 as const;

function createCodexTimeoutError(): AppError {
  return new AppError(
    `Codex extraction timed out after ${Math.round(CODEX_EXTRACT_TIMEOUT_MS / 1000)}s. Please try again or switch to a faster model.`,
    504,
    "CODEX_EXTRACT_TIMEOUT"
  );
}

export const CODEX_EXTRACT_SYSTEM_PROMPT = `You are a structured literary analyst extracting worldbuilding and character Codex entries from manuscript chapters.
Return ONLY a single valid JSON object (no markdown commentary outside JSON) matching this exact schema:
{
  "newEntries": [
    {
      "category": "character" | "location" | "faction" | "item" | "lore" | "subplot",
      "name": "string",
      "role": "short role or type",
      "summary": "1 concise sentence",
      "description": "grounded details observed directly in the prose",
      "appearance": "optional physical description",
      "aliases": ["optional alternate names or titles"],
      "relations": [{ "targetName": "name of another entry", "label": "relationship" }]
    }
  ],
  "updates": [
    {
      "targetEntryId": "exact id from <existing_codex>",
      "addAliases": ["newly observed alias"],
      "summaryUpdate": "optional concise summary if currently blank",
      "descriptionAppend": "new grounded details",
      "progression": { "chapterId": "exact id from <chapter>", "note": "character or world state change in that chapter" }
    }
  ]
}
Rules:
1. Extract ONLY facts grounded in the provided manuscript prose. Never invent unstated facts.
2. Preserve the language of the manuscript (Vietnamese or English) in all values.
3. For updates, always use exact id strings from <existing_codex> and <chapter id="...">. Do not recreate existing entries as newEntries.
4. Output strict RFC 8259 JSON ONLY: double quotes for all keys/strings, no trailing commas, escape literal newlines inside strings as \\n.
5. Keep output concise: return at most 15 newEntries and 15 updates with 1–2 sentence summaries/descriptions so the JSON completes cleanly without truncation.`;

export interface RunCodexAutoExtractResult {
  proposals: CodexExtractProposals;
  truncatedChaptersCount: number;
  analyzedChars: number;
  model: string;
  routedModel: string;
}

export interface RunCodexAutoExtractOptions {
  /** Optional user-supplied Gemini BYOK API key (forwarded to Gemini provider only). */
  geminiApiKey?: string;
}

export async function runCodexAutoExtract(
  request: CodexExtractRequest,
  signal?: AbortSignal,
  options?: RunCodexAutoExtractOptions
): Promise<RunCodexAutoExtractResult> {
  const existingXml = request.existingEntries
    .map(
      (e) =>
        `  <entry id="${escapeXmlPromptText(e.id)}" category="${escapeXmlPromptText(e.category)}" name="${escapeXmlPromptText(e.name)}"${
          e.aliases?.length ? ` aliases="${escapeXmlPromptText(e.aliases.join(", "))}"` : ""
        }>${escapeXmlPromptText(e.summary ?? "")}</entry>`
    )
    .join("\n");

  const chapterBlocks: string[] = [];
  const analyzedChapters: Array<{ id: string; title: string }> = [];
  let analyzedChars = 0;
  let truncatedChaptersCount = 0;

  for (const ch of request.chapters) {
    const cleanContent = stripInlineBeatBlocks(ch.content).trim();
    if (!cleanContent) continue;

    if (analyzedChars >= MAX_CODEX_EXTRACT_INPUT_CHARS) {
      truncatedChaptersCount += 1;
      continue;
    }

    const remaining = MAX_CODEX_EXTRACT_INPUT_CHARS - analyzedChars;
    const excerpt =
      cleanContent.length > remaining ? cleanContent.slice(0, remaining) : cleanContent;
    if (cleanContent.length > remaining) {
      truncatedChaptersCount += 1;
    }
    analyzedChars += excerpt.length;
    analyzedChapters.push({ id: ch.id, title: ch.title });
    chapterBlocks.push(
      `  <chapter id="${escapeXmlPromptText(ch.id)}" title="${escapeXmlPromptText(ch.title)}">\n${escapeXmlPromptText(excerpt)}\n  </chapter>`
    );
  }

  const userPrompt = [
    `<existing_codex>\n${existingXml}\n</existing_codex>`,
    `<manuscript scope="${request.scope}">\n${chapterBlocks.join("\n")}\n</manuscript>`,
  ].join("\n\n");

  if (chapterBlocks.length === 0) {
    return {
      proposals: { newEntries: [], updates: [] },
      truncatedChaptersCount: 0,
      analyzedChars: 0,
      model: request.model,
      routedModel: request.model,
    };
  }

  const timeoutAc = new AbortController();
  const timeoutId = setTimeout(() => timeoutAc.abort(), CODEX_EXTRACT_TIMEOUT_MS);
  const mergedSignal = signal ? AbortSignal.any([timeoutAc.signal, signal]) : timeoutAc.signal;

  let collected: CollectNovelcrafterTextResult;
  try {
    collected = await raceWithAbortSignal(
      collectNovelcrafterText({
        model: request.model,
        systemInstruction: CODEX_EXTRACT_SYSTEM_PROMPT,
        userPrompt,
        signal: mergedSignal,
        thinkingMode: "minimal",
        responseMimeType: "application/json",
        ...(options?.geminiApiKey ? { geminiApiKey: options.geminiApiKey } : {}),
      }),
      mergedSignal
    );
  } catch (err: unknown) {
    if (
      !signal?.aborted &&
      (timeoutAc.signal.aborted || (err instanceof Error && err.name === "TimeoutError"))
    ) {
      throw createCodexTimeoutError();
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
  if (!signal?.aborted && timeoutAc.signal.aborted) {
    throw createCodexTimeoutError();
  }

  let rawJson: unknown;
  try {
    rawJson = extractJsonObjectFromModelText(collected.text);
  } catch (err: unknown) {
    codexExtractLogger.warn("Model returned invalid JSON for codex extract", {
      model: collected.model,
      routedModel: collected.routedModel,
      outputChars: collected.text.length,
      finishReason: collected.finishReason,
      reason: err instanceof Error ? err.name : "unknown",
    });
    throw new AppError("Codex extraction returned invalid JSON", 502, "CODEX_EXTRACT_INVALID_JSON");
  }
  const proposals = reconcileCodexExtractProposals(
    rawJson,
    request.existingEntries,
    analyzedChapters
  );

  return {
    proposals,
    truncatedChaptersCount,
    analyzedChars,
    model: collected.model,
    routedModel: collected.routedModel,
  };
}
