// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  evaluateDecisions,
  getChoiceAnswer,
  getDecisionsTimeoutMs,
  getNoulAnswer,
  getScoreAnswer,
  isDecisionsApiEnabled,
  type DecisionQuestionSpec,
} from "./decisionsClient";

const mockDecisionsCreate = vi.fn();
const mockGetGenAIClient = vi.fn();
const mockCreateGenAIClient = vi.fn();
const mockWarn = vi.fn();

vi.mock("@/lib/core/genaiClient", () => ({
  getGenAIClient: () => mockGetGenAIClient(),
  createGenAIClient: (apiKey?: string) => mockCreateGenAIClient(apiKey),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      info: vi.fn(),
      warn: (...args: unknown[]) => mockWarn(...args),
      error: vi.fn(),
      debug: vi.fn(),
    }),
  },
}));

describe("decisionsClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    mockGetGenAIClient.mockReturnValue({
      decisions: {
        create: mockDecisionsCreate,
      },
    });
    mockCreateGenAIClient.mockReturnValue({
      decisions: {
        create: mockDecisionsCreate,
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("TC-DEC-01 + NP-04: calls ai.decisions.create with v1beta, upstream schema, and parses noul/choice/score answers", async () => {
    mockDecisionsCreate.mockResolvedValueOnce({
      answers: {
        needs_search: { type: "noul", noul: 0.88, confidence: 0.88 },
        tier: {
          type: "choice",
          choice: "coding",
          probabilities: { fast: 0.1, coding: 0.9 },
          confidence: 0.9,
        },
        complexity: {
          type: "score",
          score: 2.4,
          probabilities: { "0": 0.05, "1": 0.1, "2": 0.25, "3": 0.6 },
          legend: { "0": "simple", "1": "moderate", "2": "complex", "3": "deep" },
          confidence: 0.6,
        },
      },
    });

    const questions: Record<string, DecisionQuestionSpec> = {
      needs_search: {
        type: "noul",
        instructions: "Does this query need live web data?",
        criteria: {
          true_description: "Needs live or recent information",
          false_description: "Self-contained knowledge",
        },
      },
      tier: {
        type: "choice",
        instructions: "Select task tier",
        criteria: { fast: "Simple task", coding: "Software engineering" },
      },
      complexity: {
        type: "score",
        instructions: "Score complexity",
        criteria: ["simple", "moderate", "complex", "deep"],
      },
    };

    const result = await evaluateDecisions({
      input: "Refactor this TypeScript generic parser",
      questions,
    });

    expect(result).not.toBeNull();
    expect(result?.model).toBe("gemini-decision-1");
    expect(result?.latencyMs).toBeGreaterThanOrEqual(0);
    expect(getNoulAnswer(result!.answers, "needs_search")).toEqual({
      type: "noul",
      noul: 0.88,
      confidence: 0.88,
    });
    expect(getChoiceAnswer(result!.answers, "tier")?.choice).toBe("coding");
    expect(getScoreAnswer(result!.answers, "complexity")?.score).toBe(2.4);

    expect(mockDecisionsCreate).toHaveBeenCalledTimes(1);
    const [params, requestOpts] = mockDecisionsCreate.mock.calls[0];
    expect(params).toEqual({
      model: "gemini-decision-1",
      input: "Refactor this TypeScript generic parser",
      questions,
      api_version: "v1beta",
    });
    // NP-04: verify upstream schema keys strictly
    expect("true" in (params.questions.needs_search.criteria ?? {})).toBe(false);
    expect("false" in (params.questions.needs_search.criteria ?? {})).toBe(false);
    expect(Array.isArray(params.questions.complexity.criteria)).toBe(true);
    expect("levels" in params.questions.complexity).toBe(false);

    expect(requestOpts).toMatchObject({
      timeout: 1800,
      maxRetries: 0,
    });
    expect(requestOpts.fetchOptions?.signal).toBeInstanceOf(AbortSignal);
  });

  it("TC-DEC-02: respects DECISIONS_API_ENABLED kill-switch ('0' and 'false') without calling SDK", async () => {
    vi.stubEnv("DECISIONS_API_ENABLED", "0");
    expect(isDecisionsApiEnabled()).toBe(false);

    const resZero = await evaluateDecisions({
      input: "Hello",
      questions: { q: { type: "noul", instructions: "Test?" } },
    });
    expect(resZero).toBeNull();

    vi.stubEnv("DECISIONS_API_ENABLED", "false");
    expect(isDecisionsApiEnabled()).toBe(false);

    const resFalse = await evaluateDecisions({
      input: "Hello",
      questions: { q: { type: "noul", instructions: "Test?" } },
    });
    expect(resFalse).toBeNull();
    expect(mockGetGenAIClient).not.toHaveBeenCalled();
    expect(mockDecisionsCreate).not.toHaveBeenCalled();
  });

  it("TC-DEC-03: catches missing API key error safely without leaking env var names", async () => {
    mockGetGenAIClient.mockImplementationOnce(() => {
      throw new Error("AI service configuration is missing");
    });

    const result = await evaluateDecisions({
      input: "Check",
      questions: { q: { type: "noul", instructions: "Is valid?" } },
    });

    expect(result).toBeNull();
    expect(mockWarn).toHaveBeenCalledTimes(1);
    const warnMsg = String(mockWarn.mock.calls[0][0]);
    expect(warnMsg).toContain("AI service configuration is missing");
    expect(warnMsg).not.toContain("GEMINI_API_KEY");
    expect(warnMsg).not.toContain("GOOGLE_API_KEY");
  });

  it("TC-DEC-04 + NP-05: aborts hanging SDK call via AbortSignal.timeout(timeoutMs) without setTimeout and cleans up listener", async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
    const removeListenerSpy = vi.spyOn(AbortSignal.prototype, "removeEventListener");
    let capturedSignal: AbortSignal | undefined;

    mockDecisionsCreate.mockImplementationOnce(
      (_params: unknown, opts?: { fetchOptions?: { signal?: AbortSignal } }) => {
        capturedSignal = opts?.fetchOptions?.signal;
        return new Promise(() => {});
      }
    );

    const result = await evaluateDecisions({
      input: "Slow prompt",
      questions: { q: { type: "noul", instructions: "Slow?" } },
      timeoutMs: 500,
    });

    expect(result).toBeNull();
    expect(timeoutSpy).toHaveBeenCalledWith(500);
    expect(capturedSignal?.aborted).toBe(true);
    expect((capturedSignal?.reason as Error | undefined)?.name).toBe("TimeoutError");
    expect(setTimeoutSpy).toHaveBeenCalledTimes(0);
    expect(removeListenerSpy).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("NP-05b: aborts cleanly when caller AbortSignal fires before timeout without setTimeout and cleans up listener", async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
    const removeListenerSpy = vi.spyOn(AbortSignal.prototype, "removeEventListener");
    const callerAc = new AbortController();
    let capturedSignal: AbortSignal | undefined;

    mockDecisionsCreate.mockImplementationOnce(
      (_params: unknown, opts?: { fetchOptions?: { signal?: AbortSignal } }) => {
        capturedSignal = opts?.fetchOptions?.signal;
        return new Promise(() => {});
      }
    );

    const startedAt = Date.now();
    const pending = evaluateDecisions({
      input: "Aborted by caller",
      questions: { q: { type: "noul", instructions: "Test?" } },
      timeoutMs: 3000,
      signal: callerAc.signal,
    });

    callerAc.abort();
    const result = await pending;

    expect(result).toBeNull();
    expect(Date.now() - startedAt).toBeLessThan(150);
    expect(capturedSignal?.aborted).toBe(true);
    expect(setTimeoutSpy).toHaveBeenCalledTimes(0);
    expect(removeListenerSpy).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("TC-DEC-05: fails open on 429/503/non-Error rejections with single attempt and warning log", async () => {
    mockDecisionsCreate.mockRejectedValueOnce(new Error("429 RESOURCE_EXHAUSTED"));
    const res1 = await evaluateDecisions({
      input: "Rate limited",
      questions: { q: { type: "noul", instructions: "Test?" } },
    });
    expect(res1).toBeNull();

    mockDecisionsCreate.mockRejectedValueOnce("raw string failure");
    const res2 = await evaluateDecisions({
      input: "Non-error rejection",
      questions: { q: { type: "noul", instructions: "Test?" } },
    });
    expect(res2).toBeNull();

    expect(mockDecisionsCreate).toHaveBeenCalledTimes(2);
    expect(mockWarn).toHaveBeenCalledTimes(2);
  });

  it("clamps DECISIONS_TIMEOUT_MS into [500, 5000] and falls back to 1800 on invalid input", () => {
    expect(getDecisionsTimeoutMs()).toBe(1800);
    vi.stubEnv("DECISIONS_TIMEOUT_MS", "200");
    expect(getDecisionsTimeoutMs()).toBe(500);
    vi.stubEnv("DECISIONS_TIMEOUT_MS", "99999");
    expect(getDecisionsTimeoutMs()).toBe(5000);
    vi.stubEnv("DECISIONS_TIMEOUT_MS", "not-a-number");
    expect(getDecisionsTimeoutMs()).toBe(1800);
  });

  it("uses createGenAIClient(apiKey) when BYOK apiKey is provided and redacts AIza secrets in warning logs", async () => {
    mockDecisionsCreate.mockResolvedValueOnce({
      answers: {
        ok: { type: "noul", noul: 0.9, confidence: 0.9 },
      },
    });

    const okRes = await evaluateDecisions({
      input: "Check chapter",
      questions: { ok: { type: "noul", instructions: "Valid?" } },
      apiKey: "  AIzaSyByokTestKey1234567890abcd  ",
    });
    expect(okRes).not.toBeNull();
    expect(mockCreateGenAIClient).toHaveBeenCalledWith("AIzaSyByokTestKey1234567890abcd");
    expect(mockGetGenAIClient).not.toHaveBeenCalled();

    mockDecisionsCreate.mockRejectedValueOnce(
      new Error("Upstream rejected AIzaSySecretLeak1234567890")
    );
    const failRes = await evaluateDecisions({
      input: "Check chapter",
      questions: { ok: { type: "noul", instructions: "Valid?" } },
      apiKey: "AIzaSySecretLeak1234567890",
    });
    expect(failRes).toBeNull();
    const warnMsg = String(mockWarn.mock.calls[0]?.[0] ?? "");
    expect(warnMsg).not.toContain("AIzaSySecretLeak1234567890");
    expect(warnMsg).toContain("[REDACTED_API_KEY]");
  });
});
