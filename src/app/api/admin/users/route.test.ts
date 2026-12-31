// /app/api/admin/users/route.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireAdminUser: vi.fn(),
}));

const mockEnforceRateLimit = vi.fn().mockResolvedValue(null);
vi.mock("@/lib/features/admin/adminRateLimit.server", () => ({
  enforceAdminMutationRateLimit: (...args: unknown[]) => mockEnforceRateLimit(...args),
}));

const mockLogAuditEvent = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/features/admin/auditLog", () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

const mockPurgeUserAccountData = vi.fn();
vi.mock("@/lib/core/userAccountLifecycle.server", () => ({
  purgeUserAccountData: (...args: unknown[]) => mockPurgeUserAccountData(...args),
}));

const mockBumpAuthVersion = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/features/auth/authRevocation", () => ({
  bumpAuthVersion: (...args: unknown[]) => mockBumpAuthVersion(...args),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: vi.fn(() => ({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
      audit: vi.fn(),
    })),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const capturedCalls: Array<{ method: string; args: unknown[] }> = [];
const mockQueue: unknown[] = [];

function createChainable(resolvedValue: unknown) {
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_target, prop) {
      if (prop === "then") {
        const promise = Promise.resolve(resolvedValue);
        return promise.then.bind(promise);
      }
      return (...args: unknown[]) => {
        capturedCalls.push({ method: String(prop), args });
        return new Proxy({}, handler);
      };
    },
  };
  return new Proxy({}, handler);
}

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: (...args: unknown[]) => {
      capturedCalls.push({ method: "from", args });
      const nextResult = mockQueue.shift() ?? { data: null, count: 0, error: null };
      return createChainable(nextResult);
    },
  })),
}));

import { GET, POST, PATCH, DELETE, maxDuration } from "./route";
import { requireAdminUser } from "@/lib/features/auth/requireApprovedUser";
import { rateLimitError } from "@/lib/utils/apiResponse";
import {
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
  UserBlockedError,
} from "@/lib/utils/errors";

const VALID_UUID = "11111111-2222-3333-4444-555555555555";

function createRequest(method: string, url: string, body?: unknown): NextRequest {
  const init = {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
  };
  return new NextRequest(new URL(url, "http://localhost:3000"), init);
}

function mockAdmin() {
  vi.mocked(requireAdminUser).mockResolvedValue({
    userId: "admin@test.com",
    rank: "admin",
  });
}

