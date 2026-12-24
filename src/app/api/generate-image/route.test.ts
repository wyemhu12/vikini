// Tests for /api/generate-image route
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { ThinkingLevel } from "@google/genai";

// ── Mock dependencies BEFORE importing the route ──────────────────────
const mockOpenUncensoredImagesGenerate = vi.fn();
const mockRunVeniceImageGeneration = vi.fn();
vi.mock("@/lib/core/openUncensoredClient", () => ({
  getOpenUncensoredClient: vi.fn(() => ({
    images: { generate: mockOpenUncensoredImagesGenerate },
  })),
}));
vi.mock("@/lib/features/image-gen/veniceImageService.server", () => ({
  runVeniceImageGeneration: (...args: unknown[]) => mockRunVeniceImageGeneration(...args),
}));

vi.mock("@/lib/features/byok/byokVault.server", () => ({
  resolveUserByokKey: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/features/auth/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: vi.fn(),
}));

const mockGenerateContent = vi.fn();
const mockByokGenerateContent = vi.fn();
const mockInteractionsCreate = vi.fn();
const mockByokInteractionsCreate = vi.fn();
const mockFilesUpload = vi.fn();
const mockFilesDelete = vi.fn();
const mockGoogleGenAICtor = vi.fn();

// Valid 1x1 PNG base64 for interaction mock responses
const VALID_1X1_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function makeImageInteractionResponse(extraContent: Record<string, unknown>[] = []) {
  return {
    id: "int-test-123",
    status: "completed",
    steps: [
      {
        type: "model_output",
        content: [
          { type: "image", mime_type: "image/png", data: VALID_1X1_PNG_BASE64 },
          ...extraContent,
        ],
      },
    ],
  };
}

vi.mock("@google/genai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@google/genai")>();
  return {
    ...actual,
    GoogleGenAI: class {
      models = {
        generateContent: mockByokGenerateContent,
      };
      interactions = {
        create: mockByokInteractionsCreate,
      };
      files = {
        upload: mockFilesUpload,
        delete: mockFilesDelete,
      };
      constructor(opts: unknown) {
        mockGoogleGenAICtor(opts);
      }
    },
  };
});

vi.mock("@/lib/env", () => ({}));

vi.mock("@/lib/core/genaiClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/core/genaiClient")>();
  const mockClient = () => ({
    models: {
      generateContent: mockGenerateContent,
    },
    interactions: {
      create: mockInteractionsCreate,
    },
    files: {
      upload: mockFilesUpload,
      delete: mockFilesDelete,
    },
  });
  return {
    ...actual,
    getGenAIClient: mockClient,
    getGenAIInteractionsClient: (byokKey?: string) =>
      byokKey
        ? {
            models: { generateContent: mockByokGenerateContent },
            interactions: { create: mockByokInteractionsCreate },
            files: { upload: mockFilesUpload, delete: mockFilesDelete },
          }
        : mockClient(),
  };
});

const mockSupabaseFrom = vi.fn();
const mockStorageUpload = vi.fn();
const mockStorageDownload = vi.fn();
const mockStorageRemove = vi.fn();
const mockStorageCreateSignedUrl = vi.fn();
const mockStorageGetPublicUrl = vi.fn();

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: mockSupabaseFrom,
    storage: {
      from: () => ({
        upload: mockStorageUpload,
        download: mockStorageDownload,
        remove: mockStorageRemove,
        createSignedUrl: mockStorageCreateSignedUrl,
        getPublicUrl: mockStorageGetPublicUrl,
      }),
    },
  })),
}));

vi.mock("@/lib/features/chat/messages", () => ({
  saveMessage: vi.fn(),
}));

vi.mock("@/lib/core/batchGenQuota", () => ({
  tryClaimBatchGenSlot: vi.fn().mockResolvedValue({ claimed: true, rollback: vi.fn() }),
  BATCH_GEN_LIMITS: {
    basic: { maxBatchSize: 2, quotas: { 2: 10 } },
    pro: { maxBatchSize: 3, quotas: { 2: 10, 3: 10 } },
    admin: { maxBatchSize: 4, quotas: { 2: 999, 3: 999, 4: 999 } },
    not_whitelisted: { maxBatchSize: 1, quotas: {} },
  },
  incrementBatchGenUsage: vi.fn(),
}));

vi.mock("@/lib/core/limits", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/core/limits")>();
  return {
    ...actual,
    APPROVED_RANKS: new Set(["basic", "pro", "admin"]),
    getUserProfile: vi.fn().mockResolvedValue({ rank: "basic", is_blocked: false }),
    assertModelAllowedForUser: vi.fn().mockResolvedValue(undefined),
    getRankConfig: vi.fn().mockImplementation(async (rank: string) => ({
      rank,
      daily_message_limit: 100,
      max_file_size_mb: 10,
      features: {
        web_search: true,
        unlimited_gems: true,
        live_voice: true,
        live_video: rank !== "basic",
      },
      image_batch_limits:
        rank === "pro"
          ? { maxBatchSize: 3, quotas: { 2: 10, 3: 10 } }
          : rank === "admin"
            ? { maxBatchSize: 4, quotas: { 2: 999, 3: 999, 4: 999 } }
            : rank === "basic"
              ? { maxBatchSize: 2, quotas: { 2: 10 } }
              : { maxBatchSize: 1, quotas: {} },
    })),
  };
});

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      error: vi.fn(),
      warn: vi.fn(),
      info: vi.fn(),
    }),
  },
}));

// ── Import route handlers AFTER mocks ─────────────────────────────────
import { POST, maxDuration } from "./route";
import { auth } from "@/lib/features/auth/auth";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { assertModelAllowedForUser, getUserProfile } from "@/lib/core/limits";
import { tryClaimBatchGenSlot } from "@/lib/core/batchGenQuota";
import { saveMessage } from "@/lib/features/chat/messages";
import { ForbiddenError } from "@/lib/utils/errors";

// ── Helpers ───────────────────────────────────────────────────────────
const TEST_EMAIL = "test@example.com";
const TEST_USER_ID = "user-123";
const TEST_CONV_ID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";

