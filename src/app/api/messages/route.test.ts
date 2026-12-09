import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "./route";
import { NextRequest } from "next/server";

vi.mock("@/lib/features/auth/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/features/chat/messages", () => ({
  upsertMessage: vi.fn(),
}));

vi.mock("@/lib/features/chat/conversations", () => ({
  assertConversationOwner: vi.fn().mockResolvedValue(undefined),
}));

import { auth } from "@/lib/features/auth/auth";
import { upsertMessage } from "@/lib/features/chat/messages";
import { assertConversationOwner } from "@/lib/features/chat/conversations";
import { ForbiddenError, NotFoundError } from "@/lib/utils/errors";

const TEST_USER_EMAIL = "test@example.com";

function mockAuthenticated() {
  vi.mocked(auth).mockResolvedValue({
    user: { email: TEST_USER_EMAIL },
  } as unknown as Awaited<ReturnType<typeof auth>>);
}

function mockUnauthenticated() {
  vi.mocked(auth).mockResolvedValue(null as unknown as Awaited<ReturnType<typeof auth>>);
}

describe("POST /api/messages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when user is not authenticated", async () => {
    mockUnauthenticated();

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({}),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 when body is invalid JSON", async () => {
    mockAuthenticated();

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: "not-json{",
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("returns 400 when validation fails (e.g. missing clientMessageId or invalid uuid)", async () => {
    mockAuthenticated();

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "not-a-uuid",
        role: "assistant",
        content: "Hello",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("returns 200 with saved message on valid request", async () => {
    mockAuthenticated();

    vi.mocked(upsertMessage).mockResolvedValue({
      message: {
        id: "msg-123",
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Partial response",
        createdAt: "2026-09-28T00:00:00Z",
        meta: { isPartial: true, aborted: true, clientMessageId: "client-abc" },
      },
      alreadyComplete: false,
    });

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Partial response",
        clientMessageId: "client-abc",
        meta: { isPartial: true, aborted: true },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.alreadyComplete).toBe(false);
    expect(json.data.message.id).toBe("msg-123");
    expect(upsertMessage).toHaveBeenCalledWith(
      "test@example.com",
      "550e8400-e29b-41d4-a716-446655440000",
      "assistant",
      "Partial response",
      expect.objectContaining({ isPartial: true, aborted: true, clientMessageId: "client-abc" }),
      "client-abc"
    );
  });

  it("returns alreadyComplete true when remote message was already completed", async () => {
    mockAuthenticated();

    vi.mocked(upsertMessage).mockResolvedValue({
      message: {
        id: "msg-123",
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Full completed response",
        createdAt: "2026-09-28T00:00:00Z",
        meta: { clientMessageId: "client-abc" },
      },
      alreadyComplete: true,
    });

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Partial response",
        clientMessageId: "client-abc",
        meta: { isPartial: true, aborted: true },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.alreadyComplete).toBe(true);
  });

  it("returns 403 Forbidden when conversation belongs to someone else (TC-MSG-01A / m-24, m-31)", async () => {
    mockAuthenticated();
    vi.mocked(assertConversationOwner).mockRejectedValueOnce(
      new ForbiddenError("You don't have permission to access this conversation")
    );

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Hacked content",
        clientMessageId: "client-hacker",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(upsertMessage).not.toHaveBeenCalled();
  });

  it("returns 404 NotFound when conversation does not exist", async () => {
    mockAuthenticated();
    vi.mocked(assertConversationOwner).mockRejectedValueOnce(new NotFoundError("Conversation"));

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Content",
        clientMessageId: "client-abc",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(404);
  });

  it("allows content: '' when meta.reasoning is a non-empty string (TC-THINK-01 / M-6)", async () => {
    mockAuthenticated();
    vi.mocked(upsertMessage).mockResolvedValue({
      message: {
        id: "msg-reasoning-only",
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "",
        createdAt: "2026-09-28T00:00:00Z",
        meta: { reasoning: "Deep thinking content...", clientMessageId: "c-1" },
      },
      alreadyComplete: false,
    });

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "",
        clientMessageId: "c-1",
        meta: { reasoning: "Deep thinking content..." },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(upsertMessage).toHaveBeenCalledWith(
      TEST_USER_EMAIL,
      "550e8400-e29b-41d4-a716-446655440000",
      "assistant",
      "",
      expect.objectContaining({ reasoning: "Deep thinking content..." }),
      "c-1"
    );
  });

  it("returns 400 when content is empty and meta.reasoning is also empty or missing", async () => {
    mockAuthenticated();

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "",
        clientMessageId: "c-1",
        meta: { reasoning: "" },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
  });

  it("strips unallowed meta fields like imageUrl/type/attachment while preserving legitimate partial-sync fields (TC-W1-06)", async () => {
    mockAuthenticated();
    vi.mocked(upsertMessage).mockResolvedValue({
      message: {
        id: "msg-clean",
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Safe text",
        createdAt: "2026-09-28T00:00:00Z",
        meta: { clientMessageId: "c-clean" },
      },
      alreadyComplete: false,
    });

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Safe text",
        clientMessageId: "c-clean",
        meta: {
          isPartial: true,
          aborted: true,
          status: "aborted",
          isSaving: true,
          emptyAnswerReason: "length",
          thinkingStats: { tokens: 120, elapsedMs: 900 },
          sources: [{ uri: "https://example.com/doc", title: "Doc" }],
          urlContext: [{ retrievedUrl: "https://example.com/ctx", status: "SUCCESS" }],
          ragSources: [
            { filename: "guide.md", documentId: "doc-1", chunkId: "chk-1", similarity: 0.91 },
          ],
          imageUrl: "javascript:alert(1)",
          type: "image_gen",
          attachment: { storagePath: "victim/path.png" },
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const passedMeta = vi.mocked(upsertMessage).mock.calls[0][4] as Record<string, unknown>;
    expect(passedMeta.imageUrl).toBeUndefined();
    expect(passedMeta.type).toBeUndefined();
    expect(passedMeta.attachment).toBeUndefined();
    expect(passedMeta.thinkingStats).toEqual({ tokens: 120, elapsedMs: 900 });
    expect(passedMeta.sources).toEqual([{ uri: "https://example.com/doc", title: "Doc" }]);
  });

  it("rejects javascript: URI in meta.sources or meta.urlContext with 400 (TC-W1-06)", async () => {
    mockAuthenticated();

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Text",
        clientMessageId: "c-xss",
        meta: {
          sources: [{ uri: "javascript:alert(1)", title: "XSS" }],
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(upsertMessage).not.toHaveBeenCalled();
  });

  it("TC-ROUTE-06: preserves valid meta.autoRoute during partial message persistence", async () => {
    mockAuthenticated();
    vi.mocked(upsertMessage).mockResolvedValue({
      message: {
        id: "msg-autoroute",
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Partial text",
        createdAt: "2026-12-09T00:00:00Z",
        meta: {},
      },
      alreadyComplete: false,
    });

    const autoRoute = {
      routedModel: "gemini-4-neon",
      originalModel: "gemini-3.5-flash-lite",
      thinkingLevel: "high",
      tier: "deep_reasoning",
      complexityScore: 2.6,
      confidence: 0.91,
    };

    const req = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Partial text",
        clientMessageId: "c-auto-1",
        meta: { isPartial: true, model: "gemini-4-neon", autoRoute },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const passedMeta = vi.mocked(upsertMessage).mock.calls[0][4] as Record<string, unknown>;
    expect(passedMeta.autoRoute).toEqual(autoRoute);
  });

  it("NP-11: rejects invalid meta.autoRoute tier or out-of-range confidence with 400", async () => {
    mockAuthenticated();

    const reqInvalidTier = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Partial text",
        clientMessageId: "c-bad-tier",
        meta: {
          autoRoute: {
            routedModel: "gemini-4-neon",
            originalModel: "gemini-3.5-flash-lite",
            tier: "invalid",
          },
        },
      }),
    });
    expect((await POST(reqInvalidTier)).status).toBe(400);

    const reqInvalidConfidence = new NextRequest("http://localhost/api/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        role: "assistant",
        content: "Partial text",
        clientMessageId: "c-bad-conf",
        meta: {
          autoRoute: {
            routedModel: "gemini-4-neon",
            originalModel: "gemini-3.5-flash-lite",
            tier: "fast",
            confidence: 1.5,
          },
        },
      }),
    });
    expect((await POST(reqInvalidConfidence)).status).toBe(400);
    expect(upsertMessage).not.toHaveBeenCalled();
  });
});
