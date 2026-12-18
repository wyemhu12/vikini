import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import { ForbiddenError } from "@/lib/utils/errors";

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: vi.fn(),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: vi.fn(),
}));

vi.mock("@/lib/features/chat/conversations", () => ({
  assertConversationOwner: vi.fn(),
}));

vi.mock("@/lib/features/chat/messages", () => ({
  upsertMessage: vi.fn(),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }),
  },
}));

import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { assertConversationOwner } from "@/lib/features/chat/conversations";
import { upsertMessage } from "@/lib/features/chat/messages";

function makeReq(body: unknown) {
  return new NextRequest(new URL("/api/live/transcript", "http://localhost:3000"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/live/transcript", () => {
  const conversationId = "11111111-1111-4111-8111-111111111111";
  const sessionId = "22222222-2222-4222-8222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireApprovedUser).mockResolvedValue({ userId: "u@test.com", rank: "basic" });
    vi.mocked(consumeRateLimit).mockResolvedValue({
      allowed: true,
      limit: 15,
      remaining: 14,
      resetInMs: 60000,
      retryAfterSeconds: 1,
      backend: "memory",
    });
    vi.mocked(assertConversationOwner).mockResolvedValue(undefined);
    vi.mocked(upsertMessage).mockResolvedValue({
      message: {
        id: "msg-1",
        conversationId,
        role: "user",
        content: "Hi",
        createdAt: null,
        meta: {},
      },
    });
  });

  it("TC-TRN-01 & NP-04: persists encrypted turns idempotently via clientMessageId and blocks IDOR", async () => {
    const res = await POST(
      makeReq({
        conversationId,
        sessionId,
        model: "gemini-live-1",
        durationSec: 42,
        isByok: false,
        turns: [
          { role: "user", content: "Hello Vikini" },
          { role: "assistant", content: "Hi! How can I help?" },
        ],
      })
    );
    expect(consumeRateLimit).toHaveBeenCalledWith("live-transcript:u@test.com", {
      limit: 15,
      windowSeconds: 60,
    });
    expect(res.status).toBe(200);
    expect(upsertMessage).toHaveBeenNthCalledWith(
      1,
      "u@test.com",
      conversationId,
      "user",
      "Hello Vikini",
      expect.objectContaining({
        model: "gemini-live-1",
        isLiveTranscript: true,
        liveSessionId: sessionId,
        durationSec: 42,
      }),
      `live:${sessionId}:0`
    );
    expect(upsertMessage).toHaveBeenNthCalledWith(
      2,
      "u@test.com",
      conversationId,
      "assistant",
      "Hi! How can I help?",
      expect.anything(),
      `live:${sessionId}:1`
    );

    vi.mocked(assertConversationOwner).mockRejectedValueOnce(new ForbiddenError("Forbidden"));
    const idorRes = await POST(
      makeReq({
        conversationId,
        sessionId,
        model: "gemini-live-1",
        durationSec: 10,
        isByok: false,
        turns: [{ role: "user", content: "Hi" }],
      })
    );
    expect(idorRes.status).toBe(403);
  });
});
