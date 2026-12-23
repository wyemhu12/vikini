import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  AccessPendingError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
  UserBlockedError,
} from "@/lib/utils/errors";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";

const {
  mockRequireApprovedUser,
  mockConsumeRateLimit,
  mockVerifyOwnership,
  mockResolveUserByokKey,
  mockRunChapterQuickCheck,
  mockGetUserLimits,
  mockAssertModelAllowedForUser,
  mockGetStrataAdmission,
} = vi.hoisted(() => ({
  mockRequireApprovedUser: vi.fn(),
  mockConsumeRateLimit: vi.fn(),
  mockVerifyOwnership: vi.fn(),
  mockResolveUserByokKey: vi.fn(),
  mockRunChapterQuickCheck: vi.fn(),
  mockGetUserLimits: vi.fn(),
  mockAssertModelAllowedForUser: vi.fn(),
  mockGetStrataAdmission: vi.fn(),
}));

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: () => mockRequireApprovedUser(),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

vi.mock("@/lib/core/limits", () => ({
  getUserLimits: (...args: unknown[]) => mockGetUserLimits(...args),
  assertModelAllowedForUser: (...args: unknown[]) => mockAssertModelAllowedForUser(...args),
}));

vi.mock("@/lib/core/strataQueue", () => ({
  getStrataAdmission: (...args: unknown[]) => mockGetStrataAdmission(...args),
}));

vi.mock("@/lib/features/novelcrafter/storyPersistence.server", () => ({
  verifyNovelcrafterConversationOwnership: (...args: unknown[]) => mockVerifyOwnership(...args),
}));

vi.mock("@/lib/features/byok/byokVault.server", () => ({
  resolveUserByokKey: (...args: unknown[]) => mockResolveUserByokKey(...args),
}));

vi.mock("@/lib/features/novelcrafter/quickCheck.server", () => ({
  runChapterQuickCheck: (...args: unknown[]) => mockRunChapterQuickCheck(...args),
}));

import { POST } from "./route";

const VALID_STORY_ID = "550e8400-e29b-41d4-a716-446655440000";

function makeReq(body: unknown): NextRequest {
  return new NextRequest("http://localhost:3000/api/novelcrafter/quick-check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    conversationId: VALID_STORY_ID,
    chapterId: "ch-1",
    chapterTitle: "Chapter 1",
    chapterContent: "Linh stepped onto the quiet pier as the fog rolled over the harbor lights.",
    storyBible: createDefaultStoryState().storyBible,
    ...overrides,
  };
}

