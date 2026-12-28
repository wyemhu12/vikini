import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  requireApprovedUserMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
  getUserLimitsMock: vi.fn(),
  tryConsumeDailyMessageQuotaMock: vi.fn(),
  releaseQuotaMock: vi.fn(),
  assertModelAllowedForUserMock: vi.fn(),
  verifyOwnershipMock: vi.fn(),
  resolveUserByokKeyMock: vi.fn(),
  getStrataAdmissionMock: vi.fn(),
  runCodexAutoExtractMock: vi.fn(),
}));

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: hoisted.requireApprovedUserMock,
}));
vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: hoisted.consumeRateLimitMock,
}));
vi.mock("@/lib/core/limits", () => ({
  getUserLimits: hoisted.getUserLimitsMock,
  tryConsumeDailyMessageQuota: hoisted.tryConsumeDailyMessageQuotaMock,
  assertModelAllowedForUser: hoisted.assertModelAllowedForUserMock,
}));
vi.mock("@/lib/core/redis.server", () => ({
  getSharedRedis: vi.fn().mockReturnValue(null),
}));
vi.mock("@/lib/core/strataQueue", () => ({
  getStrataAdmission: hoisted.getStrataAdmissionMock,
}));
vi.mock("@/lib/features/novelcrafter/storyPersistence.server", () => ({
  verifyNovelcrafterConversationOwnership: hoisted.verifyOwnershipMock,
}));
vi.mock("@/lib/features/byok/byokVault.server", () => ({
  resolveUserByokKey: hoisted.resolveUserByokKeyMock,
}));
vi.mock("@/lib/features/novelcrafter/codexExtract.server", () => ({
  runCodexAutoExtract: hoisted.runCodexAutoExtractMock,
}));

import { resetLocalInFlightQuotaForTests } from "@/lib/features/novelcrafter/streamQuotaGuard.server";
import { AppError, ForbiddenError, NotFoundError, UnauthorizedError } from "@/lib/utils/errors";
import { maxDuration, POST } from "./route";

const VALID_CONVO_ID = "123e4567-e89b-12d3-a456-426614174000";

