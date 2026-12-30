// /app/api/projects/route.test.ts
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

vi.mock("@/lib/features/projects/projects.server", () => ({
  getUserProjects: vi.fn(),
  createProject: vi.fn(),
  getUserTier: vi.fn(),
  getTierLimits: vi.fn(),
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

import { GET, POST } from "./route";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { AccessPendingError, UnauthorizedError } from "@/lib/utils/errors";
import {
  getUserProjects,
  createProject,
  getUserTier,
  getTierLimits,
} from "@/lib/features/projects/projects.server";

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
    rank: "pro",
  });
}

function mockUnauthenticated() {
  vi.mocked(requireApprovedUser).mockRejectedValue(new UnauthorizedError());
}

const MOCK_TIER_LIMITS = {
  maxProjects: 10,
  maxStorageBytesPerProject: 50_000_000,
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("/api/projects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 60 });
  });

  // ======================== GET ========================
  describe("GET", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const res = await GET();

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 403 for unapproved users and 429 when rate limited", async () => {
      vi.mocked(requireApprovedUser).mockRejectedValueOnce(new AccessPendingError());
      expect((await GET()).status).toBe(403);
      expect(getUserProjects).not.toHaveBeenCalled();

      mockAuthenticated();
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });
      const r429 = await GET();
      expect(r429.status).toBe(429);
      expect(r429.headers.get("Retry-After")).toBe("42");
      expect(getUserProjects).not.toHaveBeenCalled();

      const badReq = new NextRequest(new URL("/api/projects", "http://localhost:3000"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad",
      });
      const r400 = await POST(badReq);
      expect(r400.status).toBe(400);

      const bigReq = new NextRequest(new URL("/api/projects", "http://localhost:3000"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "a".repeat(70 * 1024) }),
      });
      const r413 = await POST(bigReq);
      expect(r413.status).toBe(413);
      expect(createProject).not.toHaveBeenCalled();
    });

    it("should list projects for the authenticated user", async () => {
      mockAuthenticated();
      const mockProjects = [{ id: TEST_PROJECT_ID, name: "My Project", userId: TEST_USER_EMAIL }];
      vi.mocked(getUserProjects).mockResolvedValue(mockProjects as never);
      vi.mocked(getUserTier).mockResolvedValue("free" as never);
      vi.mocked(getTierLimits).mockReturnValue(MOCK_TIER_LIMITS as never);

      const res = await GET();

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.projects).toEqual(mockProjects);
      expect(json.data.tier).toBe("free");
      expect(json.data.limits.maxProjects).toBe(10);
      expect(json.data.limits.currentProjects).toBe(1);
      expect(json.data.limits.availableModels).toBeUndefined();
      expect(getUserProjects).toHaveBeenCalledWith(TEST_USER_EMAIL);
    });

    it("should return 500 when getUserProjects throws", async () => {
      mockAuthenticated();
      vi.mocked(getUserProjects).mockRejectedValue(new Error("DB error"));
      vi.mocked(getUserTier).mockResolvedValue("free" as never);

      const res = await GET();

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });

  // ======================== POST ========================
  describe("POST", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("POST", "/api/projects", {
        name: "New Project",
      });
      const res = await POST(req);

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 403 for unapproved users and 429 when rate limited", async () => {
      vi.mocked(requireApprovedUser).mockRejectedValueOnce(new AccessPendingError());
      expect((await GET()).status).toBe(403);
      expect(getUserProjects).not.toHaveBeenCalled();

      mockAuthenticated();
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });
      const r429 = await GET();
      expect(r429.status).toBe(429);
      expect(r429.headers.get("Retry-After")).toBe("42");
      expect(getUserProjects).not.toHaveBeenCalled();

      const badReq = new NextRequest(new URL("/api/projects", "http://localhost:3000"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad",
      });
      const r400 = await POST(badReq);
      expect(r400.status).toBe(400);

      const bigReq = new NextRequest(new URL("/api/projects", "http://localhost:3000"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "a".repeat(70 * 1024) }),
      });
      const r413 = await POST(bigReq);
      expect(r413.status).toBe(413);
      expect(createProject).not.toHaveBeenCalled();
    });

    it("should create a project successfully", async () => {
      mockAuthenticated();
      const mockProject = {
        id: TEST_PROJECT_ID,
        name: "New Project",
        userId: TEST_USER_EMAIL,
      };
      vi.mocked(createProject).mockResolvedValue(mockProject as never);

      const req = createRequest("POST", "/api/projects", {
        name: "New Project",
        description: "A test project",
      });
      const res = await POST(req);

      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.project).toEqual(mockProject);
      expect(createProject).toHaveBeenCalledWith(TEST_USER_EMAIL, {
        name: "New Project",
        description: "A test project",
      });
    });

    it("should return 400 when name is missing", async () => {
      mockAuthenticated();

      const req = createRequest("POST", "/api/projects", {
        description: "No name provided",
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 400 when name is empty string", async () => {
      mockAuthenticated();

      const req = createRequest("POST", "/api/projects", {
        name: "",
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 400 when color has invalid format", async () => {
      mockAuthenticated();

      const req = createRequest("POST", "/api/projects", {
        name: "Test",
        color: "not-a-color",
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 400 when project name already exists", async () => {
      mockAuthenticated();
      vi.mocked(createProject).mockRejectedValue(new Error("Project already exists"));

      const req = createRequest("POST", "/api/projects", {
        name: "Duplicate",
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 403 when project limit is reached", async () => {
      mockAuthenticated();
      vi.mocked(createProject).mockRejectedValue(new Error("Project limit reached"));

      const req = createRequest("POST", "/api/projects", {
        name: "One Too Many",
      });
      const res = await POST(req);

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("should return 400 when embedding_model is provided in POST body (TC-EMB-01)", async () => {
      mockAuthenticated();

      const req = createRequest("POST", "/api/projects", {
        name: "Project A",
        embedding_model: "gemini-embedding-2",
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("embedding_model is not configurable");
      expect(createProject).not.toHaveBeenCalled();
    });

    it("should return 500 when createProject throws unexpected error", async () => {
      mockAuthenticated();
      vi.mocked(createProject).mockRejectedValue(new Error("Unexpected"));

      const req = createRequest("POST", "/api/projects", {
        name: "Crash",
      });
      const res = await POST(req);

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });
});