describe("POST /api/novelcrafter/quick-check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireApprovedUser.mockResolvedValue({ userId: "writer@example.com", rank: "pro" });
    mockConsumeRateLimit.mockResolvedValue({ allowed: true });
    mockVerifyOwnership.mockResolvedValue(undefined);
    mockResolveUserByokKey.mockResolvedValue(null);
    mockGetUserLimits.mockResolvedValue({ rank: "pro" });
    mockAssertModelAllowedForUser.mockResolvedValue(undefined);
    mockGetStrataAdmission.mockReturnValue({ ok: true });
    mockRunChapterQuickCheck.mockResolvedValue({
      overallReadiness: "ready",
      hasStoryBible: true,
      latencyMs: 195,
      evaluatedAt: 1700000000000,
      model: "gemini-decision-1",
      evaluationMode: "decisions",
      checks: {
        codexConsistency: { type: "noul", probability: 0.9, confidence: 0.9 },
        povConsistency: { type: "noul", probability: 0.88, confidence: 0.88 },
        settingContinuity: { type: "noul", probability: 0.91, confidence: 0.91 },
        pacingTension: { type: "score", score: 2.5, maxScore: 3, confidence: 0.8 },
        dialogueClarity: { type: "score", score: 2.4, maxScore: 3, confidence: 0.8 },
        editReadiness: { type: "score", score: 2.6, maxScore: 3, confidence: 0.85 },
      },
    });
  });

  it("TC-NC-03: returns 200 with structured quick-check data for approved story owner", async () => {
    const res = await POST(makeReq(validPayload()));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.overallReadiness).toBe("ready");
    expect(mockConsumeRateLimit).toHaveBeenCalledWith(
      "novelcrafter-quick-check:writer@example.com"
    );
    expect(mockVerifyOwnership).toHaveBeenCalledWith("writer@example.com", VALID_STORY_ID);
  });

  it("NP-06a..d: enforces 3-tier DB auth gate (401, 403 USER_BLOCKED, 403 ACCESS_PENDING, 503 DB error)", async () => {
    mockRequireApprovedUser.mockRejectedValueOnce(new UnauthorizedError());
    expect((await POST(makeReq(validPayload()))).status).toBe(401);

    mockRequireApprovedUser.mockRejectedValueOnce(new UserBlockedError());
    const blockedRes = await POST(makeReq(validPayload()));
    expect(blockedRes.status).toBe(403);
    expect((await blockedRes.json()).error.code).toBe("USER_BLOCKED");

    mockRequireApprovedUser.mockRejectedValueOnce(new AccessPendingError());
    const pendingRes = await POST(makeReq(validPayload()));
    expect(pendingRes.status).toBe(403);
    expect((await pendingRes.json()).error.code).toBe("ACCESS_PENDING");

    mockRequireApprovedUser.mockRejectedValueOnce(new ServiceUnavailableError("Profile DB down"));
    expect((await POST(makeReq(validPayload()))).status).toBe(503);

    expect(mockVerifyOwnership).not.toHaveBeenCalled();
    expect(mockRunChapterQuickCheck).not.toHaveBeenCalled();
  });

  it("NP-09: returns 429 with Retry-After header when rate-limited", async () => {
    mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 });

    const res = await POST(makeReq(validPayload()));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
    expect(mockRunChapterQuickCheck).not.toHaveBeenCalled();
  });

  it("NP-08: returns 413 for >2 MiB body and 400 for short prose or invalid JSON", async () => {
    const hugeBody = "x".repeat(2 * 1024 * 1024 + 10);
    expect((await POST(makeReq(hugeBody))).status).toBe(413);

    expect((await POST(makeReq("{not-json"))).status).toBe(400);
    expect((await POST(makeReq(validPayload({ chapterContent: "Too short" })))).status).toBe(400);
    expect(mockRunChapterQuickCheck).not.toHaveBeenCalled();
  });

  it("NP-07: returns 404 on cross-user IDOR ownership failure without calling Decisions API", async () => {
    mockVerifyOwnership.mockRejectedValueOnce(new NotFoundError("Story conversation"));

    const res = await POST(makeReq(validPayload()));
    expect(res.status).toBe(404);
    expect(mockRunChapterQuickCheck).not.toHaveBeenCalled();
  });

  it("NP-10: returns 503 SERVICE_UNAVAILABLE when Decisions API fails open with null", async () => {
    mockRunChapterQuickCheck.mockResolvedValueOnce(null);

    const res = await POST(makeReq(validPayload()));
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
  });

  it("TC-QC-01..03: trims model, normalizes aliases, enforces model access & Strata admission (503/429), and never touches daily quota", async () => {
    // Trimmed gemini-decision-1 takes decisions branch without getUserLimits
    const trimmedRes = await POST(makeReq(validPayload({ model: "  gemini-decision-1  " })));
    expect(trimmedRes.status).toBe(200);
    expect(mockGetUserLimits).not.toHaveBeenCalled();

    // Whitespace-only or virtual studio model -> 400
    expect((await POST(makeReq(validPayload({ model: "   " })))).status).toBe(400);
    expect((await POST(makeReq(validPayload({ model: "vikini-novelcrafter" })))).status).toBe(400);

    // Valid LLM model enforces access check and passes normalized ID
    mockRunChapterQuickCheck.mockResolvedValueOnce({
      overallReadiness: "ready",
      hasStoryBible: true,
      latencyMs: 1200,
      evaluatedAt: 1700000000000,
      model: "gemini-4-hydrogen",
      evaluationMode: "llm",
      checks: {
        codexConsistency: { type: "noul", probability: 0.9, confidence: 0.9 },
        povConsistency: { type: "noul", probability: 0.88, confidence: 0.88 },
        settingContinuity: { type: "noul", probability: 0.91, confidence: 0.91 },
        pacingTension: { type: "score", score: 2.5, maxScore: 3, confidence: 0.8 },
        dialogueClarity: { type: "score", score: 2.4, maxScore: 3, confidence: 0.8 },
        editReadiness: { type: "score", score: 2.6, maxScore: 3, confidence: 0.85 },
      },
    });
    const llmRes = await POST(makeReq(validPayload({ model: "gemini-4-hydrogen" })));
    expect(llmRes.status).toBe(200);
    expect(mockGetUserLimits).toHaveBeenCalledWith("writer@example.com");
    expect(mockAssertModelAllowedForUser).toHaveBeenCalledWith(
      "writer@example.com",
      "gemini-4-hydrogen",
      { rank: "pro" }
    );

    // Strata admission: 503 LOCAL_LLM_DISABLED and 429 LOCAL_LLM_BUSY
    mockGetStrataAdmission.mockReturnValueOnce({
      ok: false,
      status: 503,
      code: "LOCAL_LLM_DISABLED",
      message: "Local LLM (Strata) is disabled",
    });
    const disabledRes = await POST(makeReq(validPayload({ model: "strata-local" })));
    expect(disabledRes.status).toBe(503);
    expect((await disabledRes.json()).error.code).toBe("LOCAL_LLM_DISABLED");

    mockGetStrataAdmission.mockReturnValueOnce({
      ok: false,
      status: 429,
      code: "LOCAL_LLM_BUSY",
      message: "Local model queue is full",
    });
    const busyRes = await POST(makeReq(validPayload({ model: "strata-local" })));
    expect(busyRes.status).toBe(429);
    expect((await busyRes.json()).error.code).toBe("LOCAL_LLM_BUSY");
  });

  it("Phase 8B BYOK: resolves BYOK for decisions and Gemini LLM modes, skips vault for strata-local, and fails closed on corruption", async () => {
    mockResolveUserByokKey.mockResolvedValueOnce("AIzaSyQcByok1234567890");
    expect((await POST(makeReq(validPayload()))).status).toBe(200);
    expect(mockRunChapterQuickCheck).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gemini-decision-1",
        geminiApiKey: "AIzaSyQcByok1234567890",
      })
    );

    mockResolveUserByokKey.mockClear();
    expect((await POST(makeReq(validPayload({ model: "strata-local" })))).status).toBe(200);
    expect(mockResolveUserByokKey).not.toHaveBeenCalled();

    const { AppError } = await import("@/lib/utils/errors");
    mockRunChapterQuickCheck.mockClear();
    mockResolveUserByokKey.mockRejectedValueOnce(
      new AppError("Corrupt AIzaSyQcLeak12345", 500, "BYOK_VAULT_CORRUPTED")
    );
    const corruptRes = await POST(makeReq(validPayload({ model: "gemini-4-hydrogen" })));
    expect(corruptRes.status).toBe(500);
    const json = await corruptRes.json();
    expect(json.error.code).toBe("BYOK_VAULT_CORRUPTED");
    expect(json.error.message).not.toContain("AIzaSyQcLeak12345");
    expect(mockRunChapterQuickCheck).not.toHaveBeenCalled();
  });
});
