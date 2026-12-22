import { describe, expect, it } from "vitest";
import { MODEL_IDS } from "@/lib/utils/constants";
import {
  buildQuickCheckScopePlan,
  parseAndClampLlmQuickCheckChecks,
  resolveQuickCheckModelSelection,
} from "./quickCheckScope";

describe("quickCheckScope", () => {
  it("resolves inherit, explicit gemini-decision-1, and allowed/disallowed LLM models", () => {
    const allowed = new Set<string>([MODEL_IDS.GEMINI_4_HYDROGEN]);

    expect(
      resolveQuickCheckModelSelection({
        selection: "inherit",
        masterSelectedModel: MODEL_IDS.GEMINI_4_HYDROGEN,
        allowedModelIds: allowed,
      })
    ).toEqual({
      selection: "inherit",
      effectiveModelId: MODEL_IDS.GEMINI_4_HYDROGEN,
      evaluationMode: "llm",
      maxChapters: 10,
    });

    expect(
      resolveQuickCheckModelSelection({
        selection: MODEL_IDS.GEMINI_DECISION_1,
        masterSelectedModel: MODEL_IDS.GEMINI_4_HYDROGEN,
        allowedModelIds: allowed,
      })
    ).toEqual({
      selection: MODEL_IDS.GEMINI_DECISION_1,
      effectiveModelId: MODEL_IDS.GEMINI_DECISION_1,
      evaluationMode: "decisions",
      maxChapters: 20,
    });

    // Disallowed explicit model falls back safely to inherit master model
    expect(
      resolveQuickCheckModelSelection({
        selection: MODEL_IDS.GEMINI_4_NEON,
        masterSelectedModel: MODEL_IDS.GEMINI_4_HYDROGEN,
        allowedModelIds: allowed,
      })
    ).toEqual({
      selection: "inherit",
      effectiveModelId: MODEL_IDS.GEMINI_4_HYDROGEN,
      evaluationMode: "llm",
      maxChapters: 10,
    });
  });

  it("plans current/range/all scopes with 20 (decisions) and 10 (llm) caps and skips short chapters", () => {
    const chapters = Array.from({ length: 25 }, (_, i) => ({
      id: `ch-${i + 1}`,
      title: `Chapter ${i + 1}`,
      content: i === 1 || i === 3 ? "too short" : "A".repeat(80),
    }));

    const decisionsAll = buildQuickCheckScopePlan({
      chapters,
      activeChapterId: "ch-1",
      scope: "all",
      rangeStart: 1,
      rangeEnd: 25,
      evaluationMode: "decisions",
    });
    expect(decisionsAll.exceedsCap).toBe(true);
    expect(decisionsAll.maxChapters).toBe(20);
    expect(decisionsAll.canRun).toBe(false);
    expect(decisionsAll.skippedShortCount).toBe(2);

    // Reversed range normalized safely
    const llmRange = buildQuickCheckScopePlan({
      chapters,
      activeChapterId: "ch-1",
      scope: "range",
      rangeStart: 6,
      rangeEnd: 2,
      evaluationMode: "llm",
    });
    expect(llmRange.exceedsCap).toBe(false);
    expect(llmRange.totalInScope).toBe(5);
    expect(llmRange.runnableCount).toBe(3);
    expect(llmRange.skippedShortCount).toBe(2);
    expect(llmRange.canRun).toBe(true);

    // 11 chapters exceeds LLM cap (10) but passes Decisions cap (20)
    expect(
      buildQuickCheckScopePlan({
        chapters,
        activeChapterId: "ch-1",
        scope: "range",
        rangeStart: 1,
        rangeEnd: 11,
        evaluationMode: "llm",
      }).exceedsCap
    ).toBe(true);
    expect(
      buildQuickCheckScopePlan({
        chapters,
        activeChapterId: "ch-1",
        scope: "range",
        rangeStart: 1,
        rangeEnd: 11,
        evaluationMode: "decisions",
      }).exceedsCap
    ).toBe(false);
  });

  it("parses and clamps LLM quick-check JSON and returns null on invalid payloads", () => {
    const clamped = parseAndClampLlmQuickCheckChecks(
      {
        codexConsistency: { probability: 1.4, confidence: -0.2 },
        povConsistency: { probability: 0.876, confidence: 0.912 },
        settingContinuity: { probability: -0.5, confidence: 2.0 },
        pacingTension: { score: 4.2, confidence: 0.77 },
        dialogueClarity: { score: -1.1, confidence: 0.66 },
        editReadiness: { score: 2.345, confidence: 0.81 },
      },
      true
    );

    expect(clamped).toEqual({
      codexConsistency: { type: "noul", probability: 1, confidence: 0 },
      povConsistency: { type: "noul", probability: 0.88, confidence: 0.91 },
      settingContinuity: { type: "noul", probability: 0, confidence: 1 },
      pacingTension: { type: "score", score: 3, maxScore: 3, confidence: 0.77 },
      dialogueClarity: { type: "score", score: 0, maxScore: 3, confidence: 0.66 },
      editReadiness: { type: "score", score: 2.35, maxScore: 3, confidence: 0.81 },
    });

    // Without Story Bible, codexConsistency is skipped even if omitted
    const noBible = parseAndClampLlmQuickCheckChecks(
      {
        povConsistency: { probability: 0.9, confidence: 0.9 },
        settingContinuity: { probability: 0.9, confidence: 0.9 },
        pacingTension: { score: 2, confidence: 0.8 },
        dialogueClarity: { score: 2, confidence: 0.8 },
        editReadiness: { score: 2, confidence: 0.8 },
      },
      false
    );
    expect(noBible?.codexConsistency).toEqual({
      type: "noul",
      probability: 1,
      confidence: 0,
      skipped: true,
    });

    // Missing codexConsistency when Story Bible is present -> null
    expect(
      parseAndClampLlmQuickCheckChecks(
        {
          povConsistency: { probability: 0.9, confidence: 0.9 },
          settingContinuity: { probability: 0.9, confidence: 0.9 },
          pacingTension: { score: 2, confidence: 0.8 },
          dialogueClarity: { score: 2, confidence: 0.8 },
          editReadiness: { score: 2, confidence: 0.8 },
        },
        true
      )
    ).toBeNull();

    // Missing required field -> null
    expect(parseAndClampLlmQuickCheckChecks({ povConsistency: {} }, false)).toBeNull();
  });
});
