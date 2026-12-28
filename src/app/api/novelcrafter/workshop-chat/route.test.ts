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
  runWorkshopChatStreamMock: vi.fn(),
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
vi.mock("@/lib/features/novelcrafter/workshopChat.server", () => ({
  runWorkshopChatStream: hoisted.runWorkshopChatStreamMock,
}));

import { resetLocalInFlightQuotaForTests } from "@/lib/features/novelcrafter/streamQuotaGuard.server";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/lib/utils/errors";
import { maxDuration, POST } from "./route";

const VALID_CONVO_ID = "123e4567-e89b-12d3-a456-426614174000";

function makeReq(body: unknown) {
  return new NextRequest("http://localhost/api/novelcrafter/workshop-chat", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("POST /api/novelcrafter/workshop-chat (TC-05 & NP-4)", () => {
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
    hoisted.runWorkshopChatStreamMock.mockImplementation(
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

  function buildValidPayload(overrides: Record<string, unknown> = {}) {
    const state = createDefaultStoryState("Chương 1");
    return {
      conversationId: VALID_CONVO_ID,
      model: "gemini-2.5-flash",
      routing: state.routing,
      messages: [{ role: "user", content: "Phân tích nhịp chương 1" }],
      storyBible: state.storyBible,
      activeChapterId: "ch-1",
      chapterIdsOrder: ["ch-1"],
      contextSelection: {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: [],
      },
      ...overrides,
    };
  }

  it("enforces maxDuration=300 and blocks auth, ownership, model, payload, and 6-codex limits", async () => {
    expect(maxDuration).toBe(300);

    hoisted.requireApprovedUserMock.mockRejectedValueOnce(new UnauthorizedError());
    expect((await POST(makeReq(buildValidPayload()))).status).toBe(401);

    hoisted.verifyOwnershipMock.mockRejectedValueOnce(new NotFoundError("Story"));
    expect((await POST(makeReq(buildValidPayload()))).status).toBe(404);

    hoisted.assertModelAllowedForUserMock.mockRejectedValueOnce(new ForbiddenError("Model denied"));
    expect((await POST(makeReq(buildValidPayload()))).status).toBe(403);

    const tooManyCodex = buildValidPayload({
      contextSelection: {
        includeCurrentChapter: true,
        includePreviousSummaries: false,
        includeFullOutline: false,
        selectedCodexIds: ["1", "2", "3", "4", "5", "6"],
      },
    });
    expect((await POST(makeReq(tooManyCodex))).status).toBe(400);

    const huge = JSON.stringify(buildValidPayload({ chapterProse: "X".repeat(2_100_000) }));
    expect((await POST(makeReq(huge))).status).toBe(413);
  });

  it("streams text/event-stream SSE response cleanly", async () => {
    const res = await POST(makeReq(buildValidPayload()));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/event-stream");
    const text = await res.text();
    expect(text).toContain("event: done");
  });

  it("Phase 8B BYOK: skips daily quota for Gemini BYOK, never bypasses non-Gemini, fails closed on corruption", async () => {
    hoisted.resolveUserByokKeyMock.mockResolvedValueOnce("AIzaSyWorkshopByok1234567890");
    const okRes = await POST(makeReq(buildValidPayload({ model: "gemini-4-hydrogen" })));
    expect(okRes.status).toBe(200);
    expect(hoisted.tryConsumeDailyMessageQuotaMock).not.toHaveBeenCalled();
    expect(hoisted.runWorkshopChatStreamMock).toHaveBeenCalledWith(
      expect.objectContaining({ geminiApiKey: "AIzaSyWorkshopByok1234567890" })
    );

    hoisted.resolveUserByokKeyMock.mockClear();
    hoisted.tryConsumeDailyMessageQuotaMock.mockResolvedValueOnce({
      allowed: false,
      count: 100,
      limit: 100,
      remaining: 0,
      rank: "basic",
    });
    const nonGeminiRes = await POST(makeReq(buildValidPayload({ model: "claude-sonnet-5-5" })));
    expect(nonGeminiRes.status).toBe(429);
    expect(hoisted.resolveUserByokKeyMock).not.toHaveBeenCalled();

    const { AppError } = await import("@/lib/utils/errors");
    hoisted.runWorkshopChatStreamMock.mockClear();
    hoisted.resolveUserByokKeyMock.mockRejectedValueOnce(
      new AppError("Corrupted AIzaSyWorkshopLeak12345", 500, "BYOK_VAULT_CORRUPTED")
    );
    const corruptRes = await POST(makeReq(buildValidPayload({ model: "gemini-4-neon" })));
    expect(corruptRes.status).toBe(500);
    const json = await corruptRes.json();
    expect(json.error.code).toBe("BYOK_VAULT_CORRUPTED");
    expect(json.error.message).not.toContain("AIzaSyWorkshopLeak12345");
    expect(hoisted.runWorkshopChatStreamMock).not.toHaveBeenCalled();
  });
});