function makeReq(body: unknown) {
  return new NextRequest("http://localhost/api/novelcrafter/codex-extract", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("POST /api/novelcrafter/codex-extract (TC-04 & NP-4)", () => {
  beforeEach(() => {
    resetLocalInFlightQuotaForTests();
    vi.clearAllMocks();
    hoisted.requireApprovedUserMock.mockResolvedValue({
      userId: "writer@vikini.net",
      rank: "basic",
    });
    hoisted.consumeRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    hoisted.getUserLimitsMock.mockResolvedValue({
      userId: "writer@vikini.net",
      daily_message_limit: 100,
      allowed_models: ["gemini-2.5-flash"],
    });
    hoisted.releaseQuotaMock.mockResolvedValue(undefined);
    hoisted.tryConsumeDailyMessageQuotaMock.mockResolvedValue({
      allowed: true,
      count: 2,
      limit: 100,
      remaining: 98,
      rank: "basic",
      release: hoisted.releaseQuotaMock,
    });
    hoisted.assertModelAllowedForUserMock.mockResolvedValue(undefined);
    hoisted.verifyOwnershipMock.mockResolvedValue(undefined);
    hoisted.resolveUserByokKeyMock.mockResolvedValue(null);
    hoisted.getStrataAdmissionMock.mockReturnValue({ ok: true });
    hoisted.runCodexAutoExtractMock.mockResolvedValue({
      proposals: { newEntries: [], updates: [] },
      truncatedChaptersCount: 0,
      analyzedChars: 120,
      model: "gemini-2.5-flash",
      routedModel: "gemini-2.5-flash",
    });
  });

  const validBody = {
    conversationId: VALID_CONVO_ID,
    model: "gemini-2.5-flash",
    scope: "chapter",
    chapters: [{ id: "ch-1", title: "Ch 1", content: "Minh stepped into the lantern shop." }],
    existingEntries: [],
  };

  it("enforces maxDuration=180 and blocks 401, 429 rate-limit, 413 payload, 403 model, 404 ownership, 503 Strata", async () => {
    expect(maxDuration).toBe(180);

    hoisted.requireApprovedUserMock.mockRejectedValueOnce(new UnauthorizedError());
    expect((await POST(makeReq(validBody))).status).toBe(401);

    hoisted.consumeRateLimitMock.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 });
    expect((await POST(makeReq(validBody))).status).toBe(429);

    const huge = JSON.stringify({
      ...validBody,
      chapters: [{ id: "ch-1", title: "Ch 1", content: "A".repeat(2_100_000) }],
    });
    expect((await POST(makeReq(huge))).status).toBe(413);

    hoisted.assertModelAllowedForUserMock.mockRejectedValueOnce(new ForbiddenError("Model denied"));
    expect((await POST(makeReq(validBody))).status).toBe(403);

    hoisted.verifyOwnershipMock.mockRejectedValueOnce(new NotFoundError("Story"));
    expect((await POST(makeReq(validBody))).status).toBe(404);

    hoisted.getStrataAdmissionMock.mockReturnValueOnce({
      ok: false,
      status: 503,
      code: "STRATA_BUSY",
      message: "Local queue full",
    });
    expect((await POST(makeReq({ ...validBody, model: "strata-local" }))).status).toBe(503);
  });

  it("returns 504 CODEX_EXTRACT_TIMEOUT without charging daily quota on timeout", async () => {
    const { AppError } = await import("@/lib/utils/errors");
    hoisted.runCodexAutoExtractMock.mockRejectedValueOnce(
      new AppError("Codex extraction timed out after 150s.", 504, "CODEX_EXTRACT_TIMEOUT")
    );
    const res = await POST(makeReq(validBody));
    expect(res.status).toBe(504);
    const json = (await res.json()) as { success: boolean; error?: { code?: string } };
    expect(json.success).toBe(false);
    expect(json.error?.code).toBe("CODEX_EXTRACT_TIMEOUT");
    expect(hoisted.releaseQuotaMock).toHaveBeenCalledTimes(1);
  });

  it("releases quota reservation cleanly even when extraction throws", async () => {
    hoisted.runCodexAutoExtractMock.mockRejectedValueOnce(new Error("Upstream failure"));
    const res = await POST(makeReq(validBody));
    expect(res.status).toBe(500);

    // Subsequent valid request still succeeds because quota reservation did not leak
    const okRes = await POST(makeReq(validBody));
    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as { success: boolean; data: { analyzedChars: number } };
    expect(json.success).toBe(true);
    expect(json.data.analyzedChars).toBe(120);
  });

  it("TC-W2-07: does not charge quota when analyzedChars === 0 and returns HTTP 502 on invalid model JSON", async () => {
    hoisted.runCodexAutoExtractMock.mockResolvedValueOnce({
      proposals: { newEntries: [], updates: [] },
      truncatedChaptersCount: 0,
      analyzedChars: 0,
      model: "gemini-2.5-flash",
      routedModel: "gemini-2.5-flash",
    });
    const emptyRes = await POST(makeReq(validBody));
    expect(emptyRes.status).toBe(200);
    expect(hoisted.releaseQuotaMock).toHaveBeenCalledTimes(1);

    hoisted.runCodexAutoExtractMock.mockRejectedValueOnce(
      new AppError("Codex extraction returned invalid JSON", 502, "CODEX_EXTRACT_INVALID_JSON")
    );
    const badJsonRes = await POST(makeReq(validBody));
    expect(badJsonRes.status).toBe(502);
    const badBody = (await badJsonRes.json()) as { error?: { code?: string } };
    expect(badBody.error?.code).toBe("CODEX_EXTRACT_INVALID_JSON");
    expect(hoisted.releaseQuotaMock).toHaveBeenCalledTimes(2);
  });

  it("Phase 8B BYOK: skips quota for Gemini BYOK, enforces quota for non-Gemini, fails closed on BYOK_VAULT_CORRUPTED", async () => {
    hoisted.resolveUserByokKeyMock.mockResolvedValueOnce("AIzaSyExtractByok1234567890");
    const okRes = await POST(makeReq({ ...validBody, model: "gemini-4-hydrogen" }));
    expect(okRes.status).toBe(200);
    expect(hoisted.tryConsumeDailyMessageQuotaMock).not.toHaveBeenCalled();
    expect(hoisted.runCodexAutoExtractMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      { geminiApiKey: "AIzaSyExtractByok1234567890" }
    );

    hoisted.resolveUserByokKeyMock.mockClear();
    hoisted.tryConsumeDailyMessageQuotaMock.mockResolvedValueOnce({
      allowed: false,
      count: 100,
      limit: 100,
      remaining: 0,
      rank: "basic",
    });
    const nonGeminiRes = await POST(makeReq({ ...validBody, model: "openai/gpt-oss-120b" }));
    expect(nonGeminiRes.status).toBe(429);
    expect(hoisted.resolveUserByokKeyMock).not.toHaveBeenCalled();

    hoisted.runCodexAutoExtractMock.mockClear();
    hoisted.resolveUserByokKeyMock.mockRejectedValueOnce(
      new AppError("Corrupt AIzaSyExtractLeak12345", 500, "BYOK_VAULT_CORRUPTED")
    );
    const corruptRes = await POST(makeReq({ ...validBody, model: "gemini-4-neon" }));
    expect(corruptRes.status).toBe(500);
    const json = await corruptRes.json();
    expect(json.error.code).toBe("BYOK_VAULT_CORRUPTED");
    expect(json.error.message).not.toContain("AIzaSyExtractLeak12345");
    expect(hoisted.runCodexAutoExtractMock).not.toHaveBeenCalled();
  });
});
