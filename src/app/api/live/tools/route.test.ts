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

vi.mock("@/lib/features/live/liveSessionLock.server", () => ({
  getActiveLiveSession: vi.fn(),
}));

vi.mock("@/lib/features/chat/conversations", () => ({
  assertConversationOwner: vi.fn(),
  getConversation: vi.fn(),
}));

vi.mock("@/lib/features/projects/knowledge.server", () => ({
  searchKnowledge: vi.fn(),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }),
  },
}));

import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getActiveLiveSession } from "@/lib/features/live/liveSessionLock.server";
import { assertConversationOwner, getConversation } from "@/lib/features/chat/conversations";
import { searchKnowledge } from "@/lib/features/projects/knowledge.server";

function makeReq(body: unknown) {
  return new NextRequest(new URL("/api/live/tools", "http://localhost:3000"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/live/tools", () => {
  const sessionId = "11111111-1111-4111-8111-111111111111";
  const conversationId = "22222222-2222-4222-8222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireApprovedUser).mockResolvedValue({ userId: "u@test.com", rank: "basic" });
    vi.mocked(consumeRateLimit).mockResolvedValue({
      allowed: true,
      limit: 30,
      remaining: 29,
      resetInMs: 60000,
      retryAfterSeconds: 1,
      backend: "memory",
    });
    vi.mocked(getActiveLiveSession).mockResolvedValue({
      sessionId,
      mode: "live_1",
      startedAtMs: Date.now(),
    });
  });

  it("TC-TLS-01 & NP-04: runs searchKnowledge for owned project conversation and blocks IDOR / inactive session", async () => {
    vi.mocked(assertConversationOwner).mockResolvedValueOnce(undefined);
    vi.mocked(getConversation).mockResolvedValueOnce({
      id: conversationId,
      userId: "u@test.com",
      title: "Chat",
      createdAt: null,
      updatedAt: null,
      lastMessagePreview: null,
      gemId: null,
      model: "gemini-4-hydrogen",
      projectId: "proj-123",
      gem: null,
      persona: null,
    });
    vi.mocked(searchKnowledge).mockResolvedValueOnce([
      {
        id: "c1",
        document_id: "d1",
        filename: "policy.pdf",
        content: "Refund within 14 days",
        similarity: 0.91,
        metadata: {},
      },
    ]);

    const okRes = await POST(
      makeReq({
        sessionId,
        conversationId,
        toolName: "search_project_knowledge",
        args: { query: "refund policy", limit: 3 },
      })
    );
    expect(consumeRateLimit).toHaveBeenCalledWith("live-tools:u@test.com", {
      limit: 30,
      windowSeconds: 60,
    });
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json.data.results[0].filename).toBe("policy.pdf");
    expect(searchKnowledge).toHaveBeenCalledWith("proj-123", "u@test.com", "refund policy", {
      limit: 3,
    });

    // IDOR check
    vi.mocked(assertConversationOwner).mockRejectedValueOnce(new ForbiddenError("Forbidden"));
    const idorRes = await POST(
      makeReq({
        sessionId,
        conversationId,
        toolName: "search_project_knowledge",
        args: { query: "secret" },
      })
    );
    expect(idorRes.status).toBe(403);

    // Inactive session check
    vi.mocked(getActiveLiveSession).mockResolvedValueOnce(null);
    const inactiveRes = await POST(
      makeReq({
        sessionId,
        conversationId,
        toolName: "search_project_knowledge",
        args: { query: "refund" },
      })
    );
    expect(inactiveRes.status).toBe(409);
  });
});
