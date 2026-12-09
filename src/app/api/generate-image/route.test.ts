// Tests for /api/generate-image route
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { ThinkingLevel } from "@google/genai";

// ── Mock dependencies BEFORE importing the route ──────────────────────
vi.mock("@/lib/features/auth/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: vi.fn(),
}));

const mockGenerateContent = vi.fn();
const mockByokGenerateContent = vi.fn();
const mockGoogleGenAICtor = vi.fn();

vi.mock("@google/genai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@google/genai")>();
  return {
    ...actual,
    GoogleGenAI: class {
      models = {
        generateContent: mockByokGenerateContent,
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
  return {
    ...actual,
    getGenAIClient: () => ({
      models: {
        generateContent: mockGenerateContent,
      },
    }),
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

vi.mock("@/lib/features/image-gen/core/ImageGenFactory", () => ({
  ImageGenFactory: {
    getProvider: vi.fn(),
  },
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

vi.mock("@/lib/core/limits", () => ({
  getUserProfile: vi.fn().mockResolvedValue({ rank: "basic", is_blocked: false }),
  assertModelAllowedForUser: vi.fn().mockResolvedValue(undefined),
}));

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

    it("should accept valid resolution values (QW-A)", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      for (const res of ["0.5K", "1K", "2K", "4K"]) {
        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { resolution: res },
        });
        const response = await POST(req);
        // Should not return 400 - valid resolution
        expect(response.status).not.toBe(400);
      }
    });

    it("should return 400 for invalid resolution value (QW-A)", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: { resolution: "8K" }, // Not in enum
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
    });

    it("should accept referenceImagePaths array up to 4 paths", async () => {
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

    it("should return 400 when referenceImagePaths exceeds max 4", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest("POST", "/api/generate-image", {
        ...validBody,
        options: {
          referenceImagePaths: [
            "u/c/ref-1.png",
            "u/c/ref-2.png",
            "u/c/ref-3.png",
            "u/c/ref-4.png",
            "u/c/ref-5.png", // 5th - exceeds max
          ],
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

      // Import ImageGenFactory to mock the provider
      const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
      vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
        generate: vi.fn().mockRejectedValue(new Error("Image blocked by safety policy")),
      } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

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

    it("should bypass quota claim if x-api-key header (BYOK) is present", async () => {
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

      const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
      vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
        generate: vi.fn().mockResolvedValue({
          images: [{ url: "https://example.com/image.png" }],
        }),
      } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

      const req = new NextRequest(new URL("/api/generate-image", "http://localhost:3000"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": "my-custom-byok-key",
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

      const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
      vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
        generate: vi.fn().mockRejectedValue(new Error("Provider error")),
      } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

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

        const generateSpy = vi.fn().mockResolvedValue({
          images: [{ url: "https://example.com/image.png" }],
        });
        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: generateSpy,
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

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

      it("TC-GI-02: normalizes legacy gemini-2.5-pro to gemini-3.8-flash and clamps thinkingLevel to ThinkingLevel.LOW", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        mockGenerateContent.mockResolvedValueOnce({
          text: "Enhanced by 3.8 Flash",
        });

        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: vi.fn().mockResolvedValue({
            images: [{ url: "https://example.com/image.png" }],
          }),
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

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

          const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
          vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
            generate: vi.fn().mockResolvedValue({
              images: [{ url: "https://example.com/image.png" }],
            }),
          } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

          const req = createRequest("POST", "/api/generate-image", {
            ...validBody,
            options: { enhancer: true, enhancerModel: disallowedModel },
          });
          await POST(req);

          expect(mockGenerateContent).toHaveBeenCalledOnce();
          expect(mockGenerateContent.mock.calls[0][0].model).toBe("gemini-3.5-flash-lite");
        }
      );

      it("TC-GI-04: honors valid selectable Gemini text model (gemini-3.8-flash)", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        mockGenerateContent.mockResolvedValueOnce({
          text: "Enhanced by 3.8 Flash",
        });

        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: vi.fn().mockResolvedValue({
            images: [{ url: "https://example.com/image.png" }],
          }),
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { enhancer: true, enhancerModel: "gemini-4-hydrogen" },
        });
        await POST(req);

        expect(mockGenerateContent).toHaveBeenCalledOnce();
        expect(mockGenerateContent.mock.calls[0][0].model).toBe("gemini-4-hydrogen");
      });

      it("TC-GI-04b: normalizes legacy gemini-3.1-pro-preview enhancerModel to gemini-3.8-flash", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        mockGenerateContent.mockResolvedValueOnce({
          text: "Enhanced by 3.8 Flash via alias",
        });

        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: vi.fn().mockResolvedValue({
            images: [{ url: "https://example.com/image.png" }],
          }),
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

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

        const generateSpy = vi.fn().mockResolvedValue({
          images: [{ url: "https://example.com/image.png" }],
        });
        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: generateSpy,
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: { enhancer: true },
        });
        await POST(req);

        expect(generateSpy).toHaveBeenCalledOnce();
        expect(generateSpy.mock.calls[0][0]).toBe("Enhanced prompt");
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

      it("TC-W1-05: uses BYOK GoogleGenAI client instead of server getGenAIClient for enhancer when x-api-key is set", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();
        mockByokGenerateContent.mockResolvedValueOnce({ text: "BYOK enhanced prompt" });

        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: vi.fn().mockResolvedValue([{ url: "data:image/png;base64,aGVsbG8=" }]),
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);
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
            "x-api-key": "user-byok-key-123",
          },
          body: JSON.stringify({
            ...validBody,
            options: { enhancer: true, model: "gemini-3.1-flash-image" },
          }),
        });
        const res = await POST(req);

        expect(res.status).toBe(200);
        expect(mockGoogleGenAICtor).toHaveBeenCalledWith({
          apiKey: "user-byok-key-123",
          apiVersion: "v1beta",
        });
        expect(mockByokGenerateContent).toHaveBeenCalledOnce();
        expect(mockGenerateContent).not.toHaveBeenCalled();
      });

      it("TC-W1-05: removes uploaded orphan image when saveMessage throws, and skips remove when storagePath is empty", async () => {
        mockAuthenticated();
        mockRateLimitAllowed();
        mockValidConversation();

        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: vi.fn().mockResolvedValue([{ url: "data:image/png;base64,aGVsbG8=" }]),
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);
        vi.mocked(saveMessage).mockRejectedValueOnce(new Error("DB insert failed"));

        const res = await POST(createRequest("POST", "/api/generate-image", validBody));
        expect(res.status).toBe(500);
        expect(mockStorageRemove).toHaveBeenCalledTimes(1);
        expect(mockStorageRemove.mock.calls[0][0][0]).toContain(`${TEST_EMAIL}/${TEST_CONV_ID}/`);

        // When storagePath is empty (no buffer uploaded), storage.remove must NOT be called
        mockStorageRemove.mockClear();
        mockValidConversation();
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: vi.fn().mockResolvedValue([{ url: "relative/no-upload.png" }]),
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);
        vi.mocked(saveMessage).mockRejectedValueOnce(new Error("DB insert failed"));

        const res2 = await POST(createRequest("POST", "/api/generate-image", validBody));
        expect(res2.status).toBe(500);
        expect(mockStorageRemove).not.toHaveBeenCalled();
      });
    });

    describe("Message Metadata Sanitization - Prevent JSONB Statement Timeout (TC-GI-META-01..04)", () => {
      const setupSuccessGeneration = async () => {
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

        const generateSpy = vi.fn().mockResolvedValue([{ url: "data:image/png;base64,aGVsbG8=" }]);
        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: generateSpy,
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

        vi.mocked(saveMessage).mockResolvedValueOnce({
          id: "msg-sanitized",
          conversationId: TEST_CONV_ID,
          role: "assistant",
          content: "Generated Image: test",
          createdAt: "2026-11-22",
          meta: {},
        });

        return { generateSpy };
      };

      it("TC-GI-META-01 & WP-CLEAN-02: strips referenceImagePaths from saved metadata while delivering resolvedReferenceImages and cleaning up Storage", async () => {
        const { generateSpy } = await setupSuccessGeneration();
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
            model: "gemini-3-pro-image",
            referenceImagePaths: [refPath1, refPath2],
          },
        });
        const res = await POST(req);
        const json = await res.json();

        expect(res.status).toBe(200);
        expect(json.success).toBe(true);

        // WP-CLEAN-02: provider receives 2 verified resolvedReferenceImages
        expect(generateSpy).toHaveBeenCalledTimes(1);
        const passedOpts = generateSpy.mock.calls[0][1] as {
          resolvedReferenceImages?: Array<{ mimeType: string; sizeBytes: number }>;
        };
        expect(passedOpts.resolvedReferenceImages).toHaveLength(2);
        expect(passedOpts.resolvedReferenceImages?.[0].mimeType).toBe("image/png");

        // saveMessage metadata never persists storage paths or binary payloads
        expect(saveMessage).toHaveBeenCalledTimes(1);
        const savedMeta = vi.mocked(saveMessage).mock.calls[0][4] as {
          originalOptions: Record<string, unknown>;
          metadata: { originalOptions: Record<string, unknown> };
        };

        expect("referenceImagePaths" in savedMeta.originalOptions).toBe(false);
        expect("resolvedReferenceImages" in savedMeta.originalOptions).toBe(false);
        expect("referenceImage" in savedMeta.originalOptions).toBe(false);
        expect("referenceImages" in savedMeta.originalOptions).toBe(false);
        expect("referenceImagePaths" in savedMeta.metadata.originalOptions).toBe(false);

        expect(savedMeta.originalOptions).toEqual({
          aspectRatio: "16:9",
          resolution: "4K",
          numberOfImages: 1,
          style: "photorealistic",
          enhancer: false,
          model: "gemini-3-pro-image",
          referenceImageCount: 2,
        });
        expect(savedMeta.metadata.originalOptions).toEqual(savedMeta.originalOptions);
        expect(mockStorageRemove).toHaveBeenCalledWith([refPath1, refPath2]);
      });

      it("TC-CLEAN-02 & NP-CLEAN-02: Zod strips legacy base64 referenceImage/referenceImages so they never reach provider, routing, or DB", async () => {
        const { generateSpy } = await setupSuccessGeneration();
        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        const legacySingle = `data:image/png;base64,${"A".repeat(512)}`;
        const legacyMulti = [`data:image/jpeg;base64,${"B".repeat(512)}`];

        const req = createRequest("POST", "/api/generate-image", {
          ...validBody,
          options: {
            model: "gpt-image-2",
            aspectRatio: "1:1",
            referenceImage: legacySingle,
            referenceImages: legacyMulti,
          },
        });
        const res = await POST(req);

        expect(res.status).toBe(200);
        // Must NOT auto-route to gemini-native because validatedRefPaths is empty
        expect(ImageGenFactory.getProvider).toHaveBeenCalledWith("openai");

        const passedOpts = generateSpy.mock.calls[0][1] as Record<string, unknown>;
        expect("referenceImage" in passedOpts).toBe(false);
        expect("referenceImages" in passedOpts).toBe(false);
        expect(passedOpts.resolvedReferenceImages).toBeUndefined();

        const savedMeta = vi.mocked(saveMessage).mock.calls[0][4] as {
          originalOptions: Record<string, unknown>;
          metadata: { originalOptions: Record<string, unknown> };
        };
        expect("referenceImage" in savedMeta.originalOptions).toBe(false);
        expect("referenceImages" in savedMeta.originalOptions).toBe(false);
        expect("referenceImageCount" in savedMeta.originalOptions).toBe(false);
        expect(JSON.stringify(savedMeta)).not.toContain("A".repeat(128));
        expect(JSON.stringify(savedMeta)).not.toContain("B".repeat(128));
      });

      it("TC-GI-META-04: omits referenceImageCount cleanly when options is omitted or has no reference images", async () => {
        await setupSuccessGeneration();

        const req = createRequest("POST", "/api/generate-image", validBody);
        const res = await POST(req);

        expect(res.status).toBe(200);
        expect(saveMessage).toHaveBeenCalledTimes(1);
        const savedMeta = vi.mocked(saveMessage).mock.calls[0][4] as {
          originalOptions: Record<string, unknown>;
          metadata: { originalOptions: Record<string, unknown> };
        };

        expect("referenceImage" in savedMeta.originalOptions).toBe(false);
        expect("referenceImages" in savedMeta.originalOptions).toBe(false);
        expect("referenceImageCount" in savedMeta.originalOptions).toBe(false);
        expect(savedMeta.originalOptions).toEqual({
          model: "Gemini Image Flash",
        });
        expect(savedMeta.metadata.originalOptions).toEqual(savedMeta.originalOptions);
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

      it("TC-REF-08(a) & WP-2: auto-routes gemini-native, downloads refs, strips paths from DB meta, and cleans up Storage in finally", async () => {
        mockOwnedConversation();
        mockStorageDownload
          .mockResolvedValueOnce({ data: makeValidPngBlob(), error: null })
          .mockResolvedValueOnce({ data: makeValidPngBlob(), error: null });

        const generateSpy = vi.fn().mockResolvedValue([{ url: "data:image/png;base64,aGVsbG8=" }]);
        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: generateSpy,
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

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
              model: "gpt-image-2", // Should auto-route to gemini-native because referenceImagePaths present
              resolution: "4K",
              referenceImagePaths: [REF_PATH_1, REF_PATH_2],
            },
          })
        );

        expect(res.status).toBe(200);
        expect(ImageGenFactory.getProvider).toHaveBeenCalledWith("gemini-native");
        expect(mockStorageDownload).toHaveBeenCalledWith(REF_PATH_1);
        expect(mockStorageDownload).toHaveBeenCalledWith(REF_PATH_2);
        expect(generateSpy).toHaveBeenCalledWith(
          validBody.prompt,
          expect.objectContaining({
            resolvedReferenceImages: expect.arrayContaining([
              expect.objectContaining({ mimeType: "image/png", sizeBytes: PNG_HEADER.byteLength }),
            ]),
          }),
          undefined
        );

        const savedMeta = vi.mocked(saveMessage).mock.calls[0][4] as {
          originalOptions: Record<string, unknown>;
          metadata: { originalOptions: Record<string, unknown> };
        };
        expect("referenceImagePaths" in savedMeta.originalOptions).toBe(false);
        expect("resolvedReferenceImages" in savedMeta.originalOptions).toBe(false);
        expect("referenceImagePaths" in savedMeta.metadata.originalOptions).toBe(false);
        expect(savedMeta.originalOptions.referenceImageCount).toBe(2);
        expect(mockStorageRemove).toHaveBeenCalledWith([REF_PATH_1, REF_PATH_2]);
      });

      it("TC-REF-08(b): cleans up temporary reference images in finally when provider.generate throws", async () => {
        mockOwnedConversation();
        mockStorageDownload.mockResolvedValueOnce({ data: makeValidPngBlob(), error: null });

        const { ImageGenFactory } = await import("@/lib/features/image-gen/core/ImageGenFactory");
        vi.mocked(ImageGenFactory.getProvider).mockReturnValue({
          generate: vi.fn().mockRejectedValue(new Error("Provider timeout")),
        } as unknown as ReturnType<typeof ImageGenFactory.getProvider>);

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

    it("TC-IMG-09: exports maxDuration = 300 for Vercel Fluid Compute", () => {
      expect(maxDuration).toBe(300);
    });
  });
});
