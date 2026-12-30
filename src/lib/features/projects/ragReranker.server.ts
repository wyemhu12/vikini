// /lib/features/projects/ragReranker.server.ts
// Single-pass Gemini Decisions API reranker & relevance gate for Project Knowledge Base chunks.

import {
  evaluateDecisions,
  getScoreAnswer,
  isDecisionsApiEnabled,
  type DecisionQuestionSpec,
} from "@/lib/core/decisionsClient";
import { DECISIONS_DEFAULTS } from "@/lib/utils/constants";
import { escapeXmlAttribute, escapeXmlText } from "@/lib/utils/promptSanitization";
import type { KnowledgeSearchResult } from "@/types/projects";

export interface RerankedKnowledgeResult extends KnowledgeSearchResult {
  relevanceScore?: number;
  relevanceConfidence?: number;
}

export interface RerankKnowledgeOptions {
  maxChunks?: number;
  minScore?: number;
  minConfidenceToDrop?: number;
  signal?: AbortSignal;
}

const DEFAULT_MIN_SCORE = 1.2;
const DEFAULT_MIN_CONFIDENCE_TO_DROP = 0.6;

const SCORE_RUBRIC: string[] = [
  "0 - Irrelevant or off-topic for the user query",
  "1 - Tangentially related background with little direct answer value",
  "2 - Directly relevant and helpful evidence for answering the query",
  "3 - Essential primary source that directly answers the user query",
];

function buildRerankPayload(
  query: string,
  candidates: KnowledgeSearchResult[]
): { input: string; questions: Record<string, DecisionQuestionSpec> } {
  const truncatedQuery = escapeXmlText(query.trim().slice(0, 1500));
  const chunkBlocks: string[] = [];
  const questions: Record<string, DecisionQuestionSpec> = {};

  candidates.forEach((chunk, index) => {
    const key = `c${index}`;
    const safeFilename = escapeXmlAttribute(chunk.filename || "unknown");
    const preview = escapeXmlText(
      (chunk.content || "").trim().slice(0, DECISIONS_DEFAULTS.RAG_CHUNK_PREVIEW_MAX_CHARS)
    );
    chunkBlocks.push(`<chunk id="${key}" file="${safeFilename}">\n${preview}\n</chunk>`);
    questions[key] = {
      type: "score",
      instructions: `Rate how relevant chunk "${key}" is for answering the <user_query>.`,
      criteria: SCORE_RUBRIC,
    };
  });

  const input = `<user_query>\n${truncatedQuery}\n</user_query>\n\n<candidate_chunks>\n${chunkBlocks.join("\n\n")}\n</candidate_chunks>`;
  return { input, questions };
}

/**
 * Reranks vector-search knowledge chunks in a single Decisions API pass and filters low-relevance noise.
 * Fail-open: returns `candidates.slice(0, maxChunks)` unchanged when Decisions API is disabled, errors, or times out.
 */
export async function rerankKnowledgeChunks(
  query: string,
  candidates: KnowledgeSearchResult[],
  options: RerankKnowledgeOptions = {}
): Promise<RerankedKnowledgeResult[]> {
  const maxChunks = Math.max(1, options.maxChunks ?? 5);
  const minScore = options.minScore ?? DEFAULT_MIN_SCORE;
  const minConfidenceToDrop = options.minConfidenceToDrop ?? DEFAULT_MIN_CONFIDENCE_TO_DROP;

  if (candidates.length === 0) return [];
  if (!isDecisionsApiEnabled() || !query.trim()) {
    return candidates.slice(0, maxChunks);
  }

  const cappedCandidates = candidates.slice(0, DECISIONS_DEFAULTS.RAG_MAX_CANDIDATES);
  const { input, questions } = buildRerankPayload(query, cappedCandidates);

  const evaluated = await evaluateDecisions({
    input,
    questions,
    signal: options.signal,
  });

  // Fail-open on timeout / error / disabled
  if (!evaluated) {
    return cappedCandidates.slice(0, maxChunks);
  }

  const scored: Array<{
    item: RerankedKnowledgeResult;
    sortScore: number;
    dropped: boolean;
  }> = cappedCandidates.map((chunk, index) => {
    const answer = getScoreAnswer(evaluated.answers, `c${index}`);
    if (!answer) {
      return {
        item: { ...chunk },
        sortScore: chunk.similarity * 2,
        dropped: false,
      };
    }

    const roundedScore = Math.round(answer.score * 100) / 100;
    const roundedConfidence = Math.round(answer.confidence * 100) / 100;
    const isNoise = answer.score < minScore && answer.confidence >= minConfidenceToDrop;

    return {
      item: {
        ...chunk,
        relevanceScore: roundedScore,
        relevanceConfidence: roundedConfidence,
      },
      sortScore: answer.score,
      dropped: isNoise,
    };
  });

  return scored
    .filter((entry) => !entry.dropped)
    .sort((a, b) => {
      if (b.sortScore !== a.sortScore) return b.sortScore - a.sortScore;
      return b.item.similarity - a.item.similarity;
    })
    .slice(0, maxChunks)
    .map((entry) => entry.item);
}
