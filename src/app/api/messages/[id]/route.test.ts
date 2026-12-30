// /app/api/messages/[id]/route.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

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

vi.mock("@/lib/features/chat/messages", () => ({
  deleteMessage: vi.fn(),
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

import { DELETE } from "./route";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { deleteMessage } from "@/lib/features/chat/messages";
import { AccessPendingError, UnauthorizedError } from "@/lib/utils/errors";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TEST_USER_EMAIL = "test@example.com";
const TEST_MESSAGE_ID = "msg-abc-123";

function createRequest(method: string, url: string): NextRequest {
  const init = {
    method,
    headers: { "Content-Type": "application/json" },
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

function createParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("/api/messages/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 60 });
  });

  // ======================== DELETE ========================
  describe("DELETE", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("DELETE", `/api/messages/${TEST_MESSAGE_ID}`);
      const res = await DELETE(req, createParams(TEST_MESSAGE_ID));

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 403 for unapproved users and 429 when rate limited", async () => {
      vi.mocked(requireApprovedUser).mockRejectedValueOnce(new AccessPendingError());
      const r403 = await DELETE(
        createRequest("DELETE", `/api/messages/${TEST_MESSAGE_ID}`),
        createParams(TEST_MESSAGE_ID)
      );
      expect(r403.status).toBe(403);
      expect(deleteMessage).not.toHaveBeenCalled();

      mockAuthenticated();
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });
      const r429 = await DELETE(
        createRequest("DELETE", `/api/messages/${TEST_MESSAGE_ID}`),
        createParams(TEST_MESSAGE_ID)
      );
      expect(r429.status).toBe(429);
      expect(r429.headers.get("Retry-After")).toBe("42");
      expect(deleteMessage).not.toHaveBeenCalled();
    });

    it("should delete a message successfully", async () => {
      mockAuthenticated();
      vi.mocked(deleteMessage).mockResolvedValue(undefined as never);

      const req = createRequest("DELETE", `/api/messages/${TEST_MESSAGE_ID}`);
      const res = await DELETE(req, createParams(TEST_MESSAGE_ID));

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(deleteMessage).toHaveBeenCalledWith(TEST_USER_EMAIL, TEST_MESSAGE_ID);
    });

    it("should return 400 when id param is empty string", async () => {
      mockAuthenticated();

      const req = createRequest("DELETE", "/api/messages/");
      const res = await DELETE(req, createParams(""));

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 403 when deleteMessage throws ForbiddenError", async () => {
      mockAuthenticated();
      const { ForbiddenError } = await import("@/lib/utils/errors");
      vi.mocked(deleteMessage).mockRejectedValue(
        new ForbiddenError("You do not have permission to delete this message")
      );

      const req = createRequest("DELETE", `/api/messages/${TEST_MESSAGE_ID}`);
      const res = await DELETE(req, createParams(TEST_MESSAGE_ID));

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 404 when deleteMessage throws NotFoundError", async () => {
      mockAuthenticated();
      const { NotFoundError } = await import("@/lib/utils/errors");
      vi.mocked(deleteMessage).mockRejectedValue(new NotFoundError("Message"));

      const req = createRequest("DELETE", `/api/messages/${TEST_MESSAGE_ID}`);
      const res = await DELETE(req, createParams(TEST_MESSAGE_ID));

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 500 when deleteMessage throws unexpected error", async () => {
      mockAuthenticated();
      vi.mocked(deleteMessage).mockRejectedValue(new Error("DB connection lost"));

      const req = createRequest("DELETE", `/api/messages/${TEST_MESSAGE_ID}`);
      const res = await DELETE(req, createParams(TEST_MESSAGE_ID));

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });
});
