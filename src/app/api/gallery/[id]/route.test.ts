// Tests for DELETE /api/gallery/[id]
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ============================================================================
// Mocks - declared BEFORE importing the route
// ============================================================================

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: vi.fn(),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: vi.fn(),
}));

// Chainable Supabase mock
const mockSingle = vi.fn();
const mockEqChain = vi.fn();
const mockDeleteEq = vi.fn();
const mockDelete = vi.fn(() => ({ eq: mockDeleteEq }));
const mockUpdateEq = vi.fn();
const mockUpdate = vi.fn(() => ({ eq: mockUpdateEq }));
const mockRefScanRange = vi.fn();
const mockStorageRemove = vi.fn();
const mockStorageCreateSignedUrl = vi.fn();

const mockSupabaseQuery = {
  select: vi.fn().mockReturnThis(),
  eq: mockEqChain,
  single: mockSingle,
};

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: vi.fn((table: string) => {
      if (table === "messages") {
        return {
          select: vi.fn((cols?: string) => {
            if (cols === "meta, conversations!messages_conversation_id_fkey!inner(user_id)") {
              return {
                eq: vi.fn().mockReturnValue({
                  not: vi.fn().mockReturnValue({
                    or: vi.fn().mockReturnValue({
                      order: vi.fn().mockReturnValue({
                        range: mockRefScanRange,
                      }),
                    }),
                  }),
                }),
              };
            }
            return {
              eq: vi.fn().mockReturnValue({
                single: mockSingle,
              }),
            };
          }),
          update: mockUpdate,
          delete: mockDelete,
        };
      }
      return mockSupabaseQuery;
    }),
    storage: {
      from: vi.fn(() => ({
        remove: mockStorageRemove,
        createSignedUrl: mockStorageCreateSignedUrl,
      })),
    },
  })),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    }),
  },
}));

// ============================================================================
// Imports - AFTER mocks
// ============================================================================

import { GET, DELETE } from "./route";
import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { AccessPendingError, UnauthorizedError } from "@/lib/utils/errors";

// ============================================================================
// Helpers
// ============================================================================

function createRequest(method: string, url: string): NextRequest {
  const init = {
    method,
    headers: { "Content-Type": "application/json" },
  };
  return new NextRequest(new URL(url, "http://localhost:3000"), init);
}

function mockAuth(session: unknown) {
  const email = (session as { user?: { email?: string } } | null | undefined)?.user?.email;
  if (!email) {
    vi.mocked(requireApprovedUser).mockRejectedValue(new UnauthorizedError());
    return;
  }
  vi.mocked(requireApprovedUser).mockResolvedValue({
    userId: email.toLowerCase(),
    rank: "pro",
  });
}

const VALID_MSG_ID = "a1b2c3d4-e5f6-7890-abcd-ef0123456789";
const AUTH_SESSION = { user: { email: "Test@Example.com", id: "user-1" } };

// ============================================================================
// Tests
// ============================================================================

