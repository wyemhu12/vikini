import { describe, it, expect, vi, beforeEach } from "vitest";

// Hoisted mocks for typed supabase admin
const { mockSupabaseFrom, mockSupabaseRpc, mockInvalidateConversationsCache } = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockSupabaseRpc: vi.fn(),
  mockInvalidateConversationsCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getTypedSupabaseAdmin: vi.fn(() => ({
    from: mockSupabaseFrom,
    rpc: mockSupabaseRpc,
  })),
}));

vi.mock("@/lib/core/cache", () => ({
  invalidateConversationsCache: (...args: unknown[]) => mockInvalidateConversationsCache(...args),
}));

import {
  toProject,
  getUserTier,
  getTierLimits,
  verifyProjectOwnership,
  getUserProjects,
  getProject,
  createProject,
  updateProject,
  deleteProject,
  canAddStorageToProject,
} from "./projects.server";
import { PROJECT_LIMITS } from "@/types/projects";
import type { Tables } from "@/types/database.types";

describe("projects.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("toProject Mapper", () => {
    it("should normalize DB row into Project domain model with immutable gemini-embedding-2", () => {
      const mockRow: Tables<"projects"> = {
        id: "prj-123",
        user_id: "user-456",
        name: "Test Project",
        description: "A test project",
        icon: null,
        color: null,
        embedding_model: null, // Even if DB returns null or other string
        created_at: null,
        updated_at: null,
      };

      const project = toProject(mockRow);

      expect(project).toEqual({
        id: "prj-123",
        user_id: "user-456",
        name: "Test Project",
        description: "A test project",
        icon: "📁",
        color: "#6366f1",
        embedding_model: "gemini-embedding-2",
        created_at: "",
        updated_at: "",
      });
    });

    it("should preserve provided icon, color, and timestamps", () => {
      const mockRow: Tables<"projects"> = {
        id: "prj-123",
        user_id: "user-456",
        name: "Custom Project",
        description: null,
        icon: "🚀",
        color: "#ff0000",
        embedding_model: "gemini-embedding-2",
        created_at: "2026-09-28T00:00:00Z",
        updated_at: "2026-09-28T12:00:00Z",
      };

      const project = toProject(mockRow);

      expect(project.icon).toBe("🚀");
      expect(project.color).toBe("#ff0000");
      expect(project.created_at).toBe("2026-09-28T00:00:00Z");
      expect(project.updated_at).toBe("2026-09-28T12:00:00Z");
      expect(project.embedding_model).toBe("gemini-embedding-2");
    });
  });

  describe("getUserTier & getTierLimits", () => {
    it("should detect admin, pro, and basic tiers correctly and fail closed for blocked/unapproved/missing profiles (TC-W1-04)", async () => {
      const maybeSingleMock = vi.fn();
      const eqMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
      mockSupabaseFrom.mockReturnValue({ select: selectMock });

      maybeSingleMock.mockResolvedValueOnce({
        data: { rank: "admin", is_blocked: false },
        error: null,
      });
      expect(await getUserTier("admin@test.com")).toBe("admin");

      maybeSingleMock.mockResolvedValueOnce({
        data: { rank: "PRO", is_blocked: false },
        error: null,
      });
      expect(await getUserTier("pro@test.com")).toBe("pro");

      maybeSingleMock.mockResolvedValueOnce({
        data: { rank: "basic", is_blocked: false },
        error: null,
      });
      expect(await getUserTier("basic@test.com")).toBe("basic");

      maybeSingleMock.mockResolvedValueOnce({
        data: { rank: "pro", is_blocked: true },
        error: null,
      });
      await expect(getUserTier("blocked@test.com")).rejects.toMatchObject({
        statusCode: 403,
        code: "USER_BLOCKED",
      });

      maybeSingleMock.mockResolvedValueOnce({
        data: { rank: "not_whitelisted", is_blocked: false },
        error: null,
      });
      await expect(getUserTier("pending@test.com")).rejects.toMatchObject({
        statusCode: 403,
        code: "ACCESS_PENDING",
      });

      maybeSingleMock.mockResolvedValueOnce({
        data: { rank: "free", is_blocked: false },
        error: null,
      });
      await expect(getUserTier("unknown-rank@test.com")).rejects.toMatchObject({
        statusCode: 403,
        code: "ACCESS_PENDING",
      });

      maybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
      await expect(getUserTier("none@test.com")).rejects.toMatchObject({
        statusCode: 403,
        code: "ACCESS_PENDING",
      });
    });

    it("should fail closed (503) when the profile query errors", async () => {
      const maybeSingleMock = vi.fn().mockResolvedValue({ data: null, error: { message: "down" } });
      const eqMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      mockSupabaseFrom.mockReturnValue({ select: vi.fn().mockReturnValue({ eq: eqMock }) });

      await expect(getUserTier("x@test.com")).rejects.toMatchObject({ statusCode: 503 });
    });

    it("should return correct limits for tier", () => {
      expect(getTierLimits("basic")).toEqual(PROJECT_LIMITS.basic);
      expect(getTierLimits("pro")).toEqual(PROJECT_LIMITS.pro);
      expect(getTierLimits("admin")).toEqual(PROJECT_LIMITS.admin);
    });
  });

  describe("verifyProjectOwnership (TC-W2A-15)", () => {
    it("returns true for owner, false for non-owner or DB error via a single maybeSingle query", async () => {
      const maybeSingleMock = vi.fn();
      const eqUserMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const eqIdMock = vi.fn().mockReturnValue({ eq: eqUserMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqIdMock });
      mockSupabaseFrom.mockReturnValue({ select: selectMock });

      maybeSingleMock.mockResolvedValueOnce({ data: { id: "p1" }, error: null });
      expect(await verifyProjectOwnership("p1", "u1")).toBe(true);
      expect(selectMock).toHaveBeenCalledWith("id");

      maybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
      expect(await verifyProjectOwnership("p1", "other")).toBe(false);

      maybeSingleMock.mockResolvedValueOnce({ data: null, error: { message: "db error" } });
      expect(await verifyProjectOwnership("p1", "u1")).toBe(false);
    });
  });

  describe("getUserProjects & getProject", () => {
    it("should fetch user projects with stats via bulk queries (no N+1) and map through toProject (TC-W2A-15)", async () => {
      const mockProjects: Tables<"projects">[] = [
        {
          id: "p1",
          user_id: "u1",
          name: "Project 1",
          description: null,
          icon: null,
          color: null,
          embedding_model: "gemini-embedding-2",
          created_at: "2026-01-01",
          updated_at: "2026-01-02",
        },
        {
          id: "p2",
          user_id: "u1",
          name: "Project 2",
          description: "Second",
          icon: "🚀",
          color: "#111111",
          embedding_model: "gemini-embedding-2",
          created_at: "2026-01-01",
          updated_at: "2026-01-03",
        },
      ];

      let convTableCalls = 0;
      let docTableCalls = 0;

      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "projects") {
          const orderMock = vi.fn().mockResolvedValue({ data: mockProjects, error: null });
          const eqMock = vi.fn().mockReturnValue({ order: orderMock });
          return { select: vi.fn().mockReturnValue({ eq: eqMock }) };
        }
        if (table === "conversations") {
          convTableCalls += 1;
          const rangeMock = vi.fn().mockResolvedValue({
            data: [{ project_id: "p1" }, { project_id: "p1" }, { project_id: "p1" }],
            error: null,
          });
          const inMock = vi.fn().mockReturnValue({ range: rangeMock });
          return { select: vi.fn().mockReturnValue({ in: inMock }) };
        }
        if (table === "knowledge_documents") {
          docTableCalls += 1;
          const rangeMock = vi.fn().mockResolvedValue({
            data: [
              { project_id: "p1", size_bytes: 100 },
              { project_id: "p1", size_bytes: 200 },
              { project_id: "p2", size_bytes: 500 },
            ],
            error: null,
          });
          const inMock = vi.fn().mockReturnValue({ range: rangeMock });
          return { select: vi.fn().mockReturnValue({ in: inMock }) };
        }
        return {};
      });

      const result = await getUserProjects("u1");

      expect(convTableCalls).toBe(1);
      expect(docTableCalls).toBe(1);
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        ...toProject(mockProjects[0]),
        conversation_count: 3,
        document_count: 2,
        storage_bytes: 300,
      });
      expect(result[1]).toEqual({
        ...toProject(mockProjects[1]),
        conversation_count: 0,
        document_count: 1,
        storage_bytes: 500,
      });
    });

    it("should get a single project by id and return ProjectWithStats", async () => {
      const mockProject: Tables<"projects"> = {
        id: "p1",
        user_id: "u1",
        name: "Project 1",
        description: "Desc",
        icon: "🌟",
        color: "#123456",
        embedding_model: "gemini-embedding-2",
        created_at: "2026-01-01",
        updated_at: "2026-01-02",
      };

      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "projects") {
          const singleMock = vi.fn().mockResolvedValue({ data: mockProject, error: null });
          const eqUserMock = vi.fn().mockReturnValue({ single: singleMock });
          const eqIdMock = vi.fn().mockReturnValue({ eq: eqUserMock });
          return { select: vi.fn().mockReturnValue({ eq: eqIdMock }) };
        }
        if (table === "conversations") {
          const eqMock = vi.fn().mockResolvedValue({ count: 5, error: null });
          return { select: vi.fn().mockReturnValue({ eq: eqMock }) };
        }
        if (table === "knowledge_documents") {
          const eqMock = vi.fn().mockResolvedValue({
            data: [{ size_bytes: 500 }],
            error: null,
          });
          return { select: vi.fn().mockReturnValue({ eq: eqMock }) };
        }
        return {};
      });

      const result = await getProject("p1", "u1");

      expect(result).toEqual({
        ...toProject(mockProject),
        conversation_count: 5,
        document_count: 1,
        storage_bytes: 500,
      });
    });

    it("should return null if project not found", async () => {
      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "projects") {
          const singleMock = vi
            .fn()
            .mockResolvedValue({ data: null, error: new Error("Not found") });
          const eqUserMock = vi.fn().mockReturnValue({ single: singleMock });
          const eqIdMock = vi.fn().mockReturnValue({ eq: eqUserMock });
          return { select: vi.fn().mockReturnValue({ eq: eqIdMock }) };
        }
        return {};
      });

      const result = await getProject("not-exist", "u1");
      expect(result).toBeNull();
    });
  });

  describe("createProject (TC-EMB-04)", () => {
    it("should insert project with immutable embedding_model: 'gemini-embedding-2'", async () => {
      const mockCreatedRow: Tables<"projects"> = {
        id: "p-new",
        user_id: "u1",
        name: "New AI Project",
        description: "Description",
        icon: "📁",
        color: "#6366f1",
        embedding_model: "gemini-embedding-2",
        created_at: "2026-09-28T12:00:00Z",
        updated_at: "2026-09-28T12:00:00Z",
      };

      const singleMock = vi.fn().mockResolvedValue({ data: mockCreatedRow, error: null });
      const selectMock = vi.fn().mockReturnValue({ single: singleMock });
      const insertMock = vi.fn().mockReturnValue({ select: selectMock });

      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { rank: "basic" }, error: null }),
              }),
            }),
          };
        }
        if (table === "projects") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ count: 1, error: null }),
            }),
            insert: insertMock,
          };
        }
        return {};
      });

      const project = await createProject("u1", {
        name: "  New AI Project  ",
        description: "  Description  ",
      });

      expect(insertMock).toHaveBeenCalledWith({
        user_id: "u1",
        name: "New AI Project",
        description: "Description",
        icon: "📁",
        color: "#6366f1",
        embedding_model: "gemini-embedding-2",
      });

      expect(project.embedding_model).toBe("gemini-embedding-2");
      expect(project.name).toBe("New AI Project");
    });

    it("should reject project creation if limit reached", async () => {
      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { rank: "basic" }, error: null }),
              }),
            }),
          };
        }
        if (table === "projects") {
          // basic allows max 5
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ count: 5, error: null }),
            }),
          };
        }
        return {};
      });

      await expect(createProject("u1", { name: "Excess Project" })).rejects.toThrow(
        "Project limit reached"
      );
    });

    it("should handle duplicate project name error 23505", async () => {
      const singleMock = vi.fn().mockResolvedValue({
        data: null,
        error: { code: "23505", message: "duplicate key" },
      });
      const selectMock = vi.fn().mockReturnValue({ single: singleMock });
      const insertMock = vi.fn().mockReturnValue({ select: selectMock });

      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { rank: "admin" }, error: null }),
              }),
            }),
          };
        }
        if (table === "projects") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ count: 0, error: null }),
            }),
            insert: insertMock,
          };
        }
        return {};
      });

      await expect(createProject("u1", { name: "Duplicate Name" })).rejects.toThrow(
        "A project with this name already exists"
      );
    });
  });

  describe("updateProject", () => {
    it("should update project fields WITHOUT embedding_model in the payload", async () => {
      const mockUpdatedRow: Tables<"projects"> = {
        id: "p1",
        user_id: "u1",
        name: "Updated Project",
        description: "New description",
        icon: "⚡",
        color: "#10b981",
        embedding_model: "gemini-embedding-2",
        created_at: "2026-01-01",
        updated_at: "2026-09-28T12:00:00Z",
      };

      const singleMock = vi.fn().mockResolvedValue({ data: mockUpdatedRow, error: null });
      const selectMock = vi.fn().mockReturnValue({ single: singleMock });
      const eqUserMock = vi.fn().mockReturnValue({ select: selectMock });
      const eqIdMock = vi.fn().mockReturnValue({ eq: eqUserMock });
      const updateMock = vi.fn().mockReturnValue({ eq: eqIdMock });
      mockSupabaseFrom.mockReturnValue({ update: updateMock });

      const result = await updateProject("p1", "u1", {
        name: "  Updated Project  ",
        description: "  New description  ",
        icon: "⚡",
        color: "#10b981",
      });

      // Assert payload passed to update
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Updated Project",
          description: "New description",
          icon: "⚡",
          color: "#10b981",
          updated_at: expect.any(String),
        })
      );

      // Verify embedding_model was NOT included in updates payload
      const payload = updateMock.mock.calls[0][0];
      expect(payload).not.toHaveProperty("embedding_model");

      expect(result.name).toBe("Updated Project");
      expect(result.embedding_model).toBe("gemini-embedding-2");
    });

    it("TC-A3-03: maps PGRST116 to 404 NotFoundError and 23505 to 400 ValidationError", async () => {
      mockSupabaseFrom.mockReturnValue({
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: null,
                  error: { code: "PGRST116", message: "no rows" },
                }),
              }),
            }),
          }),
        }),
      });
      await expect(updateProject("missing", "u1", { name: "X" })).rejects.toMatchObject({
        statusCode: 404,
      });

      mockSupabaseFrom.mockReturnValue({
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi
                  .fn()
                  .mockResolvedValue({ data: null, error: { code: "23505", message: "dup" } }),
              }),
            }),
          }),
        }),
      });
      await expect(updateProject("p1", "u1", { name: "Dup" })).rejects.toMatchObject({
        statusCode: 400,
      });
    });
  });

  describe("deleteProject", () => {
    it("should cascade-delete user conversations via DI (ignoring NotFoundError), delete project, and invalidate cache after project delete (D10-F06)", async () => {
      const callOrder: string[] = [];
      const convEqUserDeleteMock = vi.fn().mockImplementation(async () => {
        callOrder.push("conversations.delete");
        return { error: null };
      });
      const convEqPrjDeleteMock = vi.fn().mockReturnValue({ eq: convEqUserDeleteMock });
      const convDeleteMock = vi.fn().mockReturnValue({ eq: convEqPrjDeleteMock });
      const convUpdateMock = vi.fn();

      const convSelectEqUserMock = vi.fn().mockResolvedValue({
        data: [{ id: "conv-1" }, { id: "conv-race-404" }],
        error: null,
      });
      const convSelectEqPrjMock = vi.fn().mockReturnValue({ eq: convSelectEqUserMock });

      const prjEqUserMock = vi.fn().mockImplementation(async () => {
        callOrder.push("projects.delete");
        return { error: null };
      });
      const prjEqIdMock = vi.fn().mockReturnValue({ eq: prjEqUserMock });
      const prjDeleteMock = vi.fn().mockReturnValue({ eq: prjEqIdMock });

      mockInvalidateConversationsCache.mockImplementation(async () => {
        callOrder.push("cache.invalidate");
      });

      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          return {
            update: convUpdateMock,
            delete: convDeleteMock,
            select: vi.fn().mockReturnValue({
              eq: convSelectEqPrjMock,
            }),
          };
        }
        if (table === "projects") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: "prj-del" },
                    error: null,
                  }),
                }),
              }),
            }),
            delete: prjDeleteMock,
          };
        }
        return {};
      });

      const { NotFoundError } = await import("@/lib/utils/errors");
      const deleteConversationById = vi.fn(async (_uid: string, cid: string) => {
        callOrder.push(`di:${cid}`);
        if (cid === "conv-race-404") {
          throw new NotFoundError("Conversation");
        }
      });

      await deleteProject("prj-del", "user-del", { deleteConversationById });

      // Never unlinks conversations to project_id = null
      expect(convUpdateMock).not.toHaveBeenCalled();

      // Invokes DI cascade delete for every conversation (tolerating NotFoundError)
      expect(deleteConversationById).toHaveBeenCalledWith("user-del", "conv-1");
      expect(deleteConversationById).toHaveBeenCalledWith("user-del", "conv-race-404");

      // Sweeps conversations with fail-closed DELETE scoped to project_id AND user_id
      expect(convDeleteMock).toHaveBeenCalled();
      expect(convEqPrjDeleteMock).toHaveBeenCalledWith("project_id", "prj-del");
      expect(convEqUserDeleteMock).toHaveBeenCalledWith("user_id", "user-del");

      // Deletes project and invalidates Redis cache AFTER project delete
      expect(prjDeleteMock).toHaveBeenCalled();
      expect(prjEqIdMock).toHaveBeenCalledWith("id", "prj-del");
      expect(prjEqUserMock).toHaveBeenCalledWith("user_id", "user-del");
      expect(mockInvalidateConversationsCache).toHaveBeenCalledWith("user-del");
      expect(callOrder.indexOf("projects.delete")).toBeLessThan(
        callOrder.indexOf("cache.invalidate")
      );
      expect(callOrder.indexOf("conversations.delete")).toBeLessThan(
        callOrder.indexOf("projects.delete")
      );
    });

    it("should fail closed without deleting project when deleteConversationById throws a non-404 error", async () => {
      const prjDeleteMock = vi.fn();
      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ data: [{ id: "conv-1" }], error: null }),
              }),
            }),
          };
        }
        if (table === "projects") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: { id: "prj-del" }, error: null }),
                }),
              }),
            }),
            delete: prjDeleteMock,
          };
        }
        return {};
      });

      const deleteConversationById = vi.fn().mockRejectedValueOnce(new Error("DB boom"));
      await expect(
        deleteProject("prj-del", "user-del", { deleteConversationById })
      ).rejects.toThrow("DB boom");
      expect(prjDeleteMock).not.toHaveBeenCalled();
    });

    it("should throw NotFoundError when project does not exist or is not owned by user", async () => {
      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "projects") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
          };
        }
        return {};
      });

      await expect(deleteProject("prj-del", "user-del")).rejects.toThrow("Project not found");
    });
  });

  describe("canAddStorageToProject", () => {
    it("should calculate remaining storage using head count + get_project_storage_bytes RPC", async () => {
      mockSupabaseRpc.mockResolvedValue({ data: 1 * 1024 * 1024, error: null });
      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { rank: "basic" }, error: null }),
              }),
            }),
          };
        }
        if (table === "knowledge_documents") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                count: 1,
                error: null,
              }),
            }),
          };
        }
        return {};
      });

      // Basic tier limit is 5MB
      const checkAllowed = await canAddStorageToProject("p1", "u1", 3 * 1024 * 1024); // +3MB = 4MB <= 5MB
      expect(checkAllowed.allowed).toBe(true);
      expect(checkAllowed.currentBytes).toBe(1 * 1024 * 1024);
      expect(mockSupabaseRpc).toHaveBeenCalledWith("get_project_storage_bytes", {
        p_project_id: "p1",
        p_user_id: "u1",
      });

      const checkExceeded = await canAddStorageToProject("p1", "u1", 5 * 1024 * 1024); // +5MB = 6MB > 5MB
      expect(checkExceeded.allowed).toBe(false);
    });

    it("falls back to knowledge_documents sum when RPC errors and fails closed (503) if fallback fails (D3-F08)", async () => {
      mockSupabaseRpc.mockResolvedValue({
        data: null,
        error: { code: "PGRST202", message: "missing" },
      });
      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { rank: "basic" }, error: null }),
              }),
            }),
          };
        }
        if (table === "knowledge_documents") {
          return {
            select: vi.fn((cols: string) => ({
              eq: vi
                .fn()
                .mockResolvedValue(
                  cols === "*"
                    ? { count: 1, error: null }
                    : { data: [{ size_bytes: 4 * 1024 * 1024 }], error: null }
                ),
            })),
          };
        }
        return {};
      });

      const checkFallback = await canAddStorageToProject("p1", "u1", 2 * 1024 * 1024);
      expect(checkFallback.allowed).toBe(false);
      expect(checkFallback.currentBytes).toBe(4 * 1024 * 1024);

      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { rank: "basic" }, error: null }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            eq: vi
              .fn()
              .mockResolvedValue({ data: null, count: null, error: { message: "db down" } }),
          }),
        };
      });

      await expect(canAddStorageToProject("p1", "u1", 1024)).rejects.toMatchObject({
        statusCode: 503,
      });
    });
  });
});
