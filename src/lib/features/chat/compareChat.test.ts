import { describe, it, expect } from "vitest";
import {
  buildUserPromptPayload,
  buildWinnerMessagePayload,
  canChooseCandidate,
  computeRemainingDailyQuota,
  createInitialCandidateState,
  pickDefaultCompareModelB,
  validateComparePair,
} from "./compareChat";

const ALLOWED = ["gemini-3.5-flash-lite", "gemini-4-hydrogen", "claude-haiku-5-5"];

describe("compareChat pure helpers", () => {
  it("picks preferred valid model B distinct from model A, otherwise falls back", () => {
    expect(pickDefaultCompareModelB("gemini-4-hydrogen", ALLOWED, "claude-haiku-5-5")).toBe(
      "claude-haiku-5-5"
    );
    expect(pickDefaultCompareModelB("gemini-4-hydrogen", ALLOWED, "gemini-4-hydrogen")).toBe(
      "gemini-3.5-flash-lite"
    );
    expect(pickDefaultCompareModelB("gemini-4-hydrogen", ["gemini-4-hydrogen"], null)).toBeNull();
  });

  it("validates compare pairs and blocks duplicate or virtual models", () => {
    expect(validateComparePair("gemini-4-hydrogen", "gemini-4-hydrogen")).toEqual({
      ok: false,
      reason: "duplicate_models",
    });
    expect(validateComparePair("image-studio", "gemini-4-hydrogen")).toEqual({
      ok: false,
      reason: "invalid_model_a",
    });
    expect(validateComparePair("gemini-4-hydrogen", "novelcrafter")).toEqual({
      ok: false,
      reason: "invalid_model_b",
    });
    expect(validateComparePair("gemini-3.5-flash-lite", "gemini-4-hydrogen")).toEqual({
      ok: true,
      modelA: "gemini-3.5-flash-lite",
      modelB: "gemini-4-hydrogen",
    });
  });

  it("checks canChooseCandidate correctly across statuses", () => {
    const base = createInitialCandidateState("a", "gemini-4-hydrogen", "cm-1", 100);
    expect(canChooseCandidate(base)).toBe(false);
    expect(canChooseCandidate({ ...base, content: "Hello" })).toBe(true);
    expect(canChooseCandidate({ ...base, reasoning: "Thinking..." })).toBe(true);
    expect(canChooseCandidate({ ...base, status: "error", content: "partial" })).toBe(false);
  });

  it("builds user prompt and winner message payloads with compare meta and signature caps", () => {
    const userPayload = buildUserPromptPayload({
      conversationId: "conv-1",
      content: "Hi",
      clientMessageId: "u-1",
      fileIds: ["f-1"],
    });
    expect(userPayload).toMatchObject({
      conversationId: "conv-1",
      role: "user",
      content: "Hi",
      clientMessageId: "u-1",
      fileIds: ["f-1"],
    });

    const winner = {
      ...createInitialCandidateState("a", "gemini-3.5-flash-lite", "cm-a", 0),
      status: "complete" as const,
      content: "Answer A",
      thoughtSignatures: Array.from({ length: 25 }, (_, i) => `sig-${i}`),
      latencyMs: 1200,
      usage: { totalTokenCount: 42 },
    };
    const partner = createInitialCandidateState("b", "gemini-4-hydrogen", "cm-b", 0);
    const payload = buildWinnerMessagePayload({ conversationId: "conv-1", winner, partner });
    const meta = payload.meta as Record<string, unknown>;
    expect(payload.role).toBe("assistant");
    expect((meta.thoughtSignatures as string[]).length).toBe(20);
    expect(meta.compare).toEqual({
      mode: "dual",
      partnerModel: "gemini-4-hydrogen",
      side: "a",
      latencyMs: 1200,
    });
    expect(meta.totalTokenCount).toBe(42);
  });

  it("computes remaining daily quota accurately including -1 unlimited", () => {
    const finite = {
      data: {
        currentUser: { rank: "pro", dailyMessagesUsed: 499 },
        ranks: [{ rank: "pro", dailyMessageLimit: 500 }],
      },
    };
    expect(computeRemainingDailyQuota(finite)).toBe(1);

    const unlimited = {
      data: {
        currentUser: { rank: "admin", dailyMessagesUsed: 999 },
        ranks: [{ rank: "admin", dailyMessageLimit: -1 }],
      },
    };
    expect(computeRemainingDailyQuota(unlimited)).toBeNull();
    expect(computeRemainingDailyQuota(null)).toBeNull();
  });
});
