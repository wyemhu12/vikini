import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MODEL_IDS } from "@/lib/utils/constants";
import {
  deriveTurnMediaRequirements,
  hasProviderCredentials,
  modelExecutesServerWebSearch,
  resolveChatTurnDecisions,
  type ResolveChatTurnDecisionsParams,
} from "./chatDecisionRouter.server";

const mockEvaluateDecisions = vi.fn();
const mockIsDecisionsApiEnabled = vi.fn();

vi.mock("@/lib/core/decisionsClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/core/decisionsClient")>();
  return {
    ...actual,
    evaluateDecisions: (...args: unknown[]) => mockEvaluateDecisions(...args),
    isDecisionsApiEnabled: () => mockIsDecisionsApiEnabled(),
  };
});

function baseParams(
  overrides: Partial<ResolveChatTurnDecisionsParams> = {}
): ResolveChatTurnDecisionsParams {
  return {
    content: "Explain the trade-offs between B-tree and LSM-tree indexes.",
    currentModel: "gemini-3.5-flash-lite",
    currentModelLimitTokens: 1048576,
    requestedThinkingLevel: "low",
    autoRouteEnabled: true,
    isLocalModel: false,
    allowedModels: [
      MODEL_IDS.GROQ_GPT_OSS_120B,
      "gemini-3.5-flash-lite",
      MODEL_IDS.GEMINI_4_HYDROGEN,
      MODEL_IDS.GEMINI_4_NEON,
      MODEL_IDS.CLAUDE_SONNET_55,
      MODEL_IDS.KIMI_K31_PRO_UNCENSORED,
      MODEL_IDS.GROK_47,
    ],
    webSearchConfig: {
      enableWebSearch: true,
      alwaysSearch: false,
      WEB_SEARCH_AVAILABLE: true,
    },
    ...overrides,
  };
}

