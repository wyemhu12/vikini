// /app/api/conversations/route.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockAfter = vi.hoisted(() => vi.fn());

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    after: mockAfter,
  };
});

// ---------------------------------------------------------------------------
// Mocks - declared BEFORE importing the route handlers
// ---------------------------------------------------------------------------

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: vi.fn(),
}));

const mockConsumeRateLimit = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 60 })
);
vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

vi.mock("@/lib/features/chat/conversations", () => ({
  getUserConversations: vi.fn(),
  getConversation: vi.fn(),
  saveConversation: vi.fn(),
  updateConversation: vi.fn(),
  updateConversationTitle: vi.fn(),
  deleteConversation: vi.fn(),
  setConversationGem: vi.fn(),
  setConversationModel: vi.fn(),
  setConversationProject: vi.fn(),
}));

const mockResignMessageImageUrls = vi.hoisted(() => vi.fn(async <T>(msgs: T[]) => msgs));
vi.mock("@/lib/core/storageSigning.server", () => ({
  resignMessageImageUrls: mockResignMessageImageUrls,
}));

vi.mock("@/lib/features/chat/messages", () => ({
  getMessages: vi.fn(),
}));

vi.mock("@/lib/core/limits", () => ({
  getUserLimits: vi.fn(),
}));

vi.mock("@/lib/utils/performance", () => ({
  createPerformanceMonitor: vi.fn(() => ({ end: vi.fn(), userId: "" })),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: vi.fn(() => ({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    })),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ---------------------------------------------------------------------------
// Imports - AFTER mocks are set up
// ---------------------------------------------------------------------------

import { GET, POST, PATCH, DELETE, PUT } from "./route";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { AccessPendingError, UnauthorizedError } from "@/lib/utils/errors";
import {
  getUserConversations,
  getConversation,
  saveConversation,
  updateConversation,
  deleteConversation,
} from "@/lib/features/chat/conversations";
import { getMessages } from "@/lib/features/chat/messages";
import { getUserLimits } from "@/lib/core/limits";
import { DEFAULT_MODEL } from "@/lib/core/modelRegistry";
import { MODEL_IDS } from "@/lib/utils/constants";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TEST_USER_EMAIL = "test@example.com";
const TEST_UUID = "a1b2c3d4-e5f6-1234-a89b-abcdef123456";

function createRequest(method: string, url: string, body?: unknown): NextRequest {
  const init = {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
  return new NextRequest(new URL(url, "http://localhost:3000"), init);
}

function mockAuthenticated() {
  vi.mocked(requireApprovedUser).mockResolvedValue({
    userId: TEST_USER_EMAIL,
    rank: "pro",
  });
}

function mockUnauthenticated() {
  vi.mocked(requireApprovedUser).mockRejectedValue(new UnauthorizedError());
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("/api/conversations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 60 });
    vi.mocked(getUserLimits).mockResolvedValue({
      rank: "pro",
      userId: TEST_USER_EMAIL,
      email: TEST_USER_EMAIL,
      daily_message_limit: 100,
      max_file_size_mb: 25,
      features: { web_search: true, unlimited_gems: true },
      allowed_models: [DEFAULT_MODEL, MODEL_IDS.GLM_53_UNCENSORED],
      default_model: null,
    });
  });

  // ======================== GET ========================
  describe("GET", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("GET", "/api/conversations");
      const res = await GET(req);

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 403 ACCESS_PENDING for unapproved users without querying DB", async () => {
      vi.mocked(requireApprovedUser).mockRejectedValueOnce(new AccessPendingError());
      const res = await GET(createRequest("GET", "/api/conversations"));
      expect(res.status).toBe(403);
      expect(getUserConversations).not.toHaveBeenCalled();
    });

    it("should return 429 with Retry-After when rate limited without querying DB", async () => {
      mockAuthenticated();
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });
      const res = await GET(createRequest("GET", "/api/conversations"));
      expect(res.status).toBe(429);
      expect(res.headers.get("Retry-After")).toBe("42");
      expect(getUserConversations).not.toHaveBeenCalled();
    });

    it("should list conversations for the authenticated user", async () => {
      mockAuthenticated();
      const mockConvos = [{ id: TEST_UUID, title: "Hello", userId: TEST_USER_EMAIL }];
      vi.mocked(getUserConversations).mockResolvedValue(mockConvos as never);

      const req = createRequest("GET", "/api/conversations");
      const res = await GET(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.conversations).toEqual(mockConvos);
      expect(getUserConversations).toHaveBeenCalledWith(TEST_USER_EMAIL);
    });

    it("should return messages when id query param is a valid UUID", async () => {
      mockAuthenticated();
      vi.mocked(getConversation).mockResolvedValue({
        id: TEST_UUID,
        userId: TEST_USER_EMAIL,
      } as never);
      const mockMessages = [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello!" },
      ];
      vi.mocked(getMessages).mockResolvedValue(mockMessages as never);
      await GET(createRequest("GET", `/api/conversations?id=${TEST_UUID}`));
      expect(mockResignMessageImageUrls).toHaveBeenCalledWith(expect.any(Array), TEST_USER_EMAIL);

      const req = createRequest("GET", `/api/conversations?id=${TEST_UUID}`);
      const res = await GET(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.messages).toBeDefined();
      expect(Array.isArray(json.data.messages)).toBe(true);
    });

    it("should return 400 for invalid UUID format", async () => {
      mockAuthenticated();

      const req = createRequest("GET", "/api/conversations?id=not-a-valid-uuid");
      const res = await GET(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 404 when conversation is not found", async () => {
      mockAuthenticated();
      vi.mocked(getConversation).mockResolvedValue(null as never);

      const req = createRequest("GET", `/api/conversations?id=${TEST_UUID}`);
      const res = await GET(req);

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 404 when conversation belongs to another user", async () => {
      mockAuthenticated();
      vi.mocked(getConversation).mockResolvedValue({
        id: TEST_UUID,
        userId: "other-user@example.com",
      } as never);

      const req = createRequest("GET", `/api/conversations?id=${TEST_UUID}`);
      const res = await GET(req);

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });

  // ======================== POST ========================
  describe("POST", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("POST", "/api/conversations", {
        title: "New Chat",
      });
      const res = await POST(req);

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should create a conversation successfully", async () => {
      mockAuthenticated();
      const mockConvo = {
        id: TEST_UUID,
        title: "New Chat",
        userId: TEST_USER_EMAIL,
      };
      vi.mocked(saveConversation).mockResolvedValue(mockConvo as never);

      const req = createRequest("POST", "/api/conversations", {
        title: "New Chat",
      });
      const res = await POST(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.conversation).toEqual(mockConvo);
      expect(saveConversation).toHaveBeenCalledWith(TEST_USER_EMAIL, {
        title: "New Chat",
        model: DEFAULT_MODEL,
        projectId: undefined,
      });
    });

    it("should inherit user's stored default_model when POST omits model", async () => {
      mockAuthenticated();
      vi.mocked(getUserLimits).mockResolvedValueOnce({
        rank: "pro",
        userId: TEST_USER_EMAIL,
        email: TEST_USER_EMAIL,
        daily_message_limit: 100,
        max_file_size_mb: 25,
        features: { web_search: true, unlimited_gems: true },
        allowed_models: [DEFAULT_MODEL, MODEL_IDS.GLM_53_UNCENSORED],
        default_model: MODEL_IDS.GLM_53_UNCENSORED,
      });
      const mockConvo = {
        id: TEST_UUID,
        title: "New Chat",
        model: MODEL_IDS.GLM_53_UNCENSORED,
        userId: TEST_USER_EMAIL,
      };
      vi.mocked(saveConversation).mockResolvedValue(mockConvo as never);

      const req = createRequest("POST", "/api/conversations", { title: "New Chat" });
      const res = await POST(req);

      expect(res.status).toBe(200);
      expect(saveConversation).toHaveBeenCalledWith(TEST_USER_EMAIL, {
        title: "New Chat",
        model: MODEL_IDS.GLM_53_UNCENSORED,
        projectId: undefined,
      });
    });

    it("should create with default title when none provided", async () => {
      mockAuthenticated();
      const mockConvo = { id: TEST_UUID, userId: TEST_USER_EMAIL };
      vi.mocked(saveConversation).mockResolvedValue(mockConvo as never);

      const req = createRequest("POST", "/api/conversations", {});
      const res = await POST(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      // saveConversation should have been called with a default title
      expect(saveConversation).toHaveBeenCalled();
    });
  });

  // ======================== PATCH ========================
  describe("PATCH", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("PATCH", "/api/conversations", {
        id: TEST_UUID,
        title: "Updated",
      });
      const res = await PATCH(req);

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should update conversation title and multi-field patches in a single updateConversation call (TC-W2A-17)", async () => {
      mockAuthenticated();
      const mockConvo = {
        id: TEST_UUID,
        title: "Updated Title",
        userId: TEST_USER_EMAIL,
      };
      vi.mocked(updateConversation).mockResolvedValue(mockConvo as never);

      const req = createRequest("PATCH", "/api/conversations", {
        id: TEST_UUID,
        title: "Updated Title",
        gemId: null,
        model: "gemini-3.5-flash-lite",
        projectId: null,
        personaId: null,
      });
      const res = await PATCH(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.conversation).toEqual(mockConvo);
      expect(updateConversation).toHaveBeenCalledTimes(1);
      expect(updateConversation).toHaveBeenCalledWith(TEST_USER_EMAIL, TEST_UUID, {
        title: "Updated Title",
        gemId: null,
        model: "gemini-3.5-flash-lite",
        projectId: null,
        personaId: null,
      });
    });

    it("should return 400 when id is missing", async () => {
      mockAuthenticated();

      const req = createRequest("PATCH", "/api/conversations", {
        title: "No ID provided",
      });
      const res = await PATCH(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 400 when id is not a valid UUID", async () => {
      mockAuthenticated();

      const req = createRequest("PATCH", "/api/conversations", {
        id: "not-a-uuid",
        title: "Invalid",
      });
      const res = await PATCH(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });

  // ======================== DELETE ========================
  describe("DELETE", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("DELETE", "/api/conversations", {
        id: TEST_UUID,
      });
      const res = await DELETE(req);

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should delete a conversation successfully and forward storage cleanup to after()", async () => {
      mockAuthenticated();
      mockAfter.mockClear();
      vi.mocked(deleteConversation).mockResolvedValue({ ok: true });

      const req = createRequest("DELETE", "/api/conversations", {
        id: TEST_UUID,
      });
      const res = await DELETE(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.ok).toBe(true);
      expect(deleteConversation).toHaveBeenCalledWith(TEST_USER_EMAIL, TEST_UUID, {
        scheduleStorageCleanup: expect.any(Function),
      });

      const options = vi.mocked(deleteConversation).mock.calls.at(-1)?.[2];
      const cleanupTask = vi.fn().mockResolvedValue(undefined);
      options?.scheduleStorageCleanup?.(cleanupTask);
      expect(mockAfter).toHaveBeenCalledWith(cleanupTask);
    });

    it("should return 400 when id is missing", async () => {
      mockAuthenticated();

      const req = createRequest("DELETE", "/api/conversations", {});
      const res = await DELETE(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 400 when id is not a valid UUID", async () => {
      mockAuthenticated();

      const req = createRequest("DELETE", "/api/conversations", {
        id: "bad-id",
      });
      const res = await DELETE(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });

  // ======================== PUT ========================
  describe("PUT", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("PUT", "/api/conversations", {
        id: TEST_UUID,
      });
      const res = await PUT(req);

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return messages for a valid conversation", async () => {
      mockAuthenticated();
      vi.mocked(getConversation).mockResolvedValue({
        id: TEST_UUID,
        userId: TEST_USER_EMAIL,
      } as never);
      const mockMessages = [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello!" },
      ];
      vi.mocked(getMessages).mockResolvedValue(mockMessages as never);
      await GET(createRequest("GET", `/api/conversations?id=${TEST_UUID}`));
      expect(mockResignMessageImageUrls).toHaveBeenCalledWith(expect.any(Array), TEST_USER_EMAIL);

      const req = createRequest("PUT", "/api/conversations", {
        id: TEST_UUID,
      });
      const res = await PUT(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.messages).toBeDefined();
      expect(Array.isArray(json.data.messages)).toBe(true);
    });

    it("should return 400 when id is missing", async () => {
      mockAuthenticated();

      const req = createRequest("PUT", "/api/conversations", {});
      const res = await PUT(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 404 when conversation is not found", async () => {
      mockAuthenticated();
      vi.mocked(getConversation).mockResolvedValue(null as never);

      const req = createRequest("PUT", "/api/conversations", {
        id: TEST_UUID,
      });
      const res = await PUT(req);

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 404 when conversation belongs to another user", async () => {
      mockAuthenticated();
      vi.mocked(getConversation).mockResolvedValue({
        id: TEST_UUID,
        userId: "other-user@example.com",
      } as never);

      const req = createRequest("PUT", "/api/conversations", {
        id: TEST_UUID,
      });
      const res = await PUT(req);

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });

  describe("Zod v4 .issues[0] & malformed JSON handling (TC-W1-09)", () => {
    it("returns 400 VALIDATION_ERROR on invalid JSON for POST, PATCH, DELETE, and PUT", async () => {
      mockAuthenticated();

      const makeBadJson = (method: string) =>
        new NextRequest(new URL("/api/conversations", "http://localhost:3000"), {
          method,
          headers: { "Content-Type": "application/json" },
          body: "{bad",
        });

      for (const [handler, method] of [
        [POST, "POST"],
        [PATCH, "PATCH"],
        [DELETE, "DELETE"],
        [PUT, "PUT"],
      ] as const) {
        const res = await handler(makeBadJson(method));
        expect(res.status).toBe(400);
        const json = await res.json();
        expect(json.error.code).toBe("VALIDATION_ERROR");
      }
    });

    it("returns 400 VALIDATION_ERROR with field path from Zod v4 .issues[0] on schema failure in POST, PATCH, DELETE", async () => {
      mockAuthenticated();

      const postRes = await POST(
        createRequest("POST", "/api/conversations", { title: "x".repeat(201) })
      );
      expect(postRes.status).toBe(400);
      const postJson = await postRes.json();
      expect(postJson.error.code).toBe("VALIDATION_ERROR");
      expect(postJson.error.message).toContain("title");

      const patchRes = await PATCH(
        createRequest("PATCH", "/api/conversations", { id: "not-a-uuid" })
      );
      expect(patchRes.status).toBe(400);
      const patchJson = await patchRes.json();
      expect(patchJson.error.code).toBe("VALIDATION_ERROR");
      expect(patchJson.error.message).toContain("id");

      const delRes = await DELETE(createRequest("DELETE", "/api/conversations", { id: "bad" }));
      expect(delRes.status).toBe(400);
      const delJson = await delRes.json();
      expect(delJson.error.code).toBe("VALIDATION_ERROR");
      expect(delJson.error.message).toContain("id");
    });
  });
});
