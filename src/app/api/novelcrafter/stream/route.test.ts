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
  runNovelcrafterStreamMock: vi.fn(),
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

vi.mock("@/lib/features/novelcrafter/storyPersistence.server", () => ({
  verifyNovelcrafterConversationOwnership: hoisted.verifyOwnershipMock,
}));

vi.mock("@/lib/features/byok/byokVault.server", () => ({
  resolveUserByokKey: hoisted.resolveUserByokKeyMock,
}));

vi.mock("@/lib/features/novelcrafter/novelcrafterStreamRunner.server", () => ({
  runNovelcrafterStream: hoisted.runNovelcrafterStreamMock,
}));

import { resetLocalInFlightQuotaForTests } from "@/lib/features/novelcrafter/streamQuotaGuard.server";
import {
  AccessPendingError,
  ForbiddenError,
  UnauthorizedError,
  UserBlockedError,
} from "@/lib/utils/errors";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { maxDuration, POST } from "./route";

const VALID_CONVO_ID = "123e4567-e89b-12d3-a456-426614174000";

const DEFAULT_USER_LIMITS = {
  userId: "writer@vikini.net",
  email: "writer@vikini.net",
  rank: "basic" as const,
  daily_message_limit: 100,
  max_file_size_mb: 10,
  features: { web_search: true, unlimited_gems: true },
  allowed_models: ["gemini-2.5-flash"],
};

function buildValidPayload(overrides: Record<string, unknown> = {}) {
  const defaultState = createDefaultStoryState();
  return {
    conversationId: VALID_CONVO_ID,
    model: "gemini-2.5-flash",
    feature: "write",
    routing: defaultState.routing,
    storyBible: defaultState.storyBible,
    chapterTitle: "Chapter 1",
    chapterScenes: "Beat 1",
    chapterProse: "Once upon a time...",
    ...overrides,
  };
}