describe("chatDecisionRouter.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    mockIsDecisionsApiEnabled.mockReturnValue(true);
    vi.stubEnv("GEMINI_API_KEY", "test-gemini");
    vi.stubEnv("ANTHROPIC_API_KEY", "test-anthropic");
    vi.stubEnv("OPENROUTER_API_KEY", "test-openrouter");
    vi.stubEnv("OPENUNCENSORED_API_KEY", "test-openuncensored");
    vi.stubEnv("GROQ_API_KEY", "test-groq");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("TC-ROUTE-01 + NP-04: batches task_tier, complexity, and needs_web_search in 1 call and routes deep_reasoning to gemini-4-neon high", async () => {
    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 185,
      answers: {
        task_tier: {
          type: "choice",
          choice: "deep_reasoning",
          probabilities: { deep_reasoning: 0.91, balanced: 0.09 },
          confidence: 0.91,
        },
        complexity: {
          type: "score",
          score: 2.6,
          probabilities: { "0": 0.0, "1": 0.05, "2": 0.3, "3": 0.65 },
          legend: { "0": "a", "1": "b", "2": "c", "3": "d" },
          confidence: 0.65,
        },
        needs_web_search: { type: "noul", noul: 0.82, confidence: 0.82 },
      },
    });

    const result = await resolveChatTurnDecisions(
      baseParams({
        allowedModels: [
          MODEL_IDS.GROQ_GPT_OSS_120B,
          MODEL_IDS.GEMINI_4_NEON,
          MODEL_IDS.CLAUDE_SONNET_55,
        ],
      })
    );

    expect(mockEvaluateDecisions).toHaveBeenCalledTimes(1);
    const sentQuestions = mockEvaluateDecisions.mock.calls[0][0].questions;
    expect(Object.keys(sentQuestions).sort()).toEqual([
      "complexity",
      "needs_web_search",
      "task_tier",
    ]);
    // NP-04 upstream schema verification
    expect(sentQuestions.needs_web_search.criteria).toHaveProperty("true_description");
    expect(sentQuestions.needs_web_search.criteria).toHaveProperty("false_description");
    expect(Array.isArray(sentQuestions.complexity.criteria)).toBe(true);

    expect(result.effectiveModel).toBe(MODEL_IDS.GEMINI_4_NEON);
    expect(result.effectiveThinkingLevel).toBe("high");
    expect(result.effectiveWebSearch).toBe(true);
    expect(result.webSearchSmartSuppressed).toBe(false);
    expect(result.autoRouteMeta).toEqual({
      routedModel: MODEL_IDS.GEMINI_4_NEON,
      originalModel: "gemini-3.5-flash-lite",
      thinkingLevel: "high",
      tier: "deep_reasoning",
      complexityScore: 2.6,
      confidence: 0.91,
    });
  });

  it("TC-ROUTE-02: Smart Web Search suppresses search for a single turn on Gemini when noul < 0.35 and confidence >= 0.65", async () => {
    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 140,
      answers: {
        needs_web_search: { type: "noul", noul: 0.12, confidence: 0.88 },
      },
    });

    const result = await resolveChatTurnDecisions(
      baseParams({
        autoRouteEnabled: false,
        currentModel: MODEL_IDS.GEMINI_4_HYDROGEN,
      })
    );

    expect(mockEvaluateDecisions).toHaveBeenCalledTimes(1);
    expect(Object.keys(mockEvaluateDecisions.mock.calls[0][0].questions)).toEqual([
      "needs_web_search",
    ]);
    expect(result.effectiveModel).toBe(MODEL_IDS.GEMINI_4_HYDROGEN);
    expect(result.effectiveWebSearch).toBe(false);
    expect(result.webSearchSmartSuppressed).toBe(true);
    expect(result.autoRouteMeta).toBeUndefined();
  });

  it("TC-ROUTE-03: Smart Web Search fails open when confidence < 0.65", async () => {
    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 150,
      answers: {
        needs_web_search: { type: "noul", noul: 0.3, confidence: 0.58 },
      },
    });

    const result = await resolveChatTurnDecisions(
      baseParams({ autoRouteEnabled: false, currentModel: "gemini-3.5-flash-lite" })
    );

    expect(result.effectiveWebSearch).toBe(true);
    expect(result.webSearchSmartSuppressed).toBe(false);
  });

  it("TC-ROUTE-08: skips Decisions API completely on non-search providers when autoRouteEnabled is false", async () => {
    expect(modelExecutesServerWebSearch(MODEL_IDS.GROQ_GPT_OSS_120B)).toBe(false);
    expect(modelExecutesServerWebSearch(MODEL_IDS.KIMI_K31_PRO_UNCENSORED)).toBe(false);
    expect(modelExecutesServerWebSearch(MODEL_IDS.GROK_47)).toBe(false);
    expect(modelExecutesServerWebSearch(MODEL_IDS.GEMINI_4_HYDROGEN)).toBe(true);
    expect(modelExecutesServerWebSearch(MODEL_IDS.CLAUDE_SONNET_55)).toBe(true);

    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(modelExecutesServerWebSearch(MODEL_IDS.CLAUDE_SONNET_55)).toBe(false);

    const resGroq = await resolveChatTurnDecisions(
      baseParams({ autoRouteEnabled: false, currentModel: MODEL_IDS.GROQ_GPT_OSS_120B })
    );
    const resUncensored = await resolveChatTurnDecisions(
      baseParams({ autoRouteEnabled: false, currentModel: MODEL_IDS.KIMI_K31_PRO_UNCENSORED })
    );

    expect(mockEvaluateDecisions).not.toHaveBeenCalled();
    expect(resGroq.effectiveWebSearch).toBe(true);
    expect(resUncensored.effectiveWebSearch).toBe(true);
  });

  it("NP-01: enforces rank allowedModels strictly — basic rank never escalates to gemini-4-neon or claude-sonnet-5-5", async () => {
    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 160,
      answers: {
        task_tier: {
          type: "choice",
          choice: "deep_reasoning",
          probabilities: { deep_reasoning: 0.95 },
          confidence: 0.95,
        },
        complexity: {
          type: "score",
          score: 2.9,
          probabilities: { "3": 0.9 },
          legend: { "3": "deep" },
          confidence: 0.9,
        },
        needs_web_search: { type: "noul", noul: 0.1, confidence: 0.9 },
      },
    });

    const result = await resolveChatTurnDecisions(
      baseParams({
        allowedModels: [MODEL_IDS.GROQ_GPT_OSS_120B, "gemini-3.5-flash-lite"],
      })
    );

    expect(result.effectiveModel).toBe("gemini-3.5-flash-lite");
    // Clamped to gemini-3.5-flash-lite max supported level ("high", not "xhigh")
    expect(result.effectiveThinkingLevel).toBe("high");
  });

  it("NP-01b: filters out providers missing API keys (including grok -> OPENROUTER_API_KEY) to prevent 500 CONFIG_ERROR", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("OPENUNCENSORED_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("LLAMA3_API_KEY", "");

    expect(hasProviderCredentials("grok")).toBe(false);
    expect(hasProviderCredentials("gemini")).toBe(true);

    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 150,
      answers: {
        task_tier: {
          type: "choice",
          choice: "creative",
          probabilities: { creative: 0.92 },
          confidence: 0.92,
        },
        complexity: {
          type: "score",
          score: 1.4,
          probabilities: { "1": 0.8 },
          legend: { "1": "moderate" },
          confidence: 0.8,
        },
        needs_web_search: { type: "noul", noul: 0.08, confidence: 0.92 },
      },
    });

    const result = await resolveChatTurnDecisions(baseParams());
    expect(result.effectiveModel).toBe(MODEL_IDS.GEMINI_4_NEON);
  });

  it("NP-02: never routes or calls Decisions API when using strata-local", async () => {
    const result = await resolveChatTurnDecisions(
      baseParams({
        currentModel: MODEL_IDS.STRATA_LOCAL,
        isLocalModel: true,
        autoRouteEnabled: true,
      })
    );

    expect(mockEvaluateDecisions).not.toHaveBeenCalled();
    expect(result.effectiveModel).toBe(MODEL_IDS.STRATA_LOCAL);
  });

  it("NP-03 + NP-03b: preserves alwaysSearch and restricts Auto Router candidates to Gemini-only", async () => {
    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 150,
      answers: {
        task_tier: {
          type: "choice",
          choice: "fast",
          probabilities: { fast: 0.95 },
          confidence: 0.95,
        },
        complexity: {
          type: "score",
          score: 0.4,
          probabilities: { "0": 0.9 },
          legend: { "0": "simple" },
          confidence: 0.9,
        },
      },
    });

    const result = await resolveChatTurnDecisions(
      baseParams({
        webSearchConfig: {
          enableWebSearch: true,
          alwaysSearch: true,
          WEB_SEARCH_AVAILABLE: true,
        },
      })
    );

    const sentQuestions = mockEvaluateDecisions.mock.calls[0][0].questions;
    expect("needs_web_search" in sentQuestions).toBe(false);
    expect(result.effectiveWebSearch).toBe(true);
    expect(result.webSearchSmartSuppressed).toBe(false);
    // Must pick Gemini ("gemini-3.5-flash-lite"), NOT Groq ("openai/gpt-oss-120b")
    expect(result.effectiveModel).toBe("gemini-3.5-flash-lite");
  });

  it("NP-03c: restricts Auto Router to server-web-search capable models when needs_web_search is positive", async () => {
    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 145,
      answers: {
        task_tier: {
          type: "choice",
          choice: "fast",
          probabilities: { fast: 0.9 },
          confidence: 0.9,
        },
        complexity: {
          type: "score",
          score: 0.5,
          probabilities: { "0": 0.8 },
          legend: { "0": "simple" },
          confidence: 0.8,
        },
        needs_web_search: { type: "noul", noul: 0.85, confidence: 0.85 },
      },
    });

    const result = await resolveChatTurnDecisions(baseParams());
    expect(result.effectiveWebSearch).toBe(true);
    expect(result.webSearchSmartSuppressed).toBe(false);
    // Must not route to Groq when search is needed
    expect(result.effectiveModel).toBe("gemini-3.5-flash-lite");
  });

  it("TC-ROUTE-07: enforces multimodal capability filters (audio/video -> Gemini, PDF -> native PDF, image -> vision)", async () => {
    const mediaAudio = deriveTurnMediaRequirements(
      [{ mime_type: "audio/mpeg", kind: "audio" }],
      []
    );
    expect(mediaAudio.hasAudioOrVideo).toBe(true);

    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 160,
      answers: {
        task_tier: {
          type: "choice",
          choice: "coding",
          probabilities: { coding: 0.95 },
          confidence: 0.95,
        },
        complexity: {
          type: "score",
          score: 2.1,
          probabilities: { "2": 0.8 },
          legend: { "2": "complex" },
          confidence: 0.8,
        },
        needs_web_search: { type: "noul", noul: 0.1, confidence: 0.9 },
      },
    });

    const audioResult = await resolveChatTurnDecisions(
      baseParams({ mediaRequirements: mediaAudio })
    );
    // Audio forces Gemini instead of Claude Sonnet
    expect(audioResult.effectiveModel).toBe(MODEL_IDS.GEMINI_4_NEON);

    const mediaImage = deriveTurnMediaRequirements([{ mime_type: "image/png", kind: "image" }], []);
    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 160,
      answers: {
        task_tier: {
          type: "choice",
          choice: "fast",
          probabilities: { fast: 0.95 },
          confidence: 0.95,
        },
        complexity: {
          type: "score",
          score: 0.5,
          probabilities: { "0": 0.9 },
          legend: { "0": "simple" },
          confidence: 0.9,
        },
        needs_web_search: { type: "noul", noul: 0.1, confidence: 0.9 },
      },
    });

    const imageResult = await resolveChatTurnDecisions(
      baseParams({ mediaRequirements: mediaImage })
    );
    // Image excludes text-only Groq gpt-oss-120b
    expect(imageResult.effectiveModel).toBe("gemini-3.5-flash-lite");

    const mediaDocs = deriveTurnMediaRequirements([], [{ kind: "document" }]);
    expect(mediaDocs.hasPdfOrGoogleDocPdf).toBe(true);
  });

  it("fails open cleanly to original model and settings when evaluateDecisions returns null", async () => {
    mockEvaluateDecisions.mockResolvedValueOnce(null);

    const result = await resolveChatTurnDecisions(baseParams());
    expect(result.effectiveModel).toBe("gemini-3.5-flash-lite");
    expect(result.effectiveThinkingLevel).toBe("low");
    expect(result.effectiveWebSearch).toBe(true);
    expect(result.autoRouteMeta).toBeUndefined();
  });

  it("TC-A1-08: maps complexity to thinking level for Claude thinking and OpenRouter reasoning (GLM / Grok) models", async () => {
    // 1. Claude Sonnet 5.5 -> maps deep_reasoning score 2.9 (xhigh clamped to high)
    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 120,
      answers: {
        task_tier: {
          type: "choice",
          choice: "coding",
          probabilities: { coding: 0.95 },
          confidence: 0.95,
        },
        complexity: {
          type: "score",
          score: 2.0,
          probabilities: { "2": 0.9 },
          legend: { "2": "moderate" },
          confidence: 0.9,
        },
        needs_web_search: { type: "noul", noul: 0.1, confidence: 0.9 },
      },
    });
    const claudeResult = await resolveChatTurnDecisions(
      baseParams({
        allowedModels: [MODEL_IDS.CLAUDE_SONNET_55],
        requestedThinkingLevel: undefined,
      })
    );
    expect(claudeResult.effectiveModel).toBe(MODEL_IDS.CLAUDE_SONNET_55);
    expect(claudeResult.effectiveThinkingLevel).toBe("medium");

    // 2. GLM 5.2 via OpenRouter -> maps non-minimal score >= 0.8 to "high", minimal (< 0.8) to "off"
    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 110,
      answers: {
        task_tier: {
          type: "choice",
          choice: "coding",
          probabilities: { coding: 0.9 },
          confidence: 0.9,
        },
        complexity: {
          type: "score",
          score: 1.5,
          probabilities: { "1": 0.9 },
          legend: { "1": "low" },
          confidence: 0.9,
        },
        needs_web_search: { type: "noul", noul: 0.1, confidence: 0.9 },
      },
    });
    const glmResult = await resolveChatTurnDecisions(
      baseParams({
        allowedModels: [MODEL_IDS.GLM_52],
        requestedThinkingLevel: undefined,
      })
    );
    expect(glmResult.effectiveModel).toBe(MODEL_IDS.GLM_52);
    expect(glmResult.effectiveThinkingLevel).toBe("high");

    // 3. Grok 4.7 via OpenRouter -> clamps xhigh down to high
    mockEvaluateDecisions.mockResolvedValueOnce({
      model: "gemini-decision-1",
      latencyMs: 115,
      answers: {
        task_tier: {
          type: "choice",
          choice: "deep_reasoning",
          probabilities: { deep_reasoning: 0.92 },
          confidence: 0.92,
        },
        complexity: {
          type: "score",
          score: 2.95,
          probabilities: { "3": 0.9 },
          legend: { "3": "expert" },
          confidence: 0.9,
        },
        needs_web_search: { type: "noul", noul: 0.1, confidence: 0.9 },
      },
    });
    const grokResult = await resolveChatTurnDecisions(
      baseParams({
        allowedModels: [MODEL_IDS.GROK_47],
        requestedThinkingLevel: undefined,
      })
    );
    expect(grokResult.effectiveModel).toBe(MODEL_IDS.GROK_47);
    expect(grokResult.effectiveThinkingLevel).toBe("high");
  });

  it("TC-VN-11: recognizes Venice credentials and server web search when VENICE_API_KEY is set", () => {
    vi.stubEnv("VENICE_API_KEY", "");
    expect(hasProviderCredentials("venice")).toBe(false);
    expect(modelExecutesServerWebSearch(MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2)).toBe(false);

    vi.stubEnv("VENICE_API_KEY", "VENICE-router-test-key");
    expect(hasProviderCredentials("venice")).toBe(true);
    expect(modelExecutesServerWebSearch(MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2)).toBe(true);
  });
});