describe("/api/gallery/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(consumeRateLimit).mockResolvedValue({
      allowed: true,
      limit: 30,
      remaining: 29,
      resetInMs: 60000,
      retryAfterSeconds: 60,
      backend: "memory",
    });
    mockStorageCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://storage.supabase.com/signed/fresh.png" },
      error: null,
    });
    mockUpdateEq.mockResolvedValue({ error: null });
    mockRefScanRange.mockResolvedValue({ data: [], error: null });
  });

  // --------------------------------------------------------------------------
  // GET Detail & Fresh Signed URLs
  // --------------------------------------------------------------------------
  describe("GET", () => {
    it("should reject unauthenticated (401), invalid UUID (400), rate limit (429), and IDOR (403)", async () => {
      mockAuth(null);
      const r401 = await GET(createRequest("GET", `/api/gallery/${VALID_MSG_ID}`), {
        params: Promise.resolve({ id: VALID_MSG_ID }),
      });
      expect(r401.status).toBe(401);

      vi.mocked(requireApprovedUser).mockRejectedValueOnce(new AccessPendingError());
      const rPending = await GET(createRequest("GET", `/api/gallery/${VALID_MSG_ID}`), {
        params: Promise.resolve({ id: VALID_MSG_ID }),
      });
      expect(rPending.status).toBe(403);
      expect(mockSingle).not.toHaveBeenCalled();

      mockAuth(AUTH_SESSION);
      vi.mocked(consumeRateLimit).mockResolvedValueOnce({
        allowed: false,
        limit: 30,
        remaining: 0,
        resetInMs: 42000,
        retryAfterSeconds: 42,
        backend: "memory",
      });
      const rDel429 = await DELETE(createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`), {
        params: Promise.resolve({ id: VALID_MSG_ID }),
      });
      expect(rDel429.status).toBe(429);
      expect(rDel429.headers.get("Retry-After")).toBe("42");
      expect(mockSingle).not.toHaveBeenCalled();

      mockAuth(AUTH_SESSION);
      const r400 = await GET(createRequest("GET", "/api/gallery/not-a-uuid"), {
        params: Promise.resolve({ id: "not-a-uuid" }),
      });
      expect(r400.status).toBe(400);

      vi.mocked(consumeRateLimit).mockResolvedValueOnce({
        allowed: false,
        limit: 30,
        remaining: 0,
        resetInMs: 30000,
        retryAfterSeconds: 30,
        backend: "memory",
      });
      const r429 = await GET(createRequest("GET", `/api/gallery/${VALID_MSG_ID}`), {
        params: Promise.resolve({ id: VALID_MSG_ID }),
      });
      expect(r429.status).toBe(429);

      mockSingle.mockResolvedValueOnce({
        data: {
          id: VALID_MSG_ID,
          meta: { imageUrl: "https://cdn/1.png" },
          conversation_id: "conv-1",
          conversations: { user_id: "victim@example.com" },
        },
        error: null,
      });
      const r403 = await GET(createRequest("GET", `/api/gallery/${VALID_MSG_ID}`), {
        params: Promise.resolve({ id: VALID_MSG_ID }),
      });
      expect(r403.status).toBe(403);
    });

    it("re-signs owned attachment, svgAsset (download), layers[], and ignores foreign prefix paths", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValueOnce({
        data: {
          id: VALID_MSG_ID,
          content: "Decomposed",
          created_at: "2026-12-10T00:00:00Z",
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
          meta: {
            studioMode: "layers",
            attachment: {
              url: "https://stale/main.png",
              storagePath: "test@example.com/c1/main.png",
            },
            svgAsset: {
              storagePath: "test@example.com/c1/vec.svg",
              layerCount: 2,
              hasPngPreview: true,
            },
            sourceAsset: {
              url: "https://stale/src.png",
              storagePath: "victim@example.com/c1/evil.png",
            },
            layers: [
              {
                index: 0,
                label: "Foreground",
                url: "https://stale/l0.png",
                storagePath: "test@example.com/c1/l0.png",
              },
            ],
          },
        },
        error: null,
      });

      const res = await GET(createRequest("GET", `/api/gallery/${VALID_MSG_ID}`), {
        params: Promise.resolve({ id: VALID_MSG_ID }),
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.item.url).toBe("https://storage.supabase.com/signed/fresh.png");
      expect(json.data.item.svgAsset.downloadUrl).toBe(
        "https://storage.supabase.com/signed/fresh.png"
      );
      expect(json.data.item.layers[0].url).toBe("https://storage.supabase.com/signed/fresh.png");
      // Foreign path must NEVER be passed to createSignedUrl
      const signedPaths = mockStorageCreateSignedUrl.mock.calls.map((c) => c[0]);
      expect(signedPaths).not.toContain("victim@example.com/c1/evil.png");
      expect(json.data.item.sourceAsset.url).toBe("");
    });

    it("extracts percent-encoded legacy attachments URL and rejects cross-user legacy URL (D3-F02)", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValueOnce({
        data: {
          id: VALID_MSG_ID,
          content: "Legacy",
          created_at: "2026-06-01T00:00:00Z",
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
          meta: {
            imageUrl:
              "https://proj.supabase.co/storage/v1/object/public/attachments/test%40example.com/c1/legacy.png",
            sourceAsset: {
              url: "https://proj.supabase.co/storage/v1/object/public/attachments/victim%40example.com/c1/stolen.png",
            },
          },
        },
        error: null,
      });

      const res = await GET(createRequest("GET", `/api/gallery/${VALID_MSG_ID}`), {
        params: Promise.resolve({ id: VALID_MSG_ID }),
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.item.url).toBe("https://storage.supabase.com/signed/fresh.png");
      expect(json.data.item.sourceAsset.url).toBe("");
      const signedPaths = mockStorageCreateSignedUrl.mock.calls.map((c) => c[0]);
      expect(signedPaths).toContain("test@example.com/c1/legacy.png");
      expect(signedPaths).not.toContain("victim@example.com/c1/stolen.png");
    });
  });

  // --------------------------------------------------------------------------
  // Auth
  // --------------------------------------------------------------------------
  describe("DELETE - Auth", () => {
    it("should return 401 when session is null", async () => {
      mockAuth(null);

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });
      const json = await res.json();

      expect(res.status).toBe(401);
      expect(json.success).toBe(false);
    });

    it("should return 401 when session has no user", async () => {
      mockAuth({ user: undefined });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });

      expect(res.status).toBe(401);
    });

    it("should return 401 when user has no email", async () => {
      mockAuth({ user: { id: "u1" } });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });

      expect(res.status).toBe(401);
    });
  });

  // --------------------------------------------------------------------------
  // Validation
  // --------------------------------------------------------------------------
  describe("DELETE - Validation", () => {
    it("should return 400 when message ID is empty or non-UUID", async () => {
      mockAuth(AUTH_SESSION);

      for (const badId of ["", "not-a-uuid"]) {
        const req = createRequest("DELETE", `/api/gallery/${badId}`);
        const res = await DELETE(req, { params: Promise.resolve({ id: badId }) });
        const json = await res.json();

        expect(res.status).toBe(400);
        expect(json.success).toBe(false);
      }
    });
  });

  // --------------------------------------------------------------------------
  // Happy path
  // --------------------------------------------------------------------------
  describe("DELETE - Happy path", () => {
    it("should delete message and clean up multi-asset storage paths (svgAsset, sourceAsset, layers)", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValueOnce({
        data: {
          id: VALID_MSG_ID,
          meta: {
            attachment: { storagePath: "test@example.com/c1/main.png" },
            svgAsset: { storagePath: "test@example.com/c1/vec.svg" },
            sourceAsset: { storagePath: "test@example.com/c1/src.png" },
            layers: [{ storagePath: "test@example.com/c1/l0.png" }],
          },
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
        },
        error: null,
      });
      mockDeleteEq.mockResolvedValueOnce({ error: null });

      const res = await DELETE(createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`), {
        params: Promise.resolve({ id: VALID_MSG_ID }),
      });
      expect(res.status).toBe(200);
      expect(mockStorageRemove).toHaveBeenCalledWith([
        "test@example.com/c1/main.png",
        "test@example.com/c1/vec.svg",
        "test@example.com/c1/src.png",
        "test@example.com/c1/l0.png",
      ]);
    });
    it("should delete message and return success", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValue({
        data: {
          id: VALID_MSG_ID,
          meta: null,
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
        },
        error: null,
      });
      mockDeleteEq.mockResolvedValue({ error: null });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.deleted).toBe(true);
    });

    it("should delete storage file when storagePath exists in meta", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValue({
        data: {
          id: VALID_MSG_ID,
          meta: { attachment: { storagePath: "test@example.com/uploads/img.png" } },
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
        },
        error: null,
      });
      mockStorageRemove.mockResolvedValue({ error: null });
      mockDeleteEq.mockResolvedValue({ error: null });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(mockStorageRemove).toHaveBeenCalledWith(["test@example.com/uploads/img.png"]);
    });

    it("should NOT delete storage file if storagePath belongs to another user (TC-SEC-01C)", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValue({
        data: {
          id: VALID_MSG_ID,
          meta: { attachment: { storagePath: "other@example.com/secret.png" } },
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
        },
        error: null,
      });
      mockDeleteEq.mockResolvedValue({ error: null });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(mockStorageRemove).not.toHaveBeenCalled();
    });

    it("should continue deletion even if storage removal fails", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValue({
        data: {
          id: VALID_MSG_ID,
          meta: { attachment: { storagePath: "test@example.com/uploads/img.png" } },
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
        },
        error: null,
      });
      mockStorageRemove.mockResolvedValue({ error: { message: "Storage error" } });
      mockDeleteEq.mockResolvedValue({ error: null });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });
      const json = await res.json();

      // Should still succeed because storage deletion is non-blocking
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
    });
    it("should delete DB row BEFORE storage file and still succeed if storage cleanup throws (TC-W2A-06)", async () => {
      mockAuth(AUTH_SESSION);
      const callOrder: string[] = [];
      mockSingle.mockResolvedValue({
        data: {
          id: VALID_MSG_ID,
          meta: { attachment: { storagePath: "test@example.com/uploads/img.png" } },
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
        },
        error: null,
      });
      mockDeleteEq.mockImplementationOnce(async () => {
        callOrder.push("db-delete");
        return { error: null };
      });
      mockStorageRemove.mockImplementationOnce(async () => {
        callOrder.push("storage-remove");
        throw new Error("Storage unavailable");
      });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(callOrder).toEqual(["db-delete", "storage-remove"]);
    });

    it("should NOT touch storage when DB delete fails (TC-W2A-06)", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValue({
        data: {
          id: VALID_MSG_ID,
          meta: { attachment: { storagePath: "test@example.com/uploads/img.png" } },
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
        },
        error: null,
      });
      mockDeleteEq.mockResolvedValueOnce({ error: { message: "DB error" } });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });

      expect(res.status).toBe(500);
      expect(mockStorageRemove).not.toHaveBeenCalled();
    });

    it("TC-15c: strips image metadata on mixed chat+image messages and preserves shared storage paths after Branch", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValueOnce({
        data: {
          id: VALID_MSG_ID,
          content: "Here is the sunset you requested!",
          meta: {
            imageUrl: "https://cdn/shared.png",
            prompt: "Sunset",
            originalOptions: { model: "qwen-image-3-uncensored" },
            attachment: { storagePath: "test@example.com/c1/shared.png" },
            generatedImages: [
              {
                url: "https://cdn/shared.png",
                storagePath: "test@example.com/c1/shared.png",
                prompt: "Sunset",
                model: "qwen-image-3-uncensored",
              },
              {
                url: "https://cdn/only.png",
                storagePath: "test@example.com/c1/only.png",
                prompt: "Moon",
                model: "chroma",
              },
            ],
            model: "deepseek-v4.1-flash-1214-uncensored-thinking",
          },
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
        },
        error: null,
      });
      mockRefScanRange.mockResolvedValueOnce({
        data: [
          {
            meta: {
              generatedImages: [{ storagePath: "test@example.com/c1/shared.png" }],
            },
          },
        ],
        error: null,
      });

      const res = await DELETE(createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`), {
        params: Promise.resolve({ id: VALID_MSG_ID }),
      });
      expect(res.status).toBe(200);
      expect(mockDelete).not.toHaveBeenCalled();
      expect(mockUpdate).toHaveBeenCalledWith({
        meta: { model: "deepseek-v4.1-flash-1214-uncensored-thinking" },
      });
      expect(mockStorageRemove).toHaveBeenCalledWith(["test@example.com/c1/only.png"]);
    });
  });

  // --------------------------------------------------------------------------
  // Not found / Forbidden
  // --------------------------------------------------------------------------
  describe("DELETE - Not found / Forbidden", () => {
    it("should return 404 when message is not found", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValue({ data: null, error: { message: "No rows" } });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });
      const json = await res.json();

      expect(res.status).toBe(404);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("NOT_FOUND");
    });

    it("should return 403 when user does not own the conversation", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValue({
        data: {
          id: VALID_MSG_ID,
          meta: null,
          conversation_id: "conv-1",
          conversations: { user_id: "other-user@example.com" },
        },
        error: null,
      });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });
      const json = await res.json();

      expect(res.status).toBe(403);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("FORBIDDEN");
    });
  });

  // --------------------------------------------------------------------------
  // Error handling
  // --------------------------------------------------------------------------
  describe("DELETE - Error handling", () => {
    it("should return 500 when message delete query fails", async () => {
      mockAuth(AUTH_SESSION);
      mockSingle.mockResolvedValue({
        data: {
          id: VALID_MSG_ID,
          meta: null,
          conversation_id: "conv-1",
          conversations: { user_id: "test@example.com" },
        },
        error: null,
      });
      mockDeleteEq.mockResolvedValue({ error: { message: "DB error" } });

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(json.success).toBe(false);
    });

    it("should return 500 when auth throws unexpected error", async () => {
      vi.mocked(requireApprovedUser).mockRejectedValueOnce(new Error("Auth service down"));

      const req = createRequest("DELETE", `/api/gallery/${VALID_MSG_ID}`);
      const res = await DELETE(req, { params: Promise.resolve({ id: VALID_MSG_ID }) });
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(json.success).toBe(false);
    });
  });
});
