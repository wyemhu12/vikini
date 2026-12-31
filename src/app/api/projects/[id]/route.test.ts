// /app/api/projects/[id]/route.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// Mocks - declared BEFORE importing the route handlers
// ---------------------------------------------------------------------------

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: vi.fn(),
}));

const mockConsumeRateLimit = vi.fn();
vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

const mockDeleteConversation = vi.fn();
vi.mock("@/lib/features/chat/conversations", () => ({
  deleteConversation: (...args: unknown[]) => mockDeleteConversation(...args),
}));

vi.mock("@/lib/features/projects/projects.server", () => ({
  getProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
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

import { GET, PATCH, DELETE, maxDuration } from "./route";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { AccessPendingError, UnauthorizedError } from "@/lib/utils/errors";
import { getProject, updateProject, deleteProject } from "@/lib/features/projects/projects.server";
import { deleteConversation } from "@/lib/features/chat/conversations";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TEST_USER_EMAIL = "test@example.com";
const TEST_PROJECT_ID = "proj-abc-123";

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
    rank: "basic",
  });
}

function mockUnauthenticated() {
  vi.mocked(requireApprovedUser).mockRejectedValue(new UnauthorizedError());
}

function createParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

const MOCK_PROJECT = {
  id: TEST_PROJECT_ID,
  name: "Test Project",
  description: "A test project",
  userId: TEST_USER_EMAIL,
  storage_bytes: 0,
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("/api/projects/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsumeRateLimit.mockResolvedValue({
      allowed: true,
      limit: 60,
      remaining: 59,
      resetInMs: 60000,
      retryAfterSeconds: 0,
      backend: "memory",
    });
  });

  // ======================== GET ========================
  describe("GET", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("GET", `/api/projects/${TEST_PROJECT_ID}`);
      const res = await GET(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("returns 403 ACCESS_PENDING for not_whitelisted users and 400 on malformed PATCH JSON (TC-A3-03)", async () => {
      vi.mocked(requireApprovedUser).mockRejectedValue(new AccessPendingError());
      expect(
        (
          await GET(
            createRequest("GET", `/api/projects/${TEST_PROJECT_ID}`),
            createParams(TEST_PROJECT_ID)
          )
        ).status
      ).toBe(403);
      expect(
        (
          await PATCH(
            createRequest("PATCH", `/api/projects/${TEST_PROJECT_ID}`, { name: "X" }),
            createParams(TEST_PROJECT_ID)
          )
        ).status
      ).toBe(403);
      expect(
        (
          await DELETE(
            createRequest("DELETE", `/api/projects/${TEST_PROJECT_ID}`),
            createParams(TEST_PROJECT_ID)
          )
        ).status
      ).toBe(403);

      mockAuthenticated();
      const badPatch = new NextRequest(
        new URL(`/api/projects/${TEST_PROJECT_ID}`, "http://localhost:3000"),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: "{bad-json",
        }
      );
      const patchRes = await PATCH(badPatch, createParams(TEST_PROJECT_ID));
      expect(patchRes.status).toBe(400);
    });

    it("should return project details on success", async () => {
      mockAuthenticated();
      vi.mocked(getProject).mockResolvedValue(MOCK_PROJECT as never);

      const req = createRequest("GET", `/api/projects/${TEST_PROJECT_ID}`);
      const res = await GET(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.project).toEqual(MOCK_PROJECT);
      expect(getProject).toHaveBeenCalledWith(TEST_PROJECT_ID, TEST_USER_EMAIL);
    });

    it("should return 404 when project is not found", async () => {
      mockAuthenticated();
      vi.mocked(getProject).mockResolvedValue(null as never);

      const req = createRequest("GET", `/api/projects/${TEST_PROJECT_ID}`);
      const res = await GET(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 500 when getProject throws", async () => {
      mockAuthenticated();
      vi.mocked(getProject).mockRejectedValue(new Error("DB error"));

      const req = createRequest("GET", `/api/projects/${TEST_PROJECT_ID}`);
      const res = await GET(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });

  // ======================== PATCH ========================
  describe("PATCH", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("PATCH", `/api/projects/${TEST_PROJECT_ID}`, {
        name: "Updated",
      });
      const res = await PATCH(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("returns 403 ACCESS_PENDING for not_whitelisted users and 400 on malformed PATCH JSON (TC-A3-03)", async () => {
      vi.mocked(requireApprovedUser).mockRejectedValue(new AccessPendingError());
      expect(
        (
          await GET(
            createRequest("GET", `/api/projects/${TEST_PROJECT_ID}`),
            createParams(TEST_PROJECT_ID)
          )
        ).status
      ).toBe(403);
      expect(
        (
          await PATCH(
            createRequest("PATCH", `/api/projects/${TEST_PROJECT_ID}`, { name: "X" }),
            createParams(TEST_PROJECT_ID)
          )
        ).status
      ).toBe(403);
      expect(
        (
          await DELETE(
            createRequest("DELETE", `/api/projects/${TEST_PROJECT_ID}`),
            createParams(TEST_PROJECT_ID)
          )
        ).status
      ).toBe(403);

      mockAuthenticated();
      const badPatch = new NextRequest(
        new URL(`/api/projects/${TEST_PROJECT_ID}`, "http://localhost:3000"),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: "{bad-json",
        }
      );
      const patchRes = await PATCH(badPatch, createParams(TEST_PROJECT_ID));
      expect(patchRes.status).toBe(400);
    });

    it("should update project successfully", async () => {
      mockAuthenticated();
      const updatedProject = { ...MOCK_PROJECT, name: "Updated Name" };
      vi.mocked(updateProject).mockResolvedValue(updatedProject as never);

      const req = createRequest("PATCH", `/api/projects/${TEST_PROJECT_ID}`, {
        name: "Updated Name",
      });
      const res = await PATCH(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.project.name).toBe("Updated Name");
      expect(updateProject).toHaveBeenCalledWith(TEST_PROJECT_ID, TEST_USER_EMAIL, {
        name: "Updated Name",
      });
    });

    it("should return 400 when color has invalid format", async () => {
      mockAuthenticated();

      const req = createRequest("PATCH", `/api/projects/${TEST_PROJECT_ID}`, {
        color: "invalid",
      });
      const res = await PATCH(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 400 when name exceeds max length", async () => {
      mockAuthenticated();

      const req = createRequest("PATCH", `/api/projects/${TEST_PROJECT_ID}`, {
        name: "x".repeat(101),
      });
      const res = await PATCH(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 400 when embedding_model is provided in PATCH body (TC-EMB-02)", async () => {
      mockAuthenticated();

      const req = createRequest("PATCH", `/api/projects/${TEST_PROJECT_ID}`, {
        name: "Project B",
        embedding_model: "gemini-embedding-2",
      });
      const res = await PATCH(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("embedding_model is immutable and cannot be updated");
      expect(updateProject).not.toHaveBeenCalled();
    });

    it("should return 500 when updateProject throws", async () => {
      mockAuthenticated();
      vi.mocked(updateProject).mockRejectedValue(new Error("Unexpected"));

      const req = createRequest("PATCH", `/api/projects/${TEST_PROJECT_ID}`, {
        name: "Valid",
      });
      const res = await PATCH(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });

  // ======================== DELETE ========================
  describe("DELETE", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("DELETE", `/api/projects/${TEST_PROJECT_ID}`);
      const res = await DELETE(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("returns 403 ACCESS_PENDING for not_whitelisted users and 400 on malformed PATCH JSON (TC-A3-03)", async () => {
      vi.mocked(requireApprovedUser).mockRejectedValue(new AccessPendingError());
      expect(
        (
          await GET(
            createRequest("GET", `/api/projects/${TEST_PROJECT_ID}`),
            createParams(TEST_PROJECT_ID)
          )
        ).status
      ).toBe(403);
      expect(
        (
          await PATCH(
            createRequest("PATCH", `/api/projects/${TEST_PROJECT_ID}`, { name: "X" }),
            createParams(TEST_PROJECT_ID)
          )
        ).status
      ).toBe(403);
      expect(
        (
          await DELETE(
            createRequest("DELETE", `/api/projects/${TEST_PROJECT_ID}`),
            createParams(TEST_PROJECT_ID)
          )
        ).status
      ).toBe(403);

      mockAuthenticated();
      const badPatch = new NextRequest(
        new URL(`/api/projects/${TEST_PROJECT_ID}`, "http://localhost:3000"),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: "{bad-json",
        }
      );
      const patchRes = await PATCH(badPatch, createParams(TEST_PROJECT_ID));
      expect(patchRes.status).toBe(400);
    });

    it("should delete a project successfully", async () => {
      mockAuthenticated();
      mockConsumeRateLimit.mockResolvedValue({
        allowed: true,
        limit: 10,
        remaining: 9,
        resetInMs: 60000,
        retryAfterSeconds: 0,
        backend: "memory",
      });
      vi.mocked(getProject).mockResolvedValue(MOCK_PROJECT as never);
      vi.mocked(deleteProject).mockResolvedValue(undefined as never);

      const req = createRequest("DELETE", `/api/projects/${TEST_PROJECT_ID}`);
      const res = await DELETE(req, createParams(TEST_PROJECT_ID));

      expect(maxDuration).toBe(60);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.deleted).toBe(true);
      expect(deleteProject).toHaveBeenCalledWith(TEST_PROJECT_ID, TEST_USER_EMAIL, {
        deleteConversationById: deleteConversation,
      });
    });

    it("should return 429 when project delete rate limit is exceeded", async () => {
      mockAuthenticated();
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 });

      const req = createRequest("DELETE", `/api/projects/${TEST_PROJECT_ID}`);
      const res = await DELETE(req, createParams(TEST_PROJECT_ID));
      expect(res.status).toBe(429);
      expect(deleteProject).not.toHaveBeenCalled();
    });

    it("should return 404 when project is not found", async () => {
      mockAuthenticated();
      mockConsumeRateLimit.mockResolvedValueOnce({
        allowed: true,
        limit: 10,
        remaining: 9,
        resetInMs: 60000,
        retryAfterSeconds: 0,
        backend: "memory",
      });
      vi.mocked(getProject).mockResolvedValue(null as never);

      const req = createRequest("DELETE", `/api/projects/${TEST_PROJECT_ID}`);
      const res = await DELETE(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 500 when deleteProject throws", async () => {
      mockAuthenticated();
      mockConsumeRateLimit.mockResolvedValueOnce({
        allowed: true,
        limit: 10,
        remaining: 9,
        resetInMs: 60000,
        retryAfterSeconds: 0,
        backend: "memory",
      });
      vi.mocked(getProject).mockResolvedValue(MOCK_PROJECT as never);
      vi.mocked(deleteProject).mockRejectedValue(new Error("Cascade failed"));

      const req = createRequest("DELETE", `/api/projects/${TEST_PROJECT_ID}`);
      const res = await DELETE(req, createParams(TEST_PROJECT_ID));

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("MINOR-01: enforces rate limiting on GET/PATCH and bounded JSON body (413) on PATCH", async () => {
      mockAuthenticated();
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 25 });
      const getRes = await GET(
        createRequest("GET", `/api/projects/${TEST_PROJECT_ID}`),
        createParams(TEST_PROJECT_ID)
      );
      expect(getRes.status).toBe(429);
      expect(getRes.headers.get("Retry-After")).toBe("25");
      expect(getProject).not.toHaveBeenCalled();

      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 18 });
      const patch429 = await PATCH(
        createRequest("PATCH", `/api/projects/${TEST_PROJECT_ID}`, { name: "Updated" }),
        createParams(TEST_PROJECT_ID)
      );
      expect(patch429.status).toBe(429);
      expect(patch429.headers.get("Retry-After")).toBe("18");
      expect(updateProject).not.toHaveBeenCalled();

      const bigPatchReq = new NextRequest(
        new URL(`/api/projects/${TEST_PROJECT_ID}`, "http://localhost:3000"),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "a".repeat(70 * 1024) }),
        }
      );
      const patch413 = await PATCH(bigPatchReq, createParams(TEST_PROJECT_ID));
      expect(patch413.status).toBe(413);
      expect(updateProject).not.toHaveBeenCalled();
    });
  });
});