describe("/api/admin/users", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedCalls.length = 0;
    mockQueue.length = 0;
    mockEnforceRateLimit.mockResolvedValue(null);
  });

  describe("GET", () => {
    it("returns 401 when unauthenticated, 403 when non-admin or blocked, 503 on DB auth error", async () => {
      vi.mocked(requireAdminUser).mockRejectedValueOnce(new UnauthorizedError());
      expect((await GET()).status).toBe(401);

      vi.mocked(requireAdminUser).mockRejectedValueOnce(
        new ForbiddenError("Admin access required")
      );
      expect((await GET()).status).toBe(403);

      vi.mocked(requireAdminUser).mockRejectedValueOnce(new UserBlockedError());
      expect((await GET()).status).toBe(403);

      vi.mocked(requireAdminUser).mockRejectedValueOnce(new ServiceUnavailableError());
      expect((await GET()).status).toBe(503);
    });

    it("lists users with backward-compatible pagination when called without params", async () => {
      mockAdmin();
      const users = [
        { id: "alice@example.com", email: "alice@example.com", rank: "pro", is_blocked: false },
      ];
      mockQueue.push({ data: users, count: 1, error: null });

      const res = await GET();
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.users).toEqual(users);
      expect(json.data.pagination).toEqual({
        total: 1,
        limit: 1000,
        offset: 0,
        hasMore: false,
      });
    });

    it("applies search, rank, status, secondary sort for rank, and pagination", async () => {
      mockAdmin();
      const page2Users = Array.from({ length: 15 }, (_, i) => ({
        id: `u${i}@example.com`,
        email: `u${i}@example.com`,
        rank: "pro",
        is_blocked: false,
      }));
      mockQueue.push({ data: page2Users, count: 40, error: null });

      const req = createRequest(
        "GET",
        "/api/admin/users?limit=25&offset=25&q=alice&rank=pro&status=active&sort=rank"
      );
      const res = await GET(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.pagination).toEqual({
        total: 40,
        limit: 25,
        offset: 25,
        hasMore: false,
      });

      expect(capturedCalls.some((c) => c.method === "ilike" && c.args[0] === "email")).toBe(true);
      expect(
        capturedCalls.some((c) => c.method === "eq" && c.args[0] === "rank" && c.args[1] === "pro")
      ).toBe(true);
      expect(
        capturedCalls.some(
          (c) => c.method === "eq" && c.args[0] === "is_blocked" && c.args[1] === false
        )
      ).toBe(true);
      const orderCalls = capturedCalls.filter((c) => c.method === "order");
      expect(orderCalls).toEqual([
        { method: "order", args: ["rank", { ascending: true }] },
        { method: "order", args: ["created_at", { ascending: false }] },
      ]);
      expect(
        capturedCalls.some((c) => c.method === "range" && c.args[0] === 25 && c.args[1] === 49)
      ).toBe(true);
    });

    it("rejects invalid pagination or filter params with 400", async () => {
      mockAdmin();
      expect((await GET(createRequest("GET", "/api/admin/users?limit=0"))).status).toBe(400);
      expect((await GET(createRequest("GET", "/api/admin/users?offset=-1"))).status).toBe(400);
      expect((await GET(createRequest("GET", "/api/admin/users?rank=vip"))).status).toBe(400);
      expect((await GET(createRequest("GET", "/api/admin/users?status=other"))).status).toBe(400);
      expect((await GET(createRequest("GET", "/api/admin/users?sort=bad"))).status).toBe(400);
    });
  });

  describe("POST", () => {
    it("creates a pre-approved user (201) with normalized email and logs CREATE_USER", async () => {
      mockAdmin();
      const created = {
        id: "new@example.com",
        email: "new@example.com",
        rank: "pro",
        is_blocked: false,
      };
      mockQueue.push({ data: null, error: null }); // lookup existing
      mockQueue.push({ data: created, error: null }); // insert

      const res = await POST(
        createRequest("POST", "/api/admin/users", { email: "  New@Example.COM ", rank: "pro" })
      );
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.data.user).toEqual(created);
      expect(mockLogAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "CREATE_USER",
          adminId: "admin@test.com",
          targetId: "new@example.com",
          targetEmail: "new@example.com",
          req: expect.anything(),
          details: expect.objectContaining({
            rank: "pro",
            before: null,
            after: {
              id: "new@example.com",
              email: "new@example.com",
              rank: "pro",
              is_blocked: false,
            },
          }),
        })
      );
    });

    it("returns 409 when email already exists or hits 23505 race", async () => {
      mockAdmin();
      mockQueue.push({ data: { id: "dup@example.com" }, error: null });
      const res1 = await POST(
        createRequest("POST", "/api/admin/users", { email: "dup@example.com", rank: "basic" })
      );
      expect(res1.status).toBe(409);
      expect((await res1.json()).error.code).toBe("USER_ALREADY_EXISTS");

      mockQueue.push({ data: null, error: null });
      mockQueue.push({ data: null, error: { code: "23505", message: "duplicate key" } });
      const res2 = await POST(
        createRequest("POST", "/api/admin/users", { email: "race@example.com", rank: "basic" })
      );
      expect(res2.status).toBe(409);
    });

    it("validates email/rank and enforces 429 rate limit", async () => {
      mockAdmin();
      expect(
        (await POST(createRequest("POST", "/api/admin/users", { email: "bad", rank: "basic" })))
          .status
      ).toBe(400);
      expect(
        (
          await POST(
            createRequest("POST", "/api/admin/users", {
              email: "a@example.com",
              rank: "not_whitelisted",
            })
          )
        ).status
      ).toBe(400);

      mockEnforceRateLimit.mockResolvedValueOnce(rateLimitError("Too many requests", 15));
      const rlRes = await POST(
        createRequest("POST", "/api/admin/users", { email: "a@example.com", rank: "basic" })
      );
      expect(rlRes.status).toBe(429);
    });
  });

  describe("PATCH", () => {
    it("rejects ambiguous payloads containing both userId and userIds (.strict())", async () => {
      mockAdmin();
      const res = await PATCH(
        createRequest("PATCH", "/api/admin/users", {
          userId: "a@example.com",
          userIds: ["b@example.com"],
          rank: "pro",
        })
      );
      expect(res.status).toBe(400);
      expect(capturedCalls).toHaveLength(0);
    });

    it("blocks pre-lookup self-modification in single or bulk payload (NP-01)", async () => {
      mockAdmin();
      const res = await PATCH(
        createRequest("PATCH", "/api/admin/users", {
          userIds: ["other@example.com", "ADMIN@test.com"],
          is_blocked: true,
        })
      );
      expect(res.status).toBe(403);
      expect(capturedCalls).toHaveLength(0);
      expect(mockBumpAuthVersion).not.toHaveBeenCalled();
    });

    it("blocks post-lookup self-modification when legacy UUID resolves to admin email (NP-01)", async () => {
      mockAdmin();
      mockQueue.push({
        data: [{ id: VALID_UUID, email: "admin@test.com", rank: "admin", is_blocked: false }],
        error: null,
      });

      const res = await PATCH(
        createRequest("PATCH", "/api/admin/users", { userId: VALID_UUID, rank: "basic" })
      );
      expect(res.status).toBe(403);
      expect(capturedCalls.some((c) => c.method === "update")).toBe(false);
    });

    it("updates single user rank and records UPDATE_USER_RANK", async () => {
      mockAdmin();
      mockQueue.push({
        data: [
          {
            id: "target@example.com",
            email: "target@example.com",
            rank: "basic",
            is_blocked: false,
          },
        ],
        error: null,
      });
      mockQueue.push({ error: null });

      const res = await PATCH(
        createRequest("PATCH", "/api/admin/users", { userId: "target@example.com", rank: "pro" })
      );
      expect(res.status).toBe(200);
      expect(mockBumpAuthVersion).toHaveBeenCalledWith("target@example.com");
      expect(mockLogAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "UPDATE_USER_RANK",
          targetId: "target@example.com",
          req: expect.anything(),
          details: {
            rank: "pro",
            before: { rank: "basic", is_blocked: false },
            after: { rank: "pro", is_blocked: false },
          },
        })
      );
    });

    it("deduplicates UUID + email references in bulk PATCH and logs BULK_UPDATE_USERS", async () => {
      mockAdmin();
      const aliceProfile = {
        id: VALID_UUID,
        email: "alice@example.com",
        rank: "basic",
        is_blocked: false,
      };
      mockQueue.push({ data: [aliceProfile], error: null }); // single batch .in("id") lookup matches both UUID & email!
      mockQueue.push({ error: null }); // bulk update

      const res = await PATCH(
        createRequest("PATCH", "/api/admin/users", {
          userIds: [VALID_UUID, "alice@example.com"],
          is_blocked: true,
        })
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.updatedCount).toBe(1);
      const selectCalls = capturedCalls.filter((c) => c.method === "select");
      expect(selectCalls).toHaveLength(1);
      expect(mockBumpAuthVersion).toHaveBeenCalledTimes(1);
      expect(mockLogAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "BULK_UPDATE_USERS",
          req: expect.anything(),
          details: {
            count: 1,
            targetEmails: ["alice@example.com"],
            updates: { is_blocked: true },
            before: [
              { id: VALID_UUID, email: "alice@example.com", rank: "basic", is_blocked: false },
            ],
            after: [
              { id: VALID_UUID, email: "alice@example.com", rank: "basic", is_blocked: true },
            ],
          },
        })
      );
    });

    it("returns 500 DATABASE_ERROR when DB update fails", async () => {
      mockAdmin();
      mockQueue.push({
        data: [
          {
            id: "target@example.com",
            email: "target@example.com",
            rank: "basic",
            is_blocked: false,
          },
        ],
        error: null,
      });
      mockQueue.push({ error: { message: "update failed" } });

      const res = await PATCH(
        createRequest("PATCH", "/api/admin/users", { userId: "target@example.com", rank: "pro" })
      );
      expect(res.status).toBe(500);
      expect((await res.json()).error.code).toBe("DATABASE_ERROR");
    });
  });

  describe("DELETE", () => {
    it("exports maxDuration = 60 for cascading account purge", () => {
      expect(maxDuration).toBe(60);
    });

    it("rejects malformed JSON body with 400 even when query param exists", async () => {
      mockAdmin();
      const res = await DELETE(
        createRequest("DELETE", "/api/admin/users?userId=target@example.com", "{bad-json")
      );
      expect(res.status).toBe(400);
      expect((await res.json()).error.message).toBe("Invalid JSON body");
    });

    it("supports query param fallback when body is empty and purges single profile", async () => {
      mockAdmin();
      const target = {
        id: "gone@example.com",
        email: "gone@example.com",
        rank: "not_whitelisted",
        is_blocked: false,
      };
      mockQueue.push({ data: [target], error: null }); // batch lookup by id
      mockPurgeUserAccountData.mockResolvedValueOnce({
        purged: true,
        canonicalEmail: "gone@example.com",
        deletedProfiles: [target],
        deletedCounts: { profiles: 1 },
        premadeAttributionScrubbed: { gems: 0, gemVersions: 0 },
        storagePathsRemoved: 0,
        geminiFilesDeleted: 0,
      });

      const res = await DELETE(createRequest("DELETE", "/api/admin/users?userId=gone@example.com"));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data).toEqual({ deleted: true, deletedCount: 1, notFoundIds: [] });
      expect(mockPurgeUserAccountData).toHaveBeenCalledWith({
        userId: "gone@example.com",
        profileIds: ["gone@example.com"],
        requireProfileRow: true,
      });
      expect(mockBumpAuthVersion).toHaveBeenCalledWith("gone@example.com");
      expect(mockLogAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "DELETE_USER",
          targetId: "gone@example.com",
          targetEmail: "gone@example.com",
          req: expect.anything(),
          details: {
            previousRank: "not_whitelisted",
            wasBlocked: false,
            before: target,
            after: null,
          },
        })
      );
    });

    it("supports bulk DELETE and logs BULK_DELETE_USERS", async () => {
      mockAdmin();
      const u1 = {
        id: "u1@example.com",
        email: "u1@example.com",
        rank: "basic",
        is_blocked: false,
      };
      const u2 = { id: "u2@example.com", email: "u2@example.com", rank: "pro", is_blocked: true };
      mockQueue.push({ data: [u1, u2], error: null }); // single batch .in("id")
      mockPurgeUserAccountData
        .mockResolvedValueOnce({
          purged: true,
          canonicalEmail: "u1@example.com",
          deletedProfiles: [u1],
          deletedCounts: { profiles: 1 },
          premadeAttributionScrubbed: { gems: 0, gemVersions: 0 },
          storagePathsRemoved: 0,
          geminiFilesDeleted: 0,
        })
        .mockResolvedValueOnce({
          purged: true,
          canonicalEmail: "u2@example.com",
          deletedProfiles: [u2],
          deletedCounts: { profiles: 1 },
          premadeAttributionScrubbed: { gems: 0, gemVersions: 0 },
          storagePathsRemoved: 0,
          geminiFilesDeleted: 0,
        });

      const res = await DELETE(
        createRequest("DELETE", "/api/admin/users", {
          userIds: ["u1@example.com", "u2@example.com"],
        })
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.deletedCount).toBe(2);
      expect(mockPurgeUserAccountData).toHaveBeenCalledTimes(2);
      expect(mockBumpAuthVersion).toHaveBeenCalledTimes(2);
      expect(mockLogAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "BULK_DELETE_USERS",
          req: expect.anything(),
          details: {
            count: 2,
            targetEmails: ["u1@example.com", "u2@example.com"],
            before: [u1, u2],
            after: null,
          },
        })
      );
    });

    it("resolves mixed 5-ID bulk request (UUID, email, duplicate, missing) in at most 2 SELECT queries (D3-F08)", async () => {
      mockAdmin();
      const p1 = { id: VALID_UUID, email: "one@example.com", rank: "basic", is_blocked: false };
      const p2 = { id: "uuid-2", email: "two@example.com", rank: "pro", is_blocked: false };
      mockQueue.push({ data: [p1], error: null }); // pass 1 .in("id")
      mockQueue.push({ data: [p2], error: null }); // pass 2 .in("email") for remaining
      mockQueue.push({ error: null }); // bulk update

      const res = await PATCH(
        createRequest("PATCH", "/api/admin/users", {
          userIds: [VALID_UUID, "ONE@example.com", "two@example.com", "missing@example.com"],
          rank: "pro",
        })
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.updatedCount).toBe(2);
      expect(json.data.notFoundIds).toEqual(["missing@example.com"]);
      const inCalls = capturedCalls.filter((c) => c.method === "in");
      expect(inCalls.slice(0, 2)).toEqual([
        {
          method: "in",
          args: ["id", [VALID_UUID, "ONE@example.com", "two@example.com", "missing@example.com"]],
        },
        { method: "in", args: ["email", ["two@example.com", "missing@example.com"]] },
      ]);
    });

    it("blocks self-deletion (403) with zero DB deletes (NP-01)", async () => {
      mockAdmin();
      const res = await DELETE(
        createRequest("DELETE", "/api/admin/users", {
          userIds: ["u1@example.com", "admin@test.com"],
        })
      );
      expect(res.status).toBe(403);
      expect(mockPurgeUserAccountData).not.toHaveBeenCalled();
    });

    it("handles TOCTOU concurrent delete returning NotFoundError as 404 without revoking or auditing", async () => {
      mockAdmin();
      const target = {
        id: "race@example.com",
        email: "race@example.com",
        rank: "basic",
        is_blocked: false,
      };
      mockQueue.push({ data: [target], error: null });
      mockPurgeUserAccountData.mockRejectedValueOnce(new NotFoundError("User"));

      const res = await DELETE(
        createRequest("DELETE", "/api/admin/users", { userId: "race@example.com" })
      );
      expect(res.status).toBe(404);
      expect(mockBumpAuthVersion).not.toHaveBeenCalled();
      expect(mockLogAuditEvent).not.toHaveBeenCalled();
    });

    it("propagates 403 when purgeUserAccountData rejects deleting sole active admin", async () => {
      mockAdmin();
      const otherAdmin = {
        id: "other@admin.com",
        email: "other@admin.com",
        rank: "admin",
        is_blocked: false,
      };
      mockQueue.push({ data: [otherAdmin], error: null });
      mockPurgeUserAccountData.mockRejectedValueOnce(
        new ForbiddenError("Cannot delete the sole active admin account")
      );

      const res = await DELETE(
        createRequest("DELETE", "/api/admin/users", { userId: "other@admin.com" })
      );
      expect(res.status).toBe(403);
      expect(mockLogAuditEvent).not.toHaveBeenCalled();
    });
  });
});
