// /lib/features/novelcrafter/quickCheck.server.ts
// Single-pass Gemini Decisions API quality & consistency evaluation for Novelcrafter chapters.

import {
  evaluateDecisions,
  getNoulAnswer,
  getScoreAnswer,
  type DecisionQuestionSpec,
} from "@/lib/core/decisionsClient";
import { DECISIONS_DEFAULTS } from "@/lib/utils/constants";
import { selectStoryBibleDependencies } from "./storyBibleDependencies";
import { escapeXmlPromptText } from "./storyBibleSerializer";
import type { StoryBible } from "./types";
import {
  QUICK_CHECK_MAX_SCORE,
  computeOverallReadiness,
  type ChapterQuickCheckChecks,
  type ChapterQuickCheckResult,
  type QuickCheckNoulItem,
  type QuickCheckScoreItem,
} from "./quickCheckTypes";

export interface RunChapterQuickCheckParams {
  chapterTitle: string;
  chapterContent: string;
  storyBible: StoryBible;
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

function serializeVisibleBibleForQuickCheck(
  storyBible: StoryBible,
  chapterContent: string
): { bibleBlock: string; hasStoryBible: boolean } {
  // Reuse selectStoryBibleDependencies("feedback", ...) so section-level *VisibleToAI
  // and card-level secretVisibleToAI/appearanceVisibleToAI flags stay 100% consistent.
  const deps = selectStoryBibleDependencies("feedback", storyBible, undefined, chapterContent);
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
  const bibleBlock = parts.join("\n\n").slice(0, DECISIONS_DEFAULTS.QUICK_CHECK_BIBLE_MAX_CHARS);

  return { bibleBlock, hasStoryBible: hasSubstantiveBible };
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

/**
 * Runs a single-pass 6-dimension chapter quality and consistency check via Gemini Decisions API.
 * Returns `null` when Decisions API is disabled, unavailable, or times out.
 */
export async function runChapterQuickCheck(
  params: RunChapterQuickCheckParams
): Promise<ChapterQuickCheckResult | null> {
  const prose = params.chapterContent
    .trim()
    .slice(0, DECISIONS_DEFAULTS.QUICK_CHECK_PROSE_MAX_CHARS);
  const { bibleBlock, hasStoryBible } = serializeVisibleBibleForQuickCheck(
    params.storyBible,
    prose
  );

  const safeTitle = params.chapterTitle.trim() || "Untitled Chapter";
  const inputParts: string[] = [];
  if (bibleBlock) {
    inputParts.push(`<story_bible>\n${bibleBlock}\n</story_bible>`);
  }
  inputParts.push(`<chapter_title>${escapeXmlPromptText(safeTitle)}</chapter_title>`);
  inputParts.push(`<chapter_prose>\n${escapeXmlPromptText(prose)}\n</chapter_prose>`);

  const questions = buildQuickCheckQuestions(hasStoryBible);
  const evaluated = await evaluateDecisions({
    input: inputParts.join("\n\n"),
    questions,
    timeoutMs: 3500,
    signal: params.signal,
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
    checks,
  };
}
