// /lib/features/novelcrafter/quickCheck.server.ts
// Single-pass chapter quality & consistency evaluation via Gemini Decisions API or any allowed LLM (Structured JSON).

import { formatRedactedError } from "@/lib/core/byokHelpers";
import {
  evaluateDecisions,
  getNoulAnswer,
  getScoreAnswer,
  type DecisionQuestionSpec,
} from "@/lib/core/decisionsClient";
import { normalizeModelForApi } from "@/lib/core/modelRegistry";
import { DECISIONS_DEFAULTS } from "@/lib/utils/constants";
import { AppError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { extractJsonObjectFromModelText } from "./codexExtract";
import { collectNovelcrafterText } from "./collectNovelcrafterText.server";
import { capBibleDependenciesToBudget, computeDynamicContextBudget } from "./contextBudget";
import { parseAndClampLlmQuickCheckChecks } from "./quickCheckScope";
import {
  QUICK_CHECK_DECISIONS_MODEL_ID,
  QUICK_CHECK_MAX_SCORE,
  computeOverallReadiness,
  type ChapterQuickCheckChecks,
  type ChapterQuickCheckResult,
  type QuickCheckNoulItem,
  type QuickCheckScoreItem,
} from "./quickCheckTypes";
import { selectStoryBibleDependencies } from "./storyBibleDependencies";
import { escapeXmlPromptText } from "./storyBibleSerializer";
import type { StoryBible } from "./types";

const quickCheckLogger = logger.withContext("quickCheck");
const LLM_QUICK_CHECK_TIMEOUT_MS = 45_000;
const LLM_QUICK_CHECK_MAX_OUTPUT_TOKENS = 4096;
const BIBLE_XML_TAG_OVERHEAD_CHARS = 512;

export interface RunChapterQuickCheckParams {
  chapterTitle: string;
  chapterContent: string;
  storyBible: StoryBible;
  model?: string;
  /** Optional user-supplied Gemini BYOK API key (applied to Decisions API or Gemini LLM mode). */
  geminiApiKey?: string;
  signal?: AbortSignal;
}

const PACING_RUBRIC: string[] = [
  "0 - Flat or dragging scene with no clear tension, conflict, or forward momentum",
  "1 - Uneven pacing; noticeable slow stretches or rushed transitions",
  "2 - Solid pacing with steady forward movement and engaging scene beats",
  "3 - Compelling tension and rhythm that pulls the reader through every beat",
];

const DIALOGUE_RUBRIC: string[] = [
  "0 - Stiff, confusing, or robotic dialogue; hard to tell who is speaking",
  "1 - Functional dialogue but repetitive, overly expository, or flat in voice",
  "2 - Natural, clear dialogue that advances character or plot effectively",
  "3 - Crisp, distinctive character voices with subtext and effortless readability",
];

const READINESS_RUBRIC: string[] = [
  "0 - Rough early draft needing structural rewrite before line editing",
  "1 - Partial draft with notable continuity, clarity, or flow gaps to fix first",
  "2 - Coherent draft ready for focused polish and developmental critique",
  "3 - Well-crafted chapter ready for final line editing and publication polish",
];

const LLM_QUICK_CHECK_SYSTEM_INSTRUCTION = [
  "You are a fast, strict fiction editorial evaluator.",
  "Evaluate the provided chapter draft against the rubric criteria and return ONLY a single valid JSON object.",
  "Do not wrap the JSON in explanations, prose, or commentary. All numeric values must be finite numbers.",
].join(" ");

function serializeVisibleBibleForQuickCheck(
  storyBible: StoryBible,
  chapterContent: string,
  maxBibleChars: number = DECISIONS_DEFAULTS.QUICK_CHECK_BIBLE_MAX_CHARS -
    BIBLE_XML_TAG_OVERHEAD_CHARS
): { bibleBlock: string; hasStoryBible: boolean } {
  // Reuse selectStoryBibleDependencies("feedback", ...) so section-level *VisibleToAI
  // and card-level secretVisibleToAI/appearanceVisibleToAI flags stay 100% consistent.
  const rawDeps = selectStoryBibleDependencies("feedback", storyBible, undefined, chapterContent);
  // Cap raw text fields BEFORE XML escaping and wrapping so tags/entities are never sliced mid-token.
  const deps = capBibleDependenciesToBudget(rawDeps, Math.max(0, maxBibleChars));
  const parts: string[] = [];

  if (deps.genre) parts.push(`<genre>${escapeXmlPromptText(deps.genre)}</genre>`);
  if (deps.pov || deps.tense) {
    parts.push(
      `<narrative_pov_and_tense>POV: ${escapeXmlPromptText(deps.pov ?? "unspecified")}, Tense: ${escapeXmlPromptText(deps.tense ?? "unspecified")}</narrative_pov_and_tense>`
    );
  }
  if (deps.synopsis) parts.push(`<synopsis>\n${escapeXmlPromptText(deps.synopsis)}\n</synopsis>`);
  if (deps.characters) {
    parts.push(`<characters>\n${escapeXmlPromptText(deps.characters)}\n</characters>`);
  }
  if (deps.worldbuilding) {
    parts.push(`<worldbuilding>\n${escapeXmlPromptText(deps.worldbuilding)}\n</worldbuilding>`);
  }
  if (deps.outline) parts.push(`<outline>\n${escapeXmlPromptText(deps.outline)}\n</outline>`);

  const hasSubstantiveBible = Boolean(
    deps.characters || deps.worldbuilding || deps.synopsis || deps.outline
  );

  return { bibleBlock: parts.join("\n\n"), hasStoryBible: hasSubstantiveBible };
}

function buildQuickCheckQuestions(hasStoryBible: boolean): Record<string, DecisionQuestionSpec> {
  const questions: Record<string, DecisionQuestionSpec> = {
    pov_consistency: {
      type: "noul",
      instructions:
        "Does the chapter maintain a consistent narrative point of view (POV) and grammatical tense without accidental head-hopping or tense slips?",
      criteria: {
        true_description:
          "Consistent POV and tense throughout the chapter (intentional dialogue/flashbacks allowed).",
        false_description:
          "Contains unintentional POV shifts, head-hopping, or jarring tense inconsistencies.",
      },
    },
    setting_continuity: {
      type: "noul",
      instructions:
        "Are the physical setting, props, character positions, and timeline logically coherent throughout the chapter?",
      criteria: {
        true_description:
          "Locations, objects, and sequence of events remain physically and chronologically consistent.",
        false_description:
          "Contains contradictions in location, missing/teleported props, or broken timeline continuity.",
      },
    },
    pacing_tension: {
      type: "score",
      instructions:
        "Score the chapter's narrative pacing, momentum, and scene tension on a 0–3 scale.",
      criteria: PACING_RUBRIC,
    },
    dialogue_clarity: {
      type: "score",
      instructions:
        "Score dialogue naturalness, speaker clarity, and voice distinction on a 0–3 scale (if purely narrative with minimal dialogue, score prose voice clarity).",
      criteria: DIALOGUE_RUBRIC,
    },
    edit_readiness: {
      type: "score",
      instructions:
        "Score the chapter's overall draft completeness and readiness for deep editing on a 0–3 scale.",
      criteria: READINESS_RUBRIC,
    },
  };

  if (hasStoryBible) {
    questions.codex_consistency = {
      type: "noul",
      instructions:
        "Do character names, physical traits, relationships, and world rules in <chapter_prose> stay consistent with <story_bible>?",
      criteria: {
        true_description:
          "No contradictions with established characters, names, traits, or world rules in <story_bible>.",
        false_description:
          "Contradicts established facts, names, traits, or worldbuilding lore in <story_bible>.",
      },
    };
  }

  return questions;
}

function buildLlmEvaluationPrompt(inputXml: string, hasStoryBible: boolean): string {
  const codexSchemaLine = hasStoryBible
    ? '  "codexConsistency": { "probability": 0.0-1.0, "confidence": 0.0-1.0 }, // Consistency with <story_bible>\n'
    : "";

  return [
    inputXml,
    "",
    "<evaluation_rubric>",
    hasStoryBible
      ? "- codexConsistency (noul): Do character names, traits, relationships, and world rules in <chapter_prose> stay consistent with <story_bible>?"
      : "",
    "- povConsistency (noul): Consistent POV and grammatical tense without accidental head-hopping or tense slips.",
    "- settingContinuity (noul): Physical setting, props, character positions, and timeline remain coherent.",
    `- pacingTension (score 0-3):\n  ${PACING_RUBRIC.join("\n  ")}`,
    `- dialogueClarity (score 0-3):\n  ${DIALOGUE_RUBRIC.join("\n  ")}`,
    `- editReadiness (score 0-3):\n  ${READINESS_RUBRIC.join("\n  ")}`,
    "</evaluation_rubric>",
    "",
    "Return ONLY this JSON object:",
    "{",
    `${codexSchemaLine}  "povConsistency": { "probability": 0.0-1.0, "confidence": 0.0-1.0 },`,
    '  "settingContinuity": { "probability": 0.0-1.0, "confidence": 0.0-1.0 },',
    '  "pacingTension": { "score": 0.0-3.0, "confidence": 0.0-1.0 },',
    '  "dialogueClarity": { "score": 0.0-3.0, "confidence": 0.0-1.0 },',
    '  "editReadiness": { "score": 0.0-3.0, "confidence": 0.0-1.0 }',
    "}",
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function toNoulItem(
  answers: Parameters<typeof getNoulAnswer>[0],
  key: string,
  fallbackProb = 0.5
): QuickCheckNoulItem {
  const ans = getNoulAnswer(answers, key);
  if (!ans) return { type: "noul", probability: fallbackProb, confidence: 0 };
  return {
    type: "noul",
    probability: round2(ans.noul),
    confidence: round2(ans.confidence),
  };
}

function toScoreItem(
  answers: Parameters<typeof getScoreAnswer>[0],
  key: string
): QuickCheckScoreItem {
  const ans = getScoreAnswer(answers, key);
  if (!ans) return { type: "score", score: 1.5, maxScore: QUICK_CHECK_MAX_SCORE, confidence: 0 };
  return {
    type: "score",
    score: round2(ans.score),
    maxScore: QUICK_CHECK_MAX_SCORE,
    confidence: round2(ans.confidence),
  };
}

function buildQuickCheckInputXml(params: {
  chapterTitle: string;
  prose: string;
  bibleBlock: string;
}): string {
  const safeTitle = params.chapterTitle.trim() || "Untitled Chapter";
  const inputParts: string[] = [];
  if (params.bibleBlock) {
    inputParts.push(`<story_bible>\n${params.bibleBlock}\n</story_bible>`);
  }
  inputParts.push(`<chapter_title>${escapeXmlPromptText(safeTitle)}</chapter_title>`);
  inputParts.push(`<chapter_prose>\n${escapeXmlPromptText(params.prose)}\n</chapter_prose>`);
  return inputParts.join("\n\n");
}

async function runDecisionsQuickCheck(
  params: RunChapterQuickCheckParams
): Promise<ChapterQuickCheckResult | null> {
  const prose = params.chapterContent
    .trim()
    .slice(0, DECISIONS_DEFAULTS.QUICK_CHECK_PROSE_MAX_CHARS);
  const { bibleBlock, hasStoryBible } = serializeVisibleBibleForQuickCheck(
    params.storyBible,
    prose
  );
  const inputXml = buildQuickCheckInputXml({
    chapterTitle: params.chapterTitle,
    prose,
    bibleBlock,
  });

  const questions = buildQuickCheckQuestions(hasStoryBible);
  const evaluated = await evaluateDecisions({
    input: inputXml,
    questions,
    timeoutMs: 3500,
    signal: params.signal,
    ...(params.geminiApiKey ? { apiKey: params.geminiApiKey } : {}),
  });
  if (!evaluated) return null;

  const codexConsistency: QuickCheckNoulItem = hasStoryBible
    ? toNoulItem(evaluated.answers, "codex_consistency")
    : { type: "noul", probability: 1, confidence: 0, skipped: true };

  const checks: ChapterQuickCheckChecks = {
    codexConsistency,
    povConsistency: toNoulItem(evaluated.answers, "pov_consistency"),
    settingContinuity: toNoulItem(evaluated.answers, "setting_continuity"),
    pacingTension: toScoreItem(evaluated.answers, "pacing_tension"),
    dialogueClarity: toScoreItem(evaluated.answers, "dialogue_clarity"),
    editReadiness: toScoreItem(evaluated.answers, "edit_readiness"),
  };

  return {
    overallReadiness: computeOverallReadiness(checks),
    hasStoryBible,
    latencyMs: evaluated.latencyMs,
    evaluatedAt: Date.now(),
    model: QUICK_CHECK_DECISIONS_MODEL_ID,
    evaluationMode: "decisions",
    checks,
  };
}

async function runLlmQuickCheck(
  params: RunChapterQuickCheckParams,
  rawModel: string
): Promise<ChapterQuickCheckResult | null> {
  const normalizedModel = normalizeModelForApi(rawModel);
  const budget = computeDynamicContextBudget(normalizedModel);
  const maxProseChars = Math.min(
    DECISIONS_DEFAULTS.QUICK_CHECK_PROSE_MAX_CHARS,
    budget.chapterProseChars
  );
  const maxBibleChars = Math.min(
    DECISIONS_DEFAULTS.QUICK_CHECK_BIBLE_MAX_CHARS - BIBLE_XML_TAG_OVERHEAD_CHARS,
    budget.bibleMaxChars
  );

  const prose = params.chapterContent.trim().slice(0, maxProseChars);
  const { bibleBlock, hasStoryBible } = serializeVisibleBibleForQuickCheck(
    params.storyBible,
    prose,
    maxBibleChars
  );
  const inputXml = buildQuickCheckInputXml({
    chapterTitle: params.chapterTitle,
    prose,
    bibleBlock,
  });
  const userPrompt = buildLlmEvaluationPrompt(inputXml, hasStoryBible);

  const timeoutSignal = AbortSignal.timeout(LLM_QUICK_CHECK_TIMEOUT_MS);
  const mergedSignal = params.signal
    ? AbortSignal.any([timeoutSignal, params.signal])
    : timeoutSignal;

  const startedAt = Date.now();
  try {
    const collected = await collectNovelcrafterText({
      model: normalizedModel,
      systemInstruction: LLM_QUICK_CHECK_SYSTEM_INSTRUCTION,
      userPrompt,
      signal: mergedSignal,
      maxCollectedChars: 16_000,
      thinkingMode: "minimal",
      responseMimeType: "application/json",
      maxOutputTokens: LLM_QUICK_CHECK_MAX_OUTPUT_TOKENS,
      ...(params.geminiApiKey ? { geminiApiKey: params.geminiApiKey } : {}),
    });

    const parsedJson = extractJsonObjectFromModelText(collected.text);
    const checks = parseAndClampLlmQuickCheckChecks(parsedJson, hasStoryBible);
    if (!checks) {
      quickCheckLogger.warn(`LLM quick check returned invalid JSON shape (${normalizedModel})`);
      return null;
    }

    return {
      overallReadiness: computeOverallReadiness(checks),
      hasStoryBible,
      latencyMs: Math.max(0, Date.now() - startedAt),
      evaluatedAt: Date.now(),
      model: collected.model,
      ...(collected.routedModel && collected.routedModel !== collected.model
        ? { routedModel: collected.routedModel }
        : {}),
      evaluationMode: "llm",
      checks,
    };
  } catch (err: unknown) {
    if (err instanceof AppError) {
      throw err;
    }
    const msg = formatRedactedError(err);
    quickCheckLogger.warn(`LLM quick check failed (${normalizedModel}): ${msg}`);
    return null;
  }
}

/**
 * Runs a single-pass 6-dimension chapter quality and consistency check via Gemini Decisions API
 * or any allowed LLM model (structured JSON output).
 * Returns `null` when the evaluator is disabled, unavailable, times out, or returns malformed JSON.
 * Re-throws typed `AppError` (e.g. `StrataDisabledError`, `StrataOfflineError`) so the route maps status codes accurately.
 */
export async function runChapterQuickCheck(
  params: RunChapterQuickCheckParams
): Promise<ChapterQuickCheckResult | null> {
  const requestedModel = params.model?.trim() || QUICK_CHECK_DECISIONS_MODEL_ID;
  if (requestedModel === QUICK_CHECK_DECISIONS_MODEL_ID) {
    return runDecisionsQuickCheck(params);
  }
  return runLlmQuickCheck(params, requestedModel);
}