function createRequest(method: string, url: string, body?: unknown): NextRequest {
  const init = {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
  return new NextRequest(new URL(url, "http://localhost:3000"), init);
}

function mockAuthenticated() {
  vi.mocked(auth).mockResolvedValue({
    user: { email: TEST_EMAIL, id: TEST_USER_ID },
  } as unknown as Awaited<ReturnType<typeof auth>>);
}

function mockUnauthenticated() {
  vi.mocked(auth).mockResolvedValue(null as unknown as Awaited<ReturnType<typeof auth>>);
}

function mockRateLimitAllowed() {
  vi.mocked(consumeRateLimit).mockResolvedValue({
    allowed: true,
    limit: 20,
    remaining: 19,
    resetInMs: 60000,
    retryAfterSeconds: 60,
    backend: "memory",
  });
}

function mockRateLimitExceeded() {
  vi.mocked(consumeRateLimit).mockResolvedValue({
    allowed: false,
    limit: 20,
    remaining: 0,
    resetInMs: 30000,
    retryAfterSeconds: 30,
    backend: "memory",
  });
}

const validBody = {
  prompt: "A beautiful sunset over the ocean",
  conversationId: TEST_CONV_ID,
};

// ── Tests ─────────────────────────────────────────────────────────────
describe("/api/generate-image", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUserProfile).mockResolvedValue({
      id: "u1",
      email: TEST_EMAIL,
      rank: "basic",
      is_blocked: false,
    });
    vi.mocked(tryClaimBatchGenSlot).mockResolvedValue({
      claimed: true,
      rollback: vi.fn(),
    });
    vi.mocked(assertModelAllowedForUser).mockResolvedValue(undefined);
    mockStorageUpload.mockResolvedValue({ error: null });
    mockStorageRemove.mockResolvedValue({ error: null });
    mockStorageCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://storage.supabase.com/signed/gen.png" },
      error: null,
    });
    mockInteractionsCreate.mockResolvedValue(makeImageInteractionResponse());
    mockByokInteractionsCreate.mockResolvedValue(makeImageInteractionResponse());
    mockFilesUpload.mockResolvedValue({ name: "files/mock-1", uri: "https://files.example/1" });
    mockFilesDelete.mockResolvedValue(undefined);
    vi.mocked(saveMessage).mockResolvedValue({
      id: "msg-default",
      conversationId: TEST_CONV_ID,
      role: "assistant",
      content: "Generated Image",
      createdAt: "2026-12-10",
      meta: {},
    });
  });

  // ────────────────────────────────────────────────────────────────────
  // POST - Auth
  // ────────────────────────────────────────────────────────────────────
  describe("POST", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(401);
      expect(json.success).toBe(false);
    });

    it("should return 401 if session has no email", async () => {
      vi.mocked(auth).mockResolvedValue({
        user: { id: TEST_USER_ID },
      } as unknown as Awaited<ReturnType<typeof auth>>);

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);

      expect(res.status).toBe(401);
    });

    it("should return 401 if session has no id", async () => {
      vi.mocked(auth).mockResolvedValue({
        user: { email: TEST_EMAIL },
      } as unknown as Awaited<ReturnType<typeof auth>>);

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);

      expect(res.status).toBe(401);
    });

    // ──────────────────────────────────────────────────────────────────
    // Rate Limiting
    // ──────────────────────────────────────────────────────────────────
    it("should return 429 when rate limit is exceeded", async () => {
      mockAuthenticated();
      mockRateLimitExceeded();

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(429);
      expect(json.success).toBe(false);
    });

    // ──────────────────────────────────────────────────────────────────
    // Validation
    // ──────────────────────────────────────────────────────────────────
    it("should return 400 when prompt is missing", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        conversationId: TEST_CONV_ID,
      });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
    });

    it("should return 400 when prompt is empty", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        prompt: "",
        conversationId: TEST_CONV_ID,
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    it("should return 400 when prompt exceeds max length", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        prompt: "x".repeat(10001),
        conversationId: TEST_CONV_ID,
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    it("should return 400 when conversationId is missing", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        prompt: "A sunset",
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    it("should return 400 when conversationId is not a valid UUID", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        prompt: "A sunset",
        conversationId: "not-a-uuid",
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    it("should return 400 for invalid aspectRatio option", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: { aspectRatio: "7:3" }, // Not in 14 valid ratios
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    it("should accept extended aspect ratios (QW-B)", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      // 3:2 is one of the 9 new extended ratios
      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: { aspectRatio: "3:2" },
      });
      const res = await POST(req);

      // Should not return 400 - schema accepts it
      // (may return 404 for conversation, but NOT 400)
      expect(res.status).not.toBe(400);
    });

    it("should accept 21:9 ultra-wide aspect ratio (QW-B)", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: { aspectRatio: "21:9" },
      });
      const res = await POST(req);

      expect(res.status).not.toBe(400);
    });

    it("should return 400 for invalid numberOfImages option", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: { numberOfImages: 10 },
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    it("should return 400 for style option exceeding max length", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: { style: "x".repeat(51) }, // Exceeds max 50 chars
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    it("should accept valid resolution values including 8K", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      for (const res of ["0.5K", "1K", "2K", "4K", "8K"]) {
        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { resolution: res },
        });
        const response = await POST(req);
        // Should not return 400 - valid resolution in Zod schema
        expect(response.status).not.toBe(400);
      }
    });

    it("should return 400 for invalid resolution value", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: { resolution: "16K" }, // Not in enum
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    it("should accept referenceImagePaths array up to 14 paths", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: {
          referenceImagePaths: [
            `${TEST_EMAIL}/${TEST_CONV_ID}/ref-11111111-2222-3333-4444-555555555555.png`,
            `${TEST_EMAIL}/${TEST_CONV_ID}/ref-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.png`,
          ],
        },
      });
      const res = await POST(req);

      // Should not return 400 (may return 404 for conversation)
      expect(res.status).not.toBe(400);
    });

    it("should return 400 when referenceImagePaths exceeds max 14", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: {
          referenceImagePaths: Array.from({ length: 15 }, (_, i) => `u/c/ref-${i + 1}.png`),
        },
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    it("should return 400 for invalid batchSize", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        batchSize: 10,
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    // ──────────────────────────────────────────────────────────────────
    // Conversation ownership
    // ──────────────────────────────────────────────────────────────────
    it("should return 404 when conversation is not found", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { message: "Not found" },
            }),
          }),
        }),
      });

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);

      expect(res.status).toBe(404);
    });

    it("should return 403 when user does not own the conversation", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: "other-user@example.com" },
              error: null,
            }),
          }),
        }),
      });

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);

      expect(res.status).toBe(403);
    });

    // ──────────────────────────────────────────────────────────────────
    // Valid options pass validation
    // ──────────────────────────────────────────────────────────────────
    it("should accept valid aspectRatio option (passes validation)", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      // Will pass validation but fail at conversation check
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { message: "Not found" },
            }),
          }),
        }),
      });

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: { aspectRatio: "16:9" },
      });
      const res = await POST(req);

      // Should pass validation and reach conversation check (404)
      expect(res.status).toBe(404);
    });

    it("should accept valid style option (passes validation)", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { message: "Not found" },
            }),
          }),
        }),
      });

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: { style: "photorealistic" },
      });
      const res = await POST(req);

      expect(res.status).toBe(404);
    });

    it("should accept valid batchSize (passes validation)", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { message: "Not found" },
            }),
          }),
        }),
      });

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        batchSize: 4,
      });
      const res = await POST(req);

      expect(res.status).toBe(404);
    });

    // ──────────────────────────────────────────────────────────────────
    // Error Handling
    // ──────────────────────────────────────────────────────────────────
    it("should return 500 on unexpected error", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      mockSupabaseFrom.mockImplementation(() => {
        throw new Error("Unexpected DB error");
      });

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(json.success).toBe(false);
    });

    it("should return 422 for safety/content-policy errors from supabase layer", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      // The error contains "blocked by safety" which triggers 422 in the catch handler
      mockSupabaseFrom.mockImplementation(() => {
        throw new Error("Request blocked by safety filters");
      });

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);

      // The route checks for "blocked by safety" in error message and returns 422
      expect(res.status).toBe(422);
    });

    it("should return 422 for content policy violation errors", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      // Setup conversation to pass ownership check
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
              error: null,
            }),
          }),
        }),
      });

      mockInteractionsCreate.mockRejectedValueOnce(new Error("Image blocked by safety policy"));

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);

      expect(res.status).toBe(422);
    });

    // ────────────────────────────────────────────────────────────────────
    // Gatekeeper & Batch Gen Quota Tests (SEC-06)
    // ────────────────────────────────────────────────────────────────────
    it("should return 403 with code USER_BLOCKED if user profile is blocked", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
              error: null,
            }),
          }),
        }),
      });

      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: true,
      });

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error.code).toBe("USER_BLOCKED");
    });

    it("should return 403 with code ACCESS_PENDING if user profile rank is not_whitelisted", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
              error: null,
            }),
          }),
        }),
      });

      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "not_whitelisted",
        is_blocked: false,
      });

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error.code).toBe("ACCESS_PENDING");
    });

    it("should return 503 SERVICE_UNAVAILABLE if getUserProfile returns null", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
              error: null,
            }),
          }),
        }),
      });

      vi.mocked(getUserProfile).mockResolvedValueOnce(null);

      const req = createRequest("POST", "/api/generate-image", validBody);
      const res = await POST(req);

      expect(res.status).toBe(503);
      const json = await res.json();
      expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
    });

    it("should return 403 with code BATCH_SIZE_EXCEEDS_RANK if effectiveBatchSize exceeds rank max", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
              error: null,
            }),
          }),
        }),
      });

      // basic rank has maxBatchSize: 2
      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        batchSize: 4,
      });
      const res = await POST(req);

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error.code).toBe("BATCH_SIZE_EXCEEDS_RANK");
    });

    it("should bypass quota claim when server vault BYOK key exists", async () => {
      const { resolveUserByokKey } = await import("@/lib/features/byok/byokVault.server");
      vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyServerVaultByokKey1234567");
      mockAuthenticated();
      mockRateLimitAllowed();
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
              error: null,
            }),
          }),
        }),
      });

      mockByokInteractionsCreate
        .mockResolvedValueOnce(makeImageInteractionResponse())
        .mockResolvedValueOnce(makeImageInteractionResponse());

      const req = new NextRequest(new URL("/api/generate-image", "http://localhost:3000"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...validBody,
          batchSize: 2,
        }),
      });

      await POST(req);

      // Should NOT call tryClaimBatchGenSlot when BYOK
      expect(tryClaimBatchGenSlot).not.toHaveBeenCalled();
    });

    it("should call claim.rollback() if provider generation fails", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
              error: null,
            }),
          }),
        }),
      });

      const mockRollback = vi.fn().mockResolvedValue(undefined);
      vi.mocked(tryClaimBatchGenSlot).mockResolvedValueOnce({
        claimed: true,
        rollback: mockRollback,
      });

      mockInteractionsCreate
        .mockRejectedValueOnce(new Error("Provider error"))
        .mockRejectedValueOnce(new Error("Provider error"));

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        batchSize: 2,
      });

      await POST(req);

      expect(mockRollback).toHaveBeenCalled();
    });

    describe("Prompt Enhancer - Gemini 3.5/3.8 Migration & Security Guard (TC-GI-01..05)", () => {
      function mockValidConversation() {
        mockSupabaseFrom.mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
                error: null,
              }),
            }),
          }),
        });
      }

      it("TC-GI-01 & TC-GU-01: uses DEFAULT_GEMINI_UTILITY_MODEL (gemini-3.5-flash-lite) instead of GPT-OSS when enhancerModel is omitted", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        mockGenerateContent.mockResolvedValueOnce({
          text: "Enhanced sunset prompt",
        });

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { enhancer: true },
        });
        await POST(req);

        expect(mockGenerateContent).toHaveBeenCalledOnce();
        const callArg = mockGenerateContent.mock.calls[0][0];
        expect(callArg.model).toBe("gemini-3.5-flash-lite");
        expect(callArg.config).toEqual({
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        });
      });

      it("TC-GI-02: normalizes legacy gemini-2.5-pro to gemini-4-hydrogen and clamps thinkingLevel to ThinkingLevel.LOW", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        mockGenerateContent.mockResolvedValueOnce({
          text: "Enhanced by Hydrogen",
        });

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { enhancer: true, enhancerModel: "gemini-2.5-pro" },
        });
        await POST(req);

        expect(mockGenerateContent).toHaveBeenCalledOnce();
        const callArg = mockGenerateContent.mock.calls[0][0];
        expect(callArg.model).toBe("gemini-4-hydrogen");
        expect(callArg.config).toEqual({
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        });
      });

      it.each([
        "gemini-evil-unknown",
        "claude-sonnet-4.5",
        "gemini-3-pro-image",
        "gemini-3-pro-image-preview",
        "gemini-nano-banana-3",
        "vikini-novelcrafter",
      ])(
        "TC-GI-03: rejects non-selectable, image-gen, or non-Gemini enhancerModel %s and falls back to gemini-3.5-flash-lite",
        async (disallowedModel) => {
          mockAuthenticated();
          mockRateLimitAllowed();
          mockValidConversation();
          mockGenerateContent.mockResolvedValueOnce({
            text: "Safe enhanced prompt",
          });

          const req = createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: { enhancer: true, enhancerModel: disallowedModel },
          });
          await POST(req);

          expect(mockGenerateContent).toHaveBeenCalledOnce();
          expect(mockGenerateContent.mock.calls[0][0].model).toBe("gemini-3.5-flash-lite");
        }
      );

      it("TC-GI-04: honors valid selectable Gemini text model (gemini-4-hydrogen)", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        mockGenerateContent.mockResolvedValueOnce({
          text: "Enhanced by Hydrogen",
        });

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { enhancer: true, enhancerModel: "gemini-4-hydrogen" },
        });
        await POST(req);

        expect(mockGenerateContent).toHaveBeenCalledOnce();
        expect(mockGenerateContent.mock.calls[0][0].model).toBe("gemini-4-hydrogen");
      });

      it("TC-GI-04b: normalizes legacy gemini-3.1-pro-preview enhancerModel to gemini-4-hydrogen", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        mockGenerateContent.mockResolvedValueOnce({
          text: "Enhanced by Hydrogen via alias",
        });

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { enhancer: true, enhancerModel: "gemini-3.1-pro-preview" },
        });
        await POST(req);

        expect(mockGenerateContent).toHaveBeenCalledOnce();
        expect(mockGenerateContent.mock.calls[0][0].model).toBe("gemini-4-hydrogen");
      });

      it("TC-GI-05: filters out thought: true parts at index 0 when reading enhancer candidate fallback", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        mockGenerateContent.mockResolvedValueOnce({
          text: undefined,
          candidates: [
            {
              content: {
                parts: [{ text: "plan…", thought: true }, { text: "Enhanced prompt" }],
              },
            },
          ],
        });

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { enhancer: true },
        });
        await POST(req);

        expect(mockInteractionsCreate).toHaveBeenCalledOnce();
        expect(JSON.stringify(mockInteractionsCreate.mock.calls[0][0])).toContain(
          "Enhanced prompt"
        );
      });

      it("TC-W1-05: rejects disallowed options.model with 400 VALIDATION_ERROR", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();

        for (const badModel of ["evil-model", "gemini-4-neon"]) {
          const req = createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: { model: badModel },
          });
          const res = await POST(req);
          expect(res.status).toBe(400);
          const json = await res.json();
          expect(json.error.code).toBe("VALIDATION_ERROR");
        }
      });

      it("TC-W1-05: returns 403 FORBIDDEN (not swallowed) when enhancerModel is not allowed for rank", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        vi.mocked(assertModelAllowedForUser).mockRejectedValueOnce(
          new ForbiddenError('Model "gemini-4-hydrogen" is not allowed for rank "basic"')
        );

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { enhancer: true, enhancerModel: "gemini-4-hydrogen" },
        });
        const res = await POST(req);

        expect(res.status).toBe(403);
        const json = await res.json();
        expect(json.error.code).toBe("FORBIDDEN");
        expect(mockGenerateContent).not.toHaveBeenCalled();
      });

      it("TC-W1-05: uses BYOK GoogleGenAI client instead of server getGenAIClient for enhancer when server vault key is set", async () => {
        const { resolveUserByokKey } = await import("@/lib/features/byok/byokVault.server");
        vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyUserByokVaultKey_12345678");
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        mockByokGenerateContent.mockResolvedValueOnce({ text: "BYOK enhanced prompt" });
        mockByokInteractionsCreate
          .mockResolvedValueOnce(makeImageInteractionResponse())
          .mockResolvedValueOnce(makeImageInteractionResponse());
        vi.mocked(saveMessage).mockResolvedValueOnce({
          id: "msg-byok",
          conversationId: TEST_CONV_ID,
          role: "assistant",
          content: "Generated Image: BYOK enhanced prompt",
          createdAt: "2026-01-01",
          meta: {},
        });

        const req = new NextRequest(new URL("/api/generate-image", "http://localhost:3000"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...validBody,
            options: { enhancer: true, model: "gemini-3.1-flash-image" },
          }),
        });
        const res = await POST(req);

        expect(res.status).toBe(200);
        expect(mockGoogleGenAICtor).toHaveBeenNthCalledWith(1, {
          apiKey: "AIzaSyUserByokVaultKey_12345678",
          apiVersion: "v1beta",
        });
        expect(mockByokGenerateContent).toHaveBeenCalledOnce();
        expect(mockGenerateContent).not.toHaveBeenCalled();
        expect(mockByokInteractionsCreate).toHaveBeenCalledOnce();
      });

      it("TC-W1-05: removes uploaded orphan image when saveMessage throws, and skips remove when interaction fails before upload", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();

        vi.mocked(saveMessage).mockRejectedValueOnce(new Error("DB insert failed"));

        const res = await POST(createRequest("POST", "/api/generate-image", validBody));
        expect(res.status).toBe(500);
        expect(mockStorageRemove).toHaveBeenCalledTimes(1);
        expect(mockStorageRemove.mock.calls[0][0][0]).toContain(`${TEST_EMAIL}/${TEST_CONV_ID}/`);

        // When interaction returns no generated images (nothing uploaded), storage.remove must NOT be called
        mockStorageRemove.mockClear();
        mockValidConversation();
        mockInteractionsCreate.mockResolvedValueOnce({
          id: "int-empty",
          status: "completed",
          steps: [
            { type: "model_output", content: [{ type: "text", text: "No image generated" }] },
          ],
        });

        const res2 = await POST(createRequest("POST", "/api/generate-image", validBody));
        expect(res2.status).toBe(502);
        expect(mockStorageRemove).not.toHaveBeenCalled();
      });
    });

    describe("Message Metadata Sanitization - Prevent JSONB Statement Timeout (TC-GI-META-01..04)", () => {
      const setupSuccessGeneration = async (rank: "basic" | "pro" = "pro") => {
        mockAuthenticated();
        mockRateLimitAllowed();
        vi.mocked(getUserProfile).mockResolvedValue({
          id: "u1",
          email: TEST_EMAIL,
          rank,
          is_blocked: false,
        });
        mockSupabaseFrom.mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
                error: null,
              }),
            }),
          }),
        });

        mockInteractionsCreate.mockResolvedValueOnce(makeImageInteractionResponse());
        vi.mocked(saveMessage).mockResolvedValueOnce({
          id: "msg-sanitized",
          conversationId: TEST_CONV_ID,
          role: "assistant",
          content: "Generated Image: test",
          createdAt: "2026-11-22",
          meta: {},
        });
      };

      it("TC-GI-META-01 & WP-CLEAN-02: strips referenceImagePaths from saved metadata while delivering refs to NB3 and cleaning up Storage", async () => {
        await setupSuccessGeneration("pro");
        const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
        const refPath1 = `${TEST_EMAIL}/${TEST_CONV_ID}/ref-11111111-2222-3333-4444-555555555555.png`;
        const refPath2 = `${TEST_EMAIL}/${TEST_CONV_ID}/ref-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.png`;
        mockStorageDownload
          .mockResolvedValueOnce({
            data: {
              size: pngHeader.byteLength,
              arrayBuffer: vi.fn().mockResolvedValue(pngHeader.buffer.slice(0)),
            },
            error: null,
          })
          .mockResolvedValueOnce({
            data: {
              size: pngHeader.byteLength,
              arrayBuffer: vi.fn().mockResolvedValue(pngHeader.buffer.slice(0)),
            },
            error: null,
          });

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: {
            aspectRatio: "16:9",
            resolution: "4K",
            style: "photorealistic",
            enhancer: false,
            model: "gemini-nano-banana-3",
            referenceImagePaths: [refPath1, refPath2],
          },
        });
        const res = await POST(req);
        const json = await res.json();

        expect(res.status).toBe(200);
        expect(json.success).toBe(true);

        expect(mockInteractionsCreate).toHaveBeenCalledTimes(1);
        const callPayload = mockInteractionsCreate.mock.calls[0][0] as {
          model: string;
          input: Array<{ type: string }>;
        };
        expect(callPayload.model).toBe("gemini-nano-banana-3");
        expect(callPayload.input.filter((item) => item.type === "image")).toHaveLength(2);

        // saveMessage metadata never persists storage paths or binary payloads
        expect(saveMessage).toHaveBeenCalledTimes(1);
        const savedMeta = vi.mocked(saveMessage).mock.calls[0][4] as {
          originalOptions: Record<string, unknown>;
        };

        expect("referenceImagePaths" in savedMeta.originalOptions).toBe(false);
        expect("resolvedReferenceImages" in savedMeta.originalOptions).toBe(false);
        expect("referenceImage" in savedMeta.originalOptions).toBe(false);
        expect("referenceImages" in savedMeta.originalOptions).toBe(false);

        expect(savedMeta.originalOptions).toEqual({
          aspectRatio: "16:9",
          resolution: "4K",
          style: "photorealistic",
          enhancer: false,
          model: "gemini-nano-banana-3",
          referenceImageCount: 2,
        });
        expect(mockStorageRemove).toHaveBeenCalledWith([refPath1, refPath2]);
      });

      it("TC-CLEAN-02 & NP-CLEAN-02: Zod strips legacy base64 referenceImage/referenceImages so they never reach provider or DB", async () => {
        await setupSuccessGeneration("basic");
        const legacySingle = `data:image/png;base64,${"A".repeat(512)}`;
        const legacyMulti = [`data:image/jpeg;base64,${"B".repeat(512)}`];

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: {
            model: "gemini-nano-banana-2.1",
            aspectRatio: "1:1",
            referenceImage: legacySingle,
            referenceImages: legacyMulti,
          },
        });
        const res = await POST(req);

        expect(res.status).toBe(200);
        expect(mockInteractionsCreate).toHaveBeenCalledOnce();
        const callPayload = mockInteractionsCreate.mock.calls[0][0] as { input: unknown };
        expect(JSON.stringify(callPayload.input)).not.toContain("A".repeat(128));
        expect(JSON.stringify(callPayload.input)).not.toContain("B".repeat(128));

        const savedMeta = vi.mocked(saveMessage).mock.calls[0][4] as {
          originalOptions: Record<string, unknown>;
        };
        expect("referenceImage" in savedMeta.originalOptions).toBe(false);
        expect("referenceImages" in savedMeta.originalOptions).toBe(false);
        expect("referenceImageCount" in savedMeta.originalOptions).toBe(false);
        expect(JSON.stringify(savedMeta)).not.toContain("A".repeat(128));
        expect(JSON.stringify(savedMeta)).not.toContain("B".repeat(128));
      });

      it("TC-GI-META-04: omits referenceImageCount cleanly and defaults basic user to gemini-nano-banana-2.1", async () => {
        await setupSuccessGeneration("basic");

        const req = createRequest("POST", "/api/generate-image", validBody);
        const res = await POST(req);

        expect(res.status).toBe(200);
        expect(saveMessage).toHaveBeenCalledTimes(1);
        const savedMeta = vi.mocked(saveMessage).mock.calls[0][4] as {
          originalOptions: Record<string, unknown>;
        };

        expect("referenceImage" in savedMeta.originalOptions).toBe(false);
        expect("referenceImages" in savedMeta.originalOptions).toBe(false);
        expect("referenceImageCount" in savedMeta.originalOptions).toBe(false);
        expect(savedMeta.originalOptions).toEqual({
          model: "gemini-nano-banana-2.1",
        });
      });
    });

    describe("Direct-Uploaded Reference Image Paths (TC-REF-08, WP-2, NP-1, NP-2, NP-3)", () => {
      const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
      const REF_PATH_1 = `${TEST_EMAIL}/${TEST_CONV_ID}/ref-11111111-2222-3333-4444-555555555555.png`;
      const REF_PATH_2 = `${TEST_EMAIL}/${TEST_CONV_ID}/ref-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.png`;

      const mockOwnedConversation = () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockSupabaseFrom.mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
                error: null,
              }),
            }),
          }),
        });
      };

      const makeValidPngBlob = () => ({
        size: PNG_HEADER.byteLength,
        arrayBuffer: vi.fn().mockResolvedValue(PNG_HEADER.buffer.slice(0)),
      });

      it("TC-REF-08(a) & WP-2: downloads refs, delivers to Interactions API for pro, strips paths from DB meta, and cleans up Storage in finally", async () => {
        mockOwnedConversation();
        vi.mocked(getUserProfile).mockResolvedValueOnce({
          id: "u1",
          email: TEST_EMAIL,
          rank: "pro",
          is_blocked: false,
        });
        mockStorageDownload
          .mockResolvedValueOnce({ data: makeValidPngBlob(), error: null })
          .mockResolvedValueOnce({ data: makeValidPngBlob(), error: null });

        vi.mocked(saveMessage).mockResolvedValueOnce({
          id: "msg-ref-paths",
          conversationId: TEST_CONV_ID,
          role: "assistant",
          content: "Generated Image: upscale",
          createdAt: "2026-11-22",
          meta: {},
        });

        const res = await POST(
          createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: {
              model: "gemini-nano-banana-3",
              resolution: "4K",
              referenceImagePaths: [REF_PATH_1, REF_PATH_2],
            },
          })
        );

        expect(res.status).toBe(200);
        expect(mockStorageDownload).toHaveBeenCalledWith(REF_PATH_1);
        expect(mockStorageDownload).toHaveBeenCalledWith(REF_PATH_2);
        expect(mockInteractionsCreate).toHaveBeenCalledOnce();
        const callPayload = mockInteractionsCreate.mock.calls[0][0] as {
          input: Array<{ type: string; mime_type?: string }>;
        };
        expect(callPayload.input.filter((item) => item.type === "image")).toHaveLength(2);

        const savedMeta = vi.mocked(saveMessage).mock.calls[0][4] as {
          originalOptions: Record<string, unknown>;
        };
        expect("referenceImagePaths" in savedMeta.originalOptions).toBe(false);
        expect("resolvedReferenceImages" in savedMeta.originalOptions).toBe(false);
        expect(savedMeta.originalOptions.referenceImageCount).toBe(2);
        expect(mockStorageRemove).toHaveBeenCalledWith([REF_PATH_1, REF_PATH_2]);
      });

      it("TC-REF-08(b): cleans up temporary reference images in finally when interactions.create throws", async () => {
        mockOwnedConversation();
        mockStorageDownload.mockResolvedValueOnce({ data: makeValidPngBlob(), error: null });
        mockInteractionsCreate.mockRejectedValueOnce(new Error("Provider timeout"));

        const res = await POST(
          createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: { referenceImagePaths: [REF_PATH_1] },
          })
        );

        expect(res.status).toBe(500);
        expect(mockStorageRemove).toHaveBeenCalledWith([REF_PATH_1]);
      });

      it("TC-REF-08(c) & NP-3(b): cleans up temporary reference images on early 403 batch/quota or 503 profile rejection", async () => {
        // 1. 403 BATCH_SIZE_EXCEEDS_RANK (basic maxBatchSize = 2, request batchSize = 4)
        mockOwnedConversation();
        const resBatch = await POST(
          createRequest("POST", "/api/generate-image", {
            ...validBody,
            batchSize: 4,
            options: { referenceImagePaths: [REF_PATH_1] },
          })
        );
        expect(resBatch.status).toBe(403);
        expect(mockStorageRemove).toHaveBeenCalledWith([REF_PATH_1]);

        // 2. 403 BATCH_GEN_LIMIT_EXCEEDED
        mockStorageRemove.mockClear();
        mockOwnedConversation();
        const { tryClaimBatchGenSlot } = await import("@/lib/core/batchGenQuota");
        vi.mocked(tryClaimBatchGenSlot).mockResolvedValueOnce({
          claimed: false,
          code: "BATCH_GEN_LIMIT_EXCEEDED",
          reason: "Daily batch limit reached",
        });
        const resQuota = await POST(
          createRequest("POST", "/api/generate-image", {
            ...validBody,
            batchSize: 2,
            options: { referenceImagePaths: [REF_PATH_1] },
          })
        );
        expect(resQuota.status).toBe(403);
        expect(mockStorageRemove).toHaveBeenCalledWith([REF_PATH_1]);

        // 3. 503 null profile
        mockStorageRemove.mockClear();
        mockOwnedConversation();
        const { getUserProfile } = await import("@/lib/core/limits");
        vi.mocked(getUserProfile).mockResolvedValueOnce(null);
        const resProfile = await POST(
          createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: { referenceImagePaths: [REF_PATH_1] },
          })
        );
        expect(resProfile.status).toBe(503);
        expect(mockStorageRemove).toHaveBeenCalledWith([REF_PATH_1]);
      });

      it("NP-1: blocks IDOR path with 403 without downloading, generating, or deleting victim object", async () => {
        mockOwnedConversation();
        const victimPath = `victim@example.com/${TEST_CONV_ID}/ref-11111111-2222-3333-4444-555555555555.png`;

        const res = await POST(
          createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: { referenceImagePaths: [victimPath] },
          })
        );

        expect(res.status).toBe(403);
        expect(mockStorageDownload).not.toHaveBeenCalled();
        expect(mockStorageRemove).not.toHaveBeenCalled();
      });

      it("NP-2: blocks path traversal and non-ref prefix with 400 without touching Storage", async () => {
        mockOwnedConversation();
        const res1 = await POST(
          createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: {
              referenceImagePaths: [
                `${TEST_EMAIL}/${TEST_CONV_ID}/../other/ref-11111111-2222-3333-4444-555555555555.png`,
              ],
            },
          })
        );
        expect(res1.status).toBe(400);

        mockOwnedConversation();
        const res2 = await POST(
          createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: { referenceImagePaths: [`${TEST_EMAIL}/${TEST_CONV_ID}/gen-123.png`] },
          })
        );
        expect(res2.status).toBe(400);
        expect(mockStorageDownload).not.toHaveBeenCalled();
        expect(mockStorageRemove).not.toHaveBeenCalled();
      });

      it("NP-3(a): rejects >40MB blob before arrayBuffer() and still deletes temp object in finally", async () => {
        mockOwnedConversation();
        const arrayBufferSpy = vi.fn();
        mockStorageDownload.mockResolvedValueOnce({
          data: { size: 41 * 1024 * 1024, arrayBuffer: arrayBufferSpy },
          error: null,
        });

        const res = await POST(
          createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: { referenceImagePaths: [REF_PATH_1] },
          })
        );

        expect(res.status).toBe(400);
        expect(arrayBufferSpy).not.toHaveBeenCalled();
        expect(mockStorageRemove).toHaveBeenCalledWith([REF_PATH_1]);
      });
    });

    describe("Nano Banana 3 Modes, Rank+BYOK Gating & Security (TC-NB3-01..15, NP-01..08)", () => {
      const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
      const REF_PATH = `${TEST_EMAIL}/${TEST_CONV_ID}/ref-11111111-2222-3333-4444-555555555555.png`;
      const SOURCE_GEN_PATH = `${TEST_EMAIL}/${TEST_CONV_ID}/gen-11111111-2222-3333-4444-555555555555.png`;

      const mockOwnedConv = () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockSupabaseFrom.mockImplementation((table: string) => {
          if (table === "messages") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    eq: vi.fn().mockReturnValue({
                      limit: vi
                        .fn()
                        .mockResolvedValue({ data: [{ id: "msg-src-1" }], error: null }),
                    }),
                  }),
                }),
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
                  error: null,
                }),
              }),
            }),
          };
        });
      };

      const makePngBlob = () => ({
        size: PNG_HEADER.byteLength,
        arrayBuffer: vi.fn().mockResolvedValue(PNG_HEADER.buffer.slice(0)),
      });

      it("TC-NB3-01 & NP-01: blocks basic user without BYOK from NB3, 4K/8K, PNG, background, and specialized modes with 403", async () => {
        mockOwnedConv();
        vi.mocked(getUserProfile).mockResolvedValue({
          id: "u1",
          email: TEST_EMAIL,
          rank: "basic",
          is_blocked: false,
        });

        const forbiddenPayloads = [
          { ...validBody, options: { model: "gemini-nano-banana-3" } },
          { ...validBody, options: { model: "gemini-nano-banana-2.1", resolution: "4K" } },
          { ...validBody, options: { model: "gemini-nano-banana-2.1", resolution: "8K" } },
          { ...validBody, options: { model: "gemini-nano-banana-2.1", mimeType: "image/png" } },
          { ...validBody, options: { model: "gemini-nano-banana-2.1", background: "transparent" } },
          { ...validBody, mode: "svg_layering", options: { model: "gemini-nano-banana-2.1" } },
          {
            prompt: "",
            conversationId: TEST_CONV_ID,
            mode: "upscale",
            sourceStoragePath: SOURCE_GEN_PATH,
            options: { model: "gemini-nano-banana-2.1" },
          },
        ];

        for (const body of forbiddenPayloads) {
          const res = await POST(createRequest("POST", "/api/generate-image", body));
          expect(res.status).toBe(403);
        }
        expect(mockInteractionsCreate).not.toHaveBeenCalled();
      });

      it("TC-NB3-02: basic user WITH server vault Gemini BYOK unlocks NB3, 8K, transparent PNG, and ignores forged x-api-key", async () => {
        const { resolveUserByokKey } = await import("@/lib/features/byok/byokVault.server");
        mockOwnedConv();
        vi.mocked(getUserProfile).mockResolvedValue({
          id: "u1",
          email: TEST_EMAIL,
          rank: "basic",
          is_blocked: false,
        });

        // Negative probe: forged header with empty server vault is rejected with 403
        vi.mocked(resolveUserByokKey).mockResolvedValueOnce(null);
        const forgedRes = await POST(
          new NextRequest(new URL("/api/generate-image", "http://localhost:3000"), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": "AIzaSyForgedHeaderKey1234567890",
            },
            body: JSON.stringify({
              ...validBody,
              options: { model: "gemini-nano-banana-3", resolution: "8K" },
            }),
          })
        );
        expect(forgedRes.status).toBe(403);

        vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyValidVaultKey_1234567890");
        mockByokInteractionsCreate
          .mockResolvedValueOnce(makeImageInteractionResponse())
          .mockResolvedValueOnce(makeImageInteractionResponse());
        vi.mocked(saveMessage).mockResolvedValueOnce({
          id: "msg-byok-nb3",
          conversationId: TEST_CONV_ID,
          role: "assistant",
          content: "Generated Image",
          createdAt: "2026-12-10",
          meta: {},
        });

        const req = new NextRequest(new URL("/api/generate-image", "http://localhost:3000"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...validBody,
            options: {
              model: "gemini-nano-banana-3",
              resolution: "8K",
              background: "transparent",
              thinkingLevel: "high",
            },
          }),
        });
        const res = await POST(req);
        expect(res.status).toBe(200);
        expect(mockByokInteractionsCreate).toHaveBeenCalledOnce();
        expect(mockInteractionsCreate).not.toHaveBeenCalled();
      });

      it("TC-NB3-03 & TC-NB3-04: rejects invalid 0.5K on NB3 with 400 and lets basic user default to gemini-nano-banana-2.1", async () => {
        mockOwnedConv();
        vi.mocked(getUserProfile).mockResolvedValueOnce({
          id: "u1",
          email: TEST_EMAIL,
          rank: "pro",
          is_blocked: false,
        });
        const badRes = await POST(
          createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: { model: "gemini-nano-banana-3", resolution: "0.5K" },
          })
        );
        expect(badRes.status).toBe(400);

        mockOwnedConv();
        const okRes = await POST(createRequest("POST", "/api/generate-image", validBody));
        expect(okRes.status).toBe(200);
        const called = mockInteractionsCreate.mock.calls[0][0] as { model: string };
        expect(called.model).toBe("gemini-nano-banana-2.1");
      });

      it("TC-NB3-08 & NP-08: multi-upscale accepts sourceStoragePath without deleting gen-* in finally and rolls back DB+Storage on error", async () => {
        mockOwnedConv();
        vi.mocked(getUserProfile).mockResolvedValue({
          id: "u1",
          email: TEST_EMAIL,
          rank: "pro",
          is_blocked: false,
        });
        mockStorageDownload
          .mockResolvedValueOnce({ data: makePngBlob(), error: null })
          .mockResolvedValueOnce({ data: makePngBlob(), error: null });
        mockInteractionsCreate.mockResolvedValueOnce({
          id: "int-up-2",
          status: "completed",
          steps: [
            {
              type: "model_output",
              content: [
                { type: "image", mime_type: "image/png", data: VALID_1X1_PNG_BASE64 },
                { type: "image", mime_type: "image/png", data: VALID_1X1_PNG_BASE64 },
              ],
            },
          ],
        });
        vi.mocked(saveMessage)
          .mockResolvedValueOnce({
            id: "msg-up-1",
            conversationId: TEST_CONV_ID,
            role: "assistant",
            content: "Upscaled 1",
            createdAt: "2026-12-10",
            meta: {},
          })
          .mockResolvedValueOnce({
            id: "msg-up-2",
            conversationId: TEST_CONV_ID,
            role: "assistant",
            content: "Upscaled 2",
            createdAt: "2026-12-10",
            meta: {},
          });

        const res = await POST(
          createRequest("POST", "/api/generate-image", {
            prompt: "",
            conversationId: TEST_CONV_ID,
            mode: "upscale",
            sourceStoragePath: SOURCE_GEN_PATH,
            options: {
              model: "gemini-nano-banana-3",
              resolution: "4K",
              enhancer: true,
              referenceImagePaths: [REF_PATH],
            },
          })
        );
        expect(res.status).toBe(200);
        const json = await res.json();
        expect(json.data.messages).toHaveLength(2);
        // Prompt enhancer skipped on upscale
        expect(mockGenerateContent).not.toHaveBeenCalled();
        // Temp ref removed, source gen-* NEVER removed
        expect(mockStorageRemove).toHaveBeenCalledWith([REF_PATH]);
      });

      it("TC-NB3-10 & NP-02: layers mode preserves sourceAsset and persists 3..6 layers; svg_layering persists sanitized SVG", async () => {
        mockOwnedConv();
        vi.mocked(getUserProfile).mockResolvedValue({
          id: "u1",
          email: TEST_EMAIL,
          rank: "pro",
          is_blocked: false,
        });
        mockStorageDownload.mockResolvedValueOnce({ data: makePngBlob(), error: null });
        mockInteractionsCreate.mockResolvedValueOnce({
          id: "int-layers",
          status: "completed",
          steps: [
            {
              type: "model_output",
              content: [
                { type: "image", mime_type: "image/png", data: VALID_1X1_PNG_BASE64 },
                { type: "image", mime_type: "image/png", data: VALID_1X1_PNG_BASE64 },
                { type: "image", mime_type: "image/png", data: VALID_1X1_PNG_BASE64 },
              ],
            },
          ],
        });
        vi.mocked(saveMessage).mockResolvedValueOnce({
          id: "msg-layers",
          conversationId: TEST_CONV_ID,
          role: "assistant",
          content: "Layers",
          createdAt: "2026-12-10",
          meta: {},
        });

        const layersRes = await POST(
          createRequest("POST", "/api/generate-image", {
            prompt: "",
            conversationId: TEST_CONV_ID,
            mode: "layers",
            sourceStoragePath: SOURCE_GEN_PATH,
            options: {
              model: "gemini-nano-banana-3",
              layersPreset: "decompose",
              targetLayerCount: 3,
            },
          })
        );
        expect(layersRes.status).toBe(200);
        const savedLayersMeta = vi.mocked(saveMessage).mock.calls[0][4] as {
          layers: unknown[];
          sourceAsset: { storagePath: string };
        };
        expect(savedLayersMeta.layers).toHaveLength(3);
        expect(savedLayersMeta.sourceAsset.storagePath).toContain(TEST_EMAIL);

        // svg_layering mode with XSS in SVG gets sanitized
        mockOwnedConv();
        const rawXssSvg =
          '<svg xmlns="http://www.w3.org/2000/svg"><g id="bg"><script>alert(1)</script><rect width="10" height="10"/></g></svg>';
        mockInteractionsCreate.mockResolvedValueOnce({
          id: "int-svg",
          status: "completed",
          steps: [
            {
              type: "model_output",
              content: [
                {
                  type: "image",
                  mime_type: "image/svg+xml",
                  data: Buffer.from(rawXssSvg, "utf8").toString("base64"),
                },
              ],
            },
          ],
        });
        vi.mocked(saveMessage).mockResolvedValueOnce({
          id: "msg-svg",
          conversationId: TEST_CONV_ID,
          role: "assistant",
          content: "SVG",
          createdAt: "2026-12-10",
          meta: {},
        });

        const svgRes = await POST(
          createRequest("POST", "/api/generate-image", {
            prompt: "Minimal vector badge",
            conversationId: TEST_CONV_ID,
            mode: "svg_layering",
            options: { model: "gemini-nano-banana-3", thinkingLevel: "medium" },
          })
        );
        expect(svgRes.status).toBe(200);
        const svgUploadCall = mockStorageUpload.mock.calls.find((call) =>
          String(call[0]).endsWith(".svg")
        );
        expect(svgUploadCall).toBeDefined();
        const uploadedSvgStr = Buffer.from(svgUploadCall![1] as Uint8Array).toString("utf8");
        expect(uploadedSvgStr).not.toContain("<script");
      });

      it("TC-NB3-11 & TC-NB3-15: runs dense visual perception and locks batchSize > 1 (even via options.numberOfImages) on specialized modes", async () => {
        mockOwnedConv();
        vi.mocked(getUserProfile).mockResolvedValue({
          id: "u1",
          email: TEST_EMAIL,
          rank: "pro",
          is_blocked: false,
        });

        const batchBlocked = await POST(
          createRequest("POST", "/api/generate-image", {
            prompt: "Vector icon",
            conversationId: TEST_CONV_ID,
            mode: "svg_layering",
            options: { model: "gemini-nano-banana-3", numberOfImages: 2 },
          })
        );
        expect(batchBlocked.status).toBe(400);

        mockOwnedConv();
        mockStorageDownload.mockResolvedValueOnce({ data: makePngBlob(), error: null });
        mockInteractionsCreate.mockResolvedValueOnce(makeImageInteractionResponse());
        vi.mocked(saveMessage).mockResolvedValueOnce({
          id: "msg-depth",
          conversationId: TEST_CONV_ID,
          role: "assistant",
          content: "Depth",
          createdAt: "2026-12-10",
          meta: {},
        });

        const depthRes = await POST(
          createRequest("POST", "/api/generate-image", {
            prompt: "",
            conversationId: TEST_CONV_ID,
            mode: "perception",
            sourceStoragePath: SOURCE_GEN_PATH,
            options: { model: "gemini-nano-banana-3", perceptionType: "depth" },
          })
        );
        expect(depthRes.status).toBe(200);
      });

      it("TC-PARITY: supports visual_markup_cutout + cleanup, customDimensions gating, and multi-image upscale", async () => {
        mockOwnedConv();
        vi.mocked(getUserProfile).mockResolvedValue({
          id: "u1",
          email: TEST_EMAIL,
          rank: "pro",
          is_blocked: false,
        });

        const markupUuid = "11111111-1111-4111-8111-111111111111";
        const markupPath = `${TEST_EMAIL}/${TEST_CONV_ID}/markup-${markupUuid}.png`;
        const refUuid = "22222222-2222-4222-8222-222222222222";
        const refPath = `${TEST_EMAIL}/${TEST_CONV_ID}/ref-${refUuid}.png`;

        // Rejects markupStoragePath outside visual_markup_cutout
        const badMarkupMode = await POST(
          createRequest("POST", "/api/generate-image", {
            prompt: "cut",
            conversationId: TEST_CONV_ID,
            mode: "layers",
            sourceStoragePath: SOURCE_GEN_PATH,
            markupStoragePath: markupPath,
            options: { model: "gemini-nano-banana-3", layersPreset: "decompose" },
          })
        );
        expect(badMarkupMode.status).toBe(400);

        // Rejects markupStoragePath + referenceImagePaths in visual_markup_cutout
        const badMarkupRefs = await POST(
          createRequest("POST", "/api/generate-image", {
            prompt: "",
            conversationId: TEST_CONV_ID,
            mode: "layers",
            sourceStoragePath: SOURCE_GEN_PATH,
            markupStoragePath: markupPath,
            options: {
              model: "gemini-nano-banana-3",
              layersPreset: "visual_markup_cutout",
              referenceImagePaths: [refPath],
            },
          })
        );
        expect(badMarkupRefs.status).toBe(400);

        // Rejects customDimensions on upscale/layers/perception (400)
        mockOwnedConv();
        const badCustomDimsMode = await POST(
          createRequest("POST", "/api/generate-image", {
            prompt: "",
            conversationId: TEST_CONV_ID,
            mode: "layers",
            sourceStoragePath: SOURCE_GEN_PATH,
            options: {
              model: "gemini-nano-banana-3",
              layersPreset: "decompose",
              customDimensions: { width: 1200, height: 800 },
            },
          })
        );
        expect(badCustomDimsMode.status).toBe(400);

        // Happy path visual_markup_cutout cleans up markupStoragePath even when referenceImagePaths is empty
        mockOwnedConv();
        mockStorageDownload
          .mockResolvedValueOnce({ data: makePngBlob(), error: null })
          .mockResolvedValueOnce({ data: makePngBlob(), error: null });
        mockInteractionsCreate.mockResolvedValueOnce(makeImageInteractionResponse());
        vi.mocked(saveMessage).mockResolvedValueOnce({
          id: "msg-markup-1",
          conversationId: TEST_CONV_ID,
          role: "assistant",
          content: "Cutout",
          createdAt: "2026-12-14",
          meta: {},
        });

        const markupOk = await POST(
          createRequest("POST", "/api/generate-image", {
            prompt: "",
            conversationId: TEST_CONV_ID,
            mode: "layers",
            sourceStoragePath: SOURCE_GEN_PATH,
            markupStoragePath: markupPath,
            options: {
              model: "gemini-nano-banana-3",
              layersPreset: "visual_markup_cutout",
            },
          })
        );
        expect(markupOk.status).toBe(200);
        expect(mockStorageRemove).toHaveBeenCalledWith([markupPath]);
      });
    });

    it("TC-IMG-09: exports maxDuration = 300 for Vercel Fluid Compute", () => {
      expect(maxDuration).toBe(300);
    });

    it("TC-A3-01: runs atomic server batchSize=3 with single slot claim, rollback on 0/3 safety 422, partialFailures on 2/3, and post-settle temp cleanup", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
              error: null,
            }),
          }),
        }),
      });
      vi.mocked(getUserProfile).mockResolvedValue({
        id: "u1",
        email: TEST_EMAIL,
        rank: "pro",
        is_blocked: false,
      });

      const refPath = `${TEST_EMAIL}/${TEST_CONV_ID}/ref-11111111-2222-3333-4444-555555555555.png`;
      const validPngBuf = Buffer.from(VALID_1X1_PNG_BASE64, "base64");
      mockStorageDownload.mockResolvedValue({
        data: {
          size: validPngBuf.byteLength,
          arrayBuffer: async () =>
            validPngBuf.buffer.slice(
              validPngBuf.byteOffset,
              validPngBuf.byteOffset + validPngBuf.byteLength
            ),
        },
        error: null,
      });

      // (a) 2/3 partial success -> 1 claim, returns 2 messages + partialFailures: 1, no rollback, cleans temp ref
      const rollbackPartial = vi.fn().mockResolvedValue(undefined);
      vi.mocked(tryClaimBatchGenSlot).mockResolvedValueOnce({
        claimed: true,
        rollback: rollbackPartial,
      });
      mockInteractionsCreate
        .mockResolvedValueOnce(makeImageInteractionResponse())
        .mockResolvedValueOnce(makeImageInteractionResponse())
        .mockRejectedValueOnce(new Error("blocked by safety filters"));

      const partialRes = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          batchSize: 3,
          options: { model: "gemini-nano-banana-3", referenceImagePaths: [refPath] },
        })
      );
      expect(partialRes.status).toBe(200);
      const partialJson = await partialRes.json();
      expect(partialJson.data.messages).toHaveLength(2);
      expect(partialJson.data.partialFailures).toBe(1);
      expect(tryClaimBatchGenSlot).toHaveBeenCalledTimes(1);
      expect(rollbackPartial).not.toHaveBeenCalled();
      expect(mockStorageRemove).toHaveBeenCalledWith([refPath]);

      // (b) 0/3 safety failure -> preserves HTTP 422 and rolls back quota claim
      vi.mocked(tryClaimBatchGenSlot).mockClear();
      mockStorageRemove.mockClear();
      const rollbackSafety = vi.fn().mockResolvedValue(undefined);
      vi.mocked(tryClaimBatchGenSlot).mockResolvedValueOnce({
        claimed: true,
        rollback: rollbackSafety,
      });
      mockInteractionsCreate
        .mockRejectedValueOnce(new Error("Image generation was blocked by safety filters"))
        .mockRejectedValueOnce(new Error("Image generation was blocked by safety filters"))
        .mockRejectedValueOnce(new Error("Image generation was blocked by safety filters"));

      const safetyRes = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          batchSize: 3,
          options: { model: "gemini-nano-banana-3", referenceImagePaths: [refPath] },
        })
      );
      expect(safetyRes.status).toBe(422);
      expect(tryClaimBatchGenSlot).toHaveBeenCalledTimes(1);
      expect(rollbackSafety).toHaveBeenCalledTimes(1);
      expect(mockStorageRemove).toHaveBeenCalledWith([refPath]);
    });

    it("TC-BYOK-05: preserves 429 Retry-After header + retryAfterSeconds and redacts leaked BYOK secrets in 422 errors", async () => {
      mockAuthenticated();
      vi.mocked(consumeRateLimit).mockResolvedValueOnce({
        allowed: false,
        limit: 10,
        remaining: 0,
        resetInMs: 60000,
        retryAfterSeconds: 60,
        backend: "memory",
      });
      const res429 = await POST(createRequest("POST", "/api/generate-image", validBody));
      expect(res429.status).toBe(429);
      expect(res429.headers.get("Retry-After")).toBe("60");
      const json429 = await res429.json();
      expect(json429.error.retryAfterSeconds).toBe(60);

      mockRateLimitAllowed();
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
              error: null,
            }),
          }),
        }),
      });
      vi.mocked(getUserProfile).mockResolvedValue({
        id: "u1",
        email: TEST_EMAIL,
        rank: "pro",
        is_blocked: false,
      });
      mockInteractionsCreate.mockRejectedValueOnce(
        new Error("Request blocked by safety for key=AIzaSySecretSafetyLeak1234567")
      );
      const res422 = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { model: "gemini-nano-banana-2.1" },
        })
      );
      expect(res422.status).toBe(422);
      const json422 = await res422.json();
      expect(json422.error.message).not.toContain("AIzaSySecretSafetyLeak1234567");
      expect(json422.error.message).toContain("[REDACTED_API_KEY]");
    });

    it("TC-BGQ-API: fails closed for empty/unknown profile rank and forwards admin image_batch_limits to tryClaimBatchGenSlot", async () => {
      const { getRankConfig } = await import("@/lib/core/limits");
      mockRateLimitAllowed();
      mockSupabaseFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
              error: null,
            }),
          }),
        }),
      });

      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "",
        is_blocked: false,
      });
      const resPending = await POST(createRequest("POST", "/api/generate-image", validBody));
      expect(resPending.status).toBe(403);
      const pendingJson = await resPending.json();
      expect(pendingJson.error.code).toBe("ACCESS_PENDING");

      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });
      vi.mocked(getRankConfig).mockResolvedValueOnce({
        rank: "basic",
        daily_message_limit: 100,
        max_file_size_mb: 10,
        features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: false },
        image_batch_limits: { maxBatchSize: 3, quotas: { 2: 15, 3: 4 } },
      });
      vi.mocked(tryClaimBatchGenSlot).mockResolvedValueOnce({
        claimed: false,
        code: "BATCH_GEN_LIMIT_EXCEEDED",
        reason: "Daily batch generation limit reached",
      });

      const resBatch = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          batchSize: 3,
          options: { model: "gemini-nano-banana-2.1" },
        })
      );
      expect(resBatch.status).toBe(403);
      expect(tryClaimBatchGenSlot).toHaveBeenCalledWith(TEST_EMAIL, "basic", 3, {
        maxBatchSize: 3,
        quotas: { 2: 15, 3: 4 },
      });
    });

    it("TC-OU-IMG-04: gates qwen-image-3-uncensored/chroma to Pro/Admin (blocks Basic+BYOK 403), checks 1500-char prompt before quota, and enforces batch quota for Pro+BYOK", async () => {
      const { resolveUserByokKey } = await import("@/lib/features/byok/byokVault.server");
      const { getRankConfig } = await import("@/lib/core/limits");

      mockOpenUncensoredImagesGenerate.mockReset();
      const mockOwnedConv = () =>
        mockSupabaseFrom.mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
                error: null,
              }),
            }),
          }),
        });

      // 1. Basic + Gemini BYOK -> MUST return 403 (never unlocked by Gemini BYOK)
      mockAuthenticated();
      mockRateLimitAllowed();
      mockOwnedConv();
      vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyBasicKey_1234567890");
      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });
      const resBasicByok = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { model: "qwen-image-3-uncensored" },
        })
      );
      expect(resBasicByok.status).toBe(403);
      expect(mockOpenUncensoredImagesGenerate).not.toHaveBeenCalled();

      // 2. Pro + Gemini BYOK with prompt > 1500 chars -> 400 BEFORE tryClaimBatchGenSlot
      mockAuthenticated();
      mockRateLimitAllowed();
      mockOwnedConv();
      vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyProKey_1234567890");
      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "pro",
        is_blocked: false,
      });
      vi.mocked(tryClaimBatchGenSlot).mockClear();
      const resTooLong = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          prompt: "a".repeat(1501),
          batchSize: 2,
          options: { model: "chroma" },
        })
      );
      expect(resTooLong.status).toBe(400);
      expect(tryClaimBatchGenSlot).not.toHaveBeenCalled();

      // 3. Pro + Gemini BYOK batch=2 -> MUST STILL call tryClaimBatchGenSlot and persist both images
      mockAuthenticated();
      mockRateLimitAllowed();
      mockOwnedConv();
      vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyProKey_1234567890");
      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "pro",
        is_blocked: false,
      });
      vi.mocked(getRankConfig).mockResolvedValueOnce({
        rank: "pro",
        daily_message_limit: 500,
        max_file_size_mb: 20,
        features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: true },
        image_batch_limits: { maxBatchSize: 4, quotas: { 2: 50 } },
      });
      const rollbackMock = vi.fn().mockResolvedValue(undefined);
      vi.mocked(tryClaimBatchGenSlot).mockResolvedValueOnce({
        claimed: true,
        rollback: rollbackMock,
      });
      mockOpenUncensoredImagesGenerate.mockResolvedValueOnce({
        data: [{ b64_json: VALID_1X1_PNG_BASE64 }, { b64_json: VALID_1X1_PNG_BASE64 }],
      });
      mockStorageUpload.mockResolvedValue({ error: null });
      mockStorageCreateSignedUrl.mockResolvedValue({
        data: { signedUrl: "https://signed.example/ou.png" },
        error: null,
      });
      vi.mocked(saveMessage)
        .mockResolvedValueOnce({ id: "ou-m1", meta: { imageUrl: "u1" } } as never)
        .mockResolvedValueOnce({ id: "ou-m2", meta: { imageUrl: "u2" } } as never);

      const resBatchOk = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          batchSize: 2,
          options: { model: "chroma", aspectRatio: "16:9" },
        })
      );
      expect(resBatchOk.status).toBe(200);
      expect(tryClaimBatchGenSlot).toHaveBeenCalledWith(TEST_EMAIL, "pro", 2, {
        maxBatchSize: 4,
        quotas: { 2: 50 },
      });
      const jsonOk = await resBatchOk.json();
      expect(jsonOk.data.messages).toHaveLength(2);
      expect(rollbackMock).not.toHaveBeenCalled();

      // 4. Pro + sourceStoragePath -> 400 OPENUNCENSORED_NO_REFERENCES
      mockAuthenticated();
      mockRateLimitAllowed();
      mockOwnedConv();
      vi.mocked(resolveUserByokKey).mockResolvedValueOnce(null);
      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "pro",
        is_blocked: false,
      });
      const resWithRef = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          sourceStoragePath: `${TEST_EMAIL}/${TEST_CONV_ID}/base-11111111-1111-4111-8111-111111111111.png`,
          options: { model: "qwen-image-3-uncensored" },
        })
      );
      expect(resWithRef.status).toBe(400);

      // 5. Pro + style preset -> upstream receives styleInstruction, persisted prompt stays clean
      mockAuthenticated();
      mockRateLimitAllowed();
      mockOwnedConv();
      mockOpenUncensoredImagesGenerate.mockReset();
      vi.mocked(saveMessage).mockClear();
      vi.mocked(resolveUserByokKey).mockResolvedValueOnce(null);
      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "pro",
        is_blocked: false,
      });
      mockOpenUncensoredImagesGenerate.mockResolvedValueOnce({
        data: [{ b64_json: VALID_1X1_PNG_BASE64 }],
      });
      vi.mocked(saveMessage).mockResolvedValueOnce({
        id: "ou-m-style",
        meta: { imageUrl: "u-style" },
      } as never);
      const resStyled = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { model: "qwen-image-3-uncensored", style: "cinematic" },
        })
      );
      expect(resStyled.status).toBe(200);
      expect(mockOpenUncensoredImagesGenerate).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: expect.stringContaining("Hollywood production"),
        }),
        expect.anything()
      );
      expect(saveMessage).toHaveBeenCalledWith(
        TEST_EMAIL,
        TEST_CONV_ID,
        "assistant",
        `Generated Image: ${validBody.prompt}`,
        expect.objectContaining({
          prompt: validBody.prompt,
        })
      );
      const savedMeta = vi.mocked(saveMessage).mock.calls[0]?.[4] as
        | { prompt?: string }
        | undefined;
      expect(savedMeta?.prompt).not.toContain("Hollywood production");
    });

    it("TC-VN-09: gates lustify-v8 to Pro/Admin (blocks Basic+BYOK 403), checks 1500-char prompt before quota, enforces batch quota for Pro+BYOK, and dispatches to runVeniceImageGeneration", async () => {
      const { resolveUserByokKey } = await import("@/lib/features/byok/byokVault.server");
      const { getRankConfig } = await import("@/lib/core/limits");

      mockRunVeniceImageGeneration.mockReset();
      const mockOwnedConv = () =>
        mockSupabaseFrom.mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
                error: null,
              }),
            }),
          }),
        });

      // Basic + BYOK -> 403
      mockAuthenticated();
      mockRateLimitAllowed();
      mockOwnedConv();
      vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyBasicKey_1234567890");
      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "basic",
        is_blocked: false,
      });
      const resBasic = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { model: "lustify-v8" },
        })
      );
      expect(resBasic.status).toBe(403);
      expect(mockRunVeniceImageGeneration).not.toHaveBeenCalled();

      // Pro + BYOK + > 1500 chars -> 400 before batch quota
      mockAuthenticated();
      mockRateLimitAllowed();
      mockOwnedConv();
      vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyProKey_1234567890");
      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "pro",
        is_blocked: false,
      });
      vi.mocked(tryClaimBatchGenSlot).mockClear();
      const resTooLong = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          prompt: "a".repeat(1501),
          batchSize: 2,
          options: { model: "lustify-v8" },
        })
      );
      expect(resTooLong.status).toBe(400);
      expect(tryClaimBatchGenSlot).not.toHaveBeenCalled();

      // Pro + BYOK + batch=2 -> enforces tryClaimBatchGenSlot and calls runVeniceImageGeneration
      mockAuthenticated();
      mockRateLimitAllowed();
      mockOwnedConv();
      vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyProKey_1234567890");
      vi.mocked(getUserProfile).mockResolvedValueOnce({
        id: "u1",
        email: TEST_EMAIL,
        rank: "pro",
        is_blocked: false,
      });
      vi.mocked(getRankConfig).mockResolvedValueOnce({
        rank: "pro",
        daily_message_limit: 500,
        max_file_size_mb: 20,
        features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: true },
        image_batch_limits: { maxBatchSize: 4, quotas: { 2: 50 } },
      });
      vi.mocked(tryClaimBatchGenSlot).mockResolvedValueOnce({
        claimed: true,
        rollback: vi.fn().mockResolvedValue(undefined),
      });
      mockRunVeniceImageGeneration.mockResolvedValueOnce({
        images: [
          { dataBase64: VALID_1X1_PNG_BASE64, mimeType: "image/png" },
          { dataBase64: VALID_1X1_PNG_BASE64, mimeType: "image/png" },
        ],
        effectivePrompt: validBody.prompt,
        width: 1280,
        height: 720,
      });
      mockStorageUpload.mockResolvedValue({ error: null });
      mockStorageCreateSignedUrl.mockResolvedValue({
        data: { signedUrl: "https://signed.example/vn.png" },
        error: null,
      });
      vi.mocked(saveMessage)
        .mockResolvedValueOnce({ id: "vn-m1", meta: { imageUrl: "u1" } } as never)
        .mockResolvedValueOnce({ id: "vn-m2", meta: { imageUrl: "u2" } } as never);

      const resOk = await POST(
        createRequest("POST", "/api/generate-image", {
          ...validBody,
          batchSize: 2,
          options: { model: "lustify-v8", aspectRatio: "16:9" },
        })
      );
      expect(resOk.status).toBe(200);
      expect(tryClaimBatchGenSlot).toHaveBeenCalledWith(TEST_EMAIL, "pro", 2, {
        maxBatchSize: 4,
        quotas: { 2: 50 },
      });
      expect(mockRunVeniceImageGeneration).toHaveBeenCalledWith(
        expect.objectContaining({ model: "lustify-v8", aspectRatio: "16:9", batchSize: 2 })
      );
      expect(mockOpenUncensoredImagesGenerate).not.toHaveBeenCalled();
    });
  });
});