describe("POST /api/novelcrafter/stream integration tests (TC-07)", () => {
  beforeEach(() => {
    resetLocalInFlightQuotaForTests();
    hoisted.requireApprovedUserMock.mockReset();
    hoisted.consumeRateLimitMock.mockReset();
    hoisted.getUserLimitsMock.mockReset();
    hoisted.tryConsumeDailyMessageQuotaMock.mockReset();
    hoisted.releaseQuotaMock.mockReset();
    hoisted.releaseQuotaMock.mockResolvedValue(undefined);
    hoisted.assertModelAllowedForUserMock.mockReset();
    hoisted.verifyOwnershipMock.mockReset();
    hoisted.resolveUserByokKeyMock.mockReset();
    hoisted.resolveUserByokKeyMock.mockResolvedValue(null);
    hoisted.runNovelcrafterStreamMock.mockReset();

    hoisted.requireApprovedUserMock.mockResolvedValue({
      userId: "writer@vikini.net",
      rank: "basic",
    });
    hoisted.getUserLimitsMock.mockResolvedValue(DEFAULT_USER_LIMITS);
    hoisted.tryConsumeDailyMessageQuotaMock.mockResolvedValue({
      allowed: true,
      count: 3,
      limit: 100,
      remaining: 97,
      rank: "basic",
      release: hoisted.releaseQuotaMock,
    });
    hoisted.consumeRateLimitMock.mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 0,
    });
    hoisted.assertModelAllowedForUserMock.mockResolvedValue(undefined);
    hoisted.verifyOwnershipMock.mockResolvedValue({
      id: VALID_CONVO_ID,
      userId: "writer@vikini.net",
      model: "vikini-novelcrafter",
    });
    hoisted.runNovelcrafterStreamMock.mockImplementation(
      (opts: { onFirstModelOutput?: () => void; onStreamComplete?: () => Promise<void> | void }) =>
        new ReadableStream({
          start(controller) {
            opts.onFirstModelOutput?.();
            controller.enqueue(new TextEncoder().encode("event: done\ndata: {}\n\n"));
            controller.close();
            void opts.onStreamComplete?.();
          },
        })
    );
  });

  it("exports maxDuration = 600 for long Blueprint/Outline streams (TC-D3-03)", () => {
    expect(maxDuration).toBe(600);
  });

  it("returns 401 UNAUTHORIZED when user is not logged in", async () => {
    hoisted.requireApprovedUserMock.mockRejectedValueOnce(
      new UnauthorizedError("Authentication required")
    );
    const req = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload()),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("TC-P1-01 / NP-01: rejects blocked/pending user with 3 MiB body before rate limit or body size guard", async () => {
    hoisted.requireApprovedUserMock.mockRejectedValueOnce(new UserBlockedError());
    const reqBlocked = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: "x".repeat(3 * 1024 * 1024),
    });
    const resBlocked = await POST(reqBlocked);
    expect(resBlocked.status).toBe(403);
    expect((await resBlocked.json()).error.code).toBe("USER_BLOCKED");
    expect(resBlocked.headers.get("Cache-Control")).toBe("no-store");

    hoisted.requireApprovedUserMock.mockRejectedValueOnce(new AccessPendingError());
    const reqPending = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload()),
    });
    const resPending = await POST(reqPending);
    expect(resPending.status).toBe(403);
    expect((await resPending.json()).error.code).toBe("ACCESS_PENDING");
    expect(hoisted.consumeRateLimitMock).not.toHaveBeenCalled();
    expect(hoisted.runNovelcrafterStreamMock).not.toHaveBeenCalled();
  });

  it("returns 403 ACCESS_PENDING when user rank is not_whitelisted", async () => {
    hoisted.tryConsumeDailyMessageQuotaMock.mockResolvedValueOnce({
      allowed: false,
      count: 0,
      limit: 0,
      remaining: 0,
      rank: "not_whitelisted",
    });
    const req = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload()),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe("ACCESS_PENDING");
  });

  it("returns 429 DAILY_LIMIT_EXCEEDED when daily quota is exhausted", async () => {
    hoisted.tryConsumeDailyMessageQuotaMock.mockResolvedValueOnce({
      allowed: false,
      count: 20,
      limit: 20,
      remaining: 0,
      rank: "basic",
    });
    const req = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload()),
    });
    const res = await POST(req);
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error.code).toBe("DAILY_LIMIT_EXCEEDED");
  });

  it("returns 400 VALIDATION_ERROR when feature='rewrite' is missing selectedText or model is vikini-novelcrafter", async () => {
    const reqMissingSelection = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload({ feature: "rewrite", selectedText: "   " })),
    });
    const res1 = await POST(reqMissingSelection);
    expect(res1.status).toBe(400);

    const reqPseudoModel = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload({ model: "vikini-novelcrafter" })),
    });
    const res2 = await POST(reqPseudoModel);
    expect(res2.status).toBe(400);

    const reqEmptyFeedback = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(
        buildValidPayload({ feature: "feedback", chapterProse: "   ", selectedText: "" })
      ),
    });
    const res3 = await POST(reqEmptyFeedback);
    expect(res3.status).toBe(400);
    const body3 = await res3.json();
    expect(body3.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 403 FORBIDDEN when basic user requests a Pro model", async () => {
    hoisted.assertModelAllowedForUserMock.mockRejectedValueOnce(
      new ForbiddenError("Model not allowed for rank basic")
    );
    const req = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload({ model: "claude-sonnet-4.5" })),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it("TC-P1-03: loads getUserLimits once and forwards preloadedLimits to both assertModelAllowedForUser and tryConsumeDailyMessageQuota", async () => {
    const req = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload()),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(hoisted.getUserLimitsMock).toHaveBeenCalledTimes(1);
    expect(hoisted.assertModelAllowedForUserMock).toHaveBeenCalledWith(
      "writer@vikini.net",
      "gemini-2.5-flash",
      DEFAULT_USER_LIMITS
    );
    expect(hoisted.tryConsumeDailyMessageQuotaMock).toHaveBeenCalledWith(
      "writer@vikini.net",
      DEFAULT_USER_LIMITS
    );
  });

  it("streams text/event-stream and keeps reserved quota on first model output", async () => {
    const req = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload()),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/event-stream");
    expect(hoisted.tryConsumeDailyMessageQuotaMock).toHaveBeenCalledTimes(1);
    expect(hoisted.releaseQuotaMock).not.toHaveBeenCalled();
  });

  it("refunds reserved quota if stream fails before first model output (NC-06 / Q2)", async () => {
    hoisted.runNovelcrafterStreamMock.mockImplementationOnce(
      (opts: { onStreamComplete?: () => Promise<void> | void }) =>
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              new TextEncoder().encode('event: error\ndata: {"message":"Upstream 500"}\n\n')
            );
            controller.close();
            void opts.onStreamComplete?.();
          },
        })
    );

    const req = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload()),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(hoisted.releaseQuotaMock).toHaveBeenCalledTimes(1);
  });

  it("TC-B5-10 & TC-B5-11: enforces Strata admission before starting stream or consuming quota when model is strata-local", async () => {
    vi.stubEnv("STRATA_ENABLED", "false");
    const disabledReq = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload({ model: "strata-local" })),
    });
    const disabledRes = await POST(disabledReq);
    expect(disabledRes.status).toBe(503);
    const disabledBody = await disabledRes.json();
    expect(disabledBody.error.code).toBe("LOCAL_LLM_DISABLED");
    expect(hoisted.runNovelcrafterStreamMock).not.toHaveBeenCalled();
    expect(hoisted.tryConsumeDailyMessageQuotaMock).not.toHaveBeenCalled();

    vi.stubEnv("STRATA_ENABLED", "true");
    const enabledReq = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(buildValidPayload({ model: "strata-local" })),
    });
    const enabledRes = await POST(enabledReq);
    expect(enabledRes.status).toBe(200);
    expect(hoisted.runNovelcrafterStreamMock).toHaveBeenCalledTimes(1);
    vi.unstubAllEnvs();
  });

  it("WL-06 & RT-01..RT-03: returns 400 VALIDATION_ERROR for out-of-range writeLengthWords, invalid or duplicate contextNodes, or oversized promptDirectiveOverride without starting stream", async () => {
    const invalidPayloads = [
      buildValidPayload({ writeLengthWords: 4001 }),
      buildValidPayload({ writeLengthWords: 49 }),
      buildValidPayload({ contextNodes: ["bogus_node"] }),
      buildValidPayload({ contextNodes: ["synopsis", "synopsis"] }),
      buildValidPayload({ promptDirectiveOverride: "x".repeat(4001) }),
    ];

    for (const payload of invalidPayloads) {
      const req = new NextRequest("http://localhost/api/novelcrafter/stream", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error.code).toBe("VALIDATION_ERROR");
    }

    expect(hoisted.runNovelcrafterStreamMock).not.toHaveBeenCalled();
    expect(hoisted.tryConsumeDailyMessageQuotaMock).not.toHaveBeenCalled();
  });

  it("cross_chapter feedback returns 200 consuming 1 daily quota with >=2 summaries even when chapterProse is empty, and 400 when <2", async () => {
    const reqInvalid = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(
        buildValidPayload({
          feature: "feedback",
          feedbackMode: "cross_chapter",
          chapterProse: "",
          crossChapterSummaries: [
            { chapterId: "ch-1", chapterIndex: 1, title: "Ch 1", summary: "Only one" },
          ],
        })
      ),
    });
    const resInvalid = await POST(reqInvalid);
    expect(resInvalid.status).toBe(400);
    expect((await resInvalid.json()).error.code).toBe("VALIDATION_ERROR");

    const reqValid = new NextRequest("http://localhost/api/novelcrafter/stream", {
      method: "POST",
      body: JSON.stringify(
        buildValidPayload({
          feature: "feedback",
          feedbackMode: "cross_chapter",
          chapterProse: "",
          crossChapterSummaries: [
            { chapterId: "ch-1", chapterIndex: 1, title: "Ch 1", summary: "Summary one" },
            { chapterId: "ch-2", chapterIndex: 2, title: "Ch 2", summary: "Summary two" },
          ],
        })
      ),
    });
    const resValid = await POST(reqValid);
    expect(resValid.status).toBe(200);
    expect(hoisted.tryConsumeDailyMessageQuotaMock).toHaveBeenCalledTimes(1);
    expect(hoisted.releaseQuotaMock).not.toHaveBeenCalled();
  });

  it("Phase 8B BYOK: bypasses daily quota ONLY for Gemini with valid BYOK key, fails closed on BYOK_VAULT_CORRUPTED, and redacts secrets", async () => {
    // 1. Gemini + valid BYOK key -> bypasses daily quota & passes geminiApiKey
    hoisted.resolveUserByokKeyMock.mockResolvedValueOnce("AIzaSyByokValidKey1234567890");
    hoisted.tryConsumeDailyMessageQuotaMock.mockResolvedValueOnce({
      allowed: false,
      count: 100,
      limit: 100,
      remaining: 0,
      rank: "basic",
    });
    const byokRes = await POST(
      new NextRequest("http://localhost/api/novelcrafter/stream", {
        method: "POST",
        body: JSON.stringify(buildValidPayload({ model: "gemini-4-hydrogen" })),
      })
    );
    expect(byokRes.status).toBe(200);
    expect(hoisted.resolveUserByokKeyMock).toHaveBeenCalledWith("writer@vikini.net");
    expect(hoisted.tryConsumeDailyMessageQuotaMock).not.toHaveBeenCalled();
    expect(hoisted.runNovelcrafterStreamMock).toHaveBeenCalledWith(
      expect.objectContaining({ geminiApiKey: "AIzaSyByokValidKey1234567890" })
    );

    // 2. Non-Gemini (Claude) -> never calls resolveUserByokKey, always enforces daily quota
    hoisted.resolveUserByokKeyMock.mockClear();
    hoisted.tryConsumeDailyMessageQuotaMock.mockResolvedValueOnce({
      allowed: false,
      count: 100,
      limit: 100,
      remaining: 0,
      rank: "basic",
    });
    const claudeRes = await POST(
      new NextRequest("http://localhost/api/novelcrafter/stream", {
        method: "POST",
        body: JSON.stringify(buildValidPayload({ model: "claude-sonnet-5-5" })),
      })
    );
    expect(claudeRes.status).toBe(429);
    expect(hoisted.resolveUserByokKeyMock).not.toHaveBeenCalled();

    // 3. Corrupted BYOK vault -> fail-closed 500 BYOK_VAULT_CORRUPTED, zero LLM call
    const { AppError } = await import("@/lib/utils/errors");
    hoisted.runNovelcrafterStreamMock.mockClear();
    hoisted.resolveUserByokKeyMock.mockRejectedValueOnce(
      new AppError("Vault corrupted for AIzaSySecretLeak1234567890", 500, "BYOK_VAULT_CORRUPTED")
    );
    const corruptRes = await POST(
      new NextRequest("http://localhost/api/novelcrafter/stream", {
        method: "POST",
        body: JSON.stringify(buildValidPayload({ model: "gemini-4-neon" })),
      })
    );
    expect(corruptRes.status).toBe(500);
    const corruptJson = await corruptRes.json();
    expect(corruptJson.error.code).toBe("BYOK_VAULT_CORRUPTED");
    expect(corruptJson.error.message).not.toContain("AIzaSySecretLeak1234567890");
    expect(hoisted.runNovelcrafterStreamMock).not.toHaveBeenCalled();
  });
});
