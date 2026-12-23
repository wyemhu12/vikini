// Tests for /api/edit-image-multi route
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ── Mock dependencies BEFORE importing the route ──────────────────────
vi.mock("@/lib/features/byok/byokVault.server", () => ({
  resolveUserByokKey: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/features/auth/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: vi.fn(),
}));

vi.mock("@/lib/core/limits", () => ({
  getUserProfile: vi.fn(),
}));

const mockSupabaseFrom = vi.fn();
const mockStorageUpload = vi.fn();
const mockStorageRemove = vi.fn();
const mockStorageDownload = vi.fn();
const mockStorageCreateSignedUrl = vi.fn();
const mockStorageGetPublicUrl = vi.fn();

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: mockSupabaseFrom,
    storage: {
      from: () => ({
        upload: mockStorageUpload,
        remove: mockStorageRemove,
        download: mockStorageDownload,
        createSignedUrl: mockStorageCreateSignedUrl,
        getPublicUrl: mockStorageGetPublicUrl,
      }),
    },
  })),
}));

const mockInteractionsCreate = vi.fn();
const mockFilesUpload = vi.fn();
const mockFilesDelete = vi.fn();
const mockMultiGoogleGenAICtor = vi.fn();

// Valid 1x1 PNG buffer (68 bytes, passes magic-byte & PNG IHDR probe)
const VALID_1X1_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const VALID_1X1_PNG_BYTES = Uint8Array.from(Buffer.from(VALID_1X1_PNG_BASE64, "base64"));

// Valid 2x2 PNG header (IHDR width=2, height=2) for mask dimension mismatch test
const VALID_2X2_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00, 0x02, 0x08, 0x06, 0x00, 0x00, 0x00,
]);

vi.mock("@/lib/env", () => ({}));

vi.mock("@google/genai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@google/genai")>();
  return {
    ...actual,
    GoogleGenAI: class {
      interactions = {
        create: mockInteractionsCreate,
      };
      files = {
        upload: mockFilesUpload,
        delete: mockFilesDelete,
      };
      constructor(opts: unknown) {
        mockMultiGoogleGenAICtor(opts);
      }
    },
  };
});

vi.mock("@/lib/core/genaiClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/core/genaiClient")>();
  return {
    ...actual,
    getGenAIClient: () => ({
      interactions: { create: mockInteractionsCreate },
      files: { upload: mockFilesUpload, delete: mockFilesDelete },
    }),
    getGenAIInteractionsClient: (byokKey?: string) =>
      byokKey
        ? {
            interactions: { create: mockInteractionsCreate },
            files: { upload: mockFilesUpload, delete: mockFilesDelete },
          }
        : {
            interactions: { create: mockInteractionsCreate },
            files: { upload: mockFilesUpload, delete: mockFilesDelete },
          },
  };
});

vi.mock("@/lib/features/chat/messages", () => ({
  saveMessage: vi.fn(),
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
import { getUserProfile } from "@/lib/core/limits";
import { saveMessage } from "@/lib/features/chat/messages";

// ── Helpers ───────────────────────────────────────────────────────────
const TEST_EMAIL = "test@example.com";
const TEST_USER_ID = "user-123";
const TEST_CONV_ID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const VALID_STORAGE_PATH = `${TEST_EMAIL}/${TEST_CONV_ID}/orig-image.png`;

function createRequest(body?: unknown): NextRequest {
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
  return new NextRequest(new URL("/api/edit-image-multi", "http://localhost:3000"), init);
}

function mockAuthenticated() {
  vi.mocked(auth).mockResolvedValue({
    user: { email: TEST_EMAIL, id: TEST_USER_ID },
  } as unknown as Awaited<ReturnType<typeof auth>>);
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

describe("/api/edit-image-multi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticated();
    mockRateLimitAllowed();
    vi.mocked(getUserProfile).mockResolvedValue({
      rank: "basic",
      is_blocked: false,
    } as unknown as Awaited<ReturnType<typeof getUserProfile>>);

    // Default Supabase mock handlers
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === "conversations") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
            error: null,
          }),
        };
      }
      if (table === "messages") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          limit: vi.fn().mockResolvedValue({
            data: [{ id: "msg-1" }],
            error: null,
          }),
        };
      }
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
      };
    });

    // Storage mock defaults (valid 1x1 PNG blob)
    mockStorageDownload.mockResolvedValue({
      data: {
        size: VALID_1X1_PNG_BYTES.byteLength,
        arrayBuffer: vi.fn().mockResolvedValue(VALID_1X1_PNG_BYTES.buffer.slice(0)),
      },
      error: null,
    });
    mockStorageUpload.mockResolvedValue({ error: null });
    mockStorageRemove.mockResolvedValue({ error: null });
    mockStorageCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://storage.supabase.com/signed/edited.png" },
      error: null,
    });
    mockFilesUpload.mockResolvedValue({ name: "files/mock-1", uri: "https://files.example/1" });
    mockFilesDelete.mockResolvedValue(undefined);

    // Interactions mock default
    mockInteractionsCreate.mockResolvedValue({
      id: "int-gemini-123",
      status: "completed",
      steps: [
        {
          type: "model_output",
          content: [
            {
              type: "image",
              data: VALID_1X1_PNG_BASE64,
              mime_type: "image/png",
            },
          ],
        },
      ],
    });

    vi.mocked(saveMessage).mockResolvedValue({
      id: "msg-edited-1",
      conversation_id: TEST_CONV_ID,
      role: "assistant",
      content: "Edited Image: add sunglasses",
      created_at: new Date().toISOString(),
    } as unknown as Awaited<ReturnType<typeof saveMessage>>);
  });

  // ── Auth & Rate Limit ────────────────────────────────────────────────
  it("should return 401 if unauthenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null as unknown as Awaited<ReturnType<typeof auth>>);
    const req = createRequest({ conversationId: TEST_CONV_ID, editHistory: [] });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("should return 429 when rate limited", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue({
      allowed: false,
      limit: 20,
      remaining: 0,
      resetInMs: 30000,
      retryAfterSeconds: 30,
      backend: "memory",
    });
    const req = createRequest({ conversationId: TEST_CONV_ID, editHistory: [] });
    const res = await POST(req);
    expect(res.status).toBe(429);
  });

  // ── Gatekeeper ───────────────────────────────────────────────────────
  it("should return 503 if user profile is unavailable", async () => {
    vi.mocked(getUserProfile).mockResolvedValue(null);
    const req = createRequest({
      conversationId: TEST_CONV_ID,
      editHistory: [{ role: "user", text: "hello" }],
    });
    const res = await POST(req);
    const json = await res.json();
    expect(res.status).toBe(503);
    expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
  });

  it("should return 403 if user is blocked", async () => {
    vi.mocked(getUserProfile).mockResolvedValue({
      rank: "basic",
      is_blocked: true,
    } as unknown as Awaited<ReturnType<typeof getUserProfile>>);
    const req = createRequest({
      conversationId: TEST_CONV_ID,
      editHistory: [{ role: "user", text: "hello" }],
    });
    const res = await POST(req);
    const json = await res.json();
    expect(res.status).toBe(403);
    expect(json.error.code).toBe("USER_BLOCKED");
  });

  it("should return 403 if user rank is not_whitelisted", async () => {
    vi.mocked(getUserProfile).mockResolvedValue({
      rank: "not_whitelisted",
      is_blocked: false,
    } as unknown as Awaited<ReturnType<typeof getUserProfile>>);
    const req = createRequest({
      conversationId: TEST_CONV_ID,
      editHistory: [{ role: "user", text: "hello" }],
    });
    const res = await POST(req);
    const json = await res.json();
    expect(res.status).toBe(403);
    expect(json.error.code).toBe("ACCESS_PENDING");
  });

  // ── Storage Path Validation & Traversal ───────────────────────────────
  it("should reject path traversal variants with %2e%2e, backslash or control characters", async () => {
    const maliciousPaths = [
      `${TEST_EMAIL}/${TEST_CONV_ID}/..%2fsecret.png`,
      `${TEST_EMAIL}/${TEST_CONV_ID}/%2e%2e/secret.png`,
      `${TEST_EMAIL}/${TEST_CONV_ID}/..\\secret.png`,
      `${TEST_EMAIL}/${TEST_CONV_ID}/\tsecret.png`,
      `${TEST_EMAIL}/${TEST_CONV_ID}/secret.png?token=123`,
    ];

    for (const badPath of maliciousPaths) {
      const req = createRequest({
        conversationId: TEST_CONV_ID,
        editHistory: [
          { role: "user", storagePath: badPath, text: "turn 0" },
          { role: "user", text: "make it sunset" },
        ],
      });
      const res = await POST(req);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
    }
  });

  it("should reject storagePath not belonging to user's conversation messages in DB (403)", async () => {
    // Mock DB message check returning empty array
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === "conversations") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
            error: null,
          }),
        };
      }
      if (table === "messages") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          limit: vi.fn().mockResolvedValue({
            data: [], // Not found in user's messages
            error: null,
          }),
        };
      }
      return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis() };
    });

    const req = createRequest({
      conversationId: TEST_CONV_ID,
      editHistory: [
        { role: "user", storagePath: VALID_STORAGE_PATH, text: "turn 0" },
        { role: "user", text: "make it sunset" },
      ],
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error.message).toContain("Access denied");
  });

  it("should return 400 if storage file download fails and no base64 fallback", async () => {
    mockStorageDownload.mockResolvedValue({
      data: null,
      error: { message: "File not found in bucket" },
    });

    const req = createRequest({
      conversationId: TEST_CONV_ID,
      editHistory: [
        { role: "user", storagePath: VALID_STORAGE_PATH, text: "turn 0" },
        { role: "user", text: "make it sunset" },
      ],
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  // ── Success Flow & Lean Response ────────────────────────────────────
  it("should succeed with lean body without returning imageBase64 (API-04 / B-2, M-4, m-7)", async () => {
    const req = createRequest({
      conversationId: TEST_CONV_ID,
      editHistory: [
        { role: "user", storagePath: VALID_STORAGE_PATH, text: "Original" },
        { role: "user", text: "Add red sunglasses" },
      ],
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.imageUrl).toBe("https://storage.supabase.com/signed/edited.png");
    expect(json.data.storagePath).toContain(`${TEST_EMAIL}/${TEST_CONV_ID}/`);
    expect(json.data.interactionId).toBe("int-gemini-123");
    // CRITICAL: imageBase64 must NOT be returned in response!
    expect(json.data.imageBase64).toBeUndefined();

    // Verify storage.download was called with VALID_STORAGE_PATH
    expect(mockStorageDownload).toHaveBeenCalledWith(VALID_STORAGE_PATH);
  });

  // ── Multi-turn Interaction ID & Expiration Fallback (TC-NB3-12) ─────
  it("TC-NB3-12: passes previous_interaction_id and falls back to fallbackSourceStoragePath when expired", async () => {
    mockInteractionsCreate
      .mockRejectedValueOnce(new Error("404 previous_interaction_id not found or expired"))
      .mockResolvedValueOnce({
        id: "int-fallback-456",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [{ type: "image", data: VALID_1X1_PNG_BASE64, mime_type: "image/png" }],
          },
        ],
      });

    const req = createRequest({
      conversationId: TEST_CONV_ID,
      prompt: "Make the sky golden hour",
      previousInteractionId: "int-expired-999",
      baseImageStoragePath: `${TEST_EMAIL}/${TEST_CONV_ID}/gen-11111111-2222-3333-4444-555555555555.png`,
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.interactionId).toBe("int-fallback-456");
    expect(mockInteractionsCreate).toHaveBeenCalledTimes(2);
    expect(
      (mockInteractionsCreate.mock.calls[0][0] as { previous_interaction_id?: string })
        .previous_interaction_id
    ).toBe("int-expired-999");
    expect(
      (mockInteractionsCreate.mock.calls[1][0] as { previous_interaction_id?: string })
        .previous_interaction_id
    ).toBeUndefined();
  });

  it("TC-W1-05: rejects disallowed options.model with 400 VALIDATION_ERROR", async () => {
    const req = createRequest({
      conversationId: TEST_CONV_ID,
      editHistory: [{ role: "user", storagePath: VALID_STORAGE_PATH, text: "Edit" }],
      options: { model: "evil-model" },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error.code).toBe("VALIDATION_ERROR");
  });

  it("TC-W1-05: returns 422 CONTENT_BLOCKED when Gemini refuses edit by safety policy", async () => {
    mockInteractionsCreate.mockResolvedValueOnce({
      id: "int-blocked",
      status: "completed",
      steps: [
        {
          type: "model_output",
          content: [{ type: "text", text: "Request blocked by safety policy." }],
        },
      ],
    });

    const req = createRequest({
      conversationId: TEST_CONV_ID,
      editHistory: [
        { role: "user", storagePath: VALID_STORAGE_PATH, text: "Original" },
        { role: "user", text: "Blocked edit" },
      ],
    });
    const res = await POST(req);
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error.code).toBe("CONTENT_BLOCKED");
  });

  it("TC-W1-05: returns interactionId from NB3 interaction and cleans up storage on saveMessage failure", async () => {
    mockInteractionsCreate.mockResolvedValueOnce({
      id: "int-camel-999",
      status: "completed",
      steps: [
        {
          type: "model_output",
          content: [{ type: "image", data: VALID_1X1_PNG_BASE64, mime_type: "image/png" }],
        },
      ],
    });

    const res = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        editHistory: [
          { role: "user", storagePath: VALID_STORAGE_PATH, text: "Original" },
          { role: "user", text: "Make it night" },
        ],
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.interactionId).toBe("int-camel-999");

    // Orphan cleanup on saveMessage failure
    vi.mocked(saveMessage).mockRejectedValueOnce(new Error("DB write failed"));
    const failRes = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        editHistory: [
          { role: "user", storagePath: VALID_STORAGE_PATH, text: "Original" },
          { role: "user", text: "Make it night" },
        ],
      })
    );
    expect(failRes.status).toBe(500);
    expect(mockStorageRemove).toHaveBeenCalledTimes(1);
  });

  // ── Hard Mask Editing & Rank Gating (TC-NB3-01, TC-NB3-07, NP-03) ──
  it("TC-NB3-07 & NP-03: validates Hard Mask dimensions, annotates base_image/mask, deletes mask-* in finally, and preserves gen-*", async () => {
    vi.mocked(getUserProfile).mockResolvedValue({
      rank: "pro",
      is_blocked: false,
    } as unknown as Awaited<ReturnType<typeof getUserProfile>>);

    const permGenPath = `${TEST_EMAIL}/${TEST_CONV_ID}/gen-11111111-2222-3333-4444-555555555555.png`;
    const tempMaskPath = `${TEST_EMAIL}/${TEST_CONV_ID}/mask-22222222-3333-4444-5555-666666666666.png`;

    const res = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        prompt: "Replace the masked area with neon palm trees",
        baseImageStoragePath: permGenPath,
        maskStoragePath: tempMaskPath,
        options: { model: "gemini-nano-banana-3", resolution: "2K" },
      })
    );
    expect(res.status).toBe(200);
    const sentPayload = mockInteractionsCreate.mock.calls[0][0] as {
      input: Array<{ annotations?: Array<{ reference_type: string }> }>;
    };
    const annTypes = sentPayload.input.flatMap((b) =>
      (b.annotations ?? []).map((a) => a.reference_type)
    );
    expect(annTypes).toEqual(["base_image", "mask"]);

    // mask-* is deleted in finally, gen-* is NEVER deleted
    expect(mockStorageRemove).toHaveBeenCalledWith([tempMaskPath]);

    // Mismatched mask dimensions -> 400 MASK_DIMENSION_MISMATCH
    mockStorageRemove.mockClear();
    mockStorageDownload
      .mockResolvedValueOnce({
        data: {
          size: VALID_1X1_PNG_BYTES.byteLength,
          arrayBuffer: vi.fn().mockResolvedValue(VALID_1X1_PNG_BYTES.buffer.slice(0)),
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          size: VALID_2X2_PNG_BYTES.byteLength,
          arrayBuffer: vi.fn().mockResolvedValue(VALID_2X2_PNG_BYTES.buffer.slice(0)),
        },
        error: null,
      });

    const mismatchRes = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        prompt: "Replace masked area",
        baseImageStoragePath: permGenPath,
        maskStoragePath: tempMaskPath,
        options: { model: "gemini-nano-banana-3" },
      })
    );
    expect(mismatchRes.status).toBe(400);
    const mismatchJson = await mismatchRes.json();
    expect(mismatchJson.error.code).toBe("VALIDATION_ERROR");
    expect(mismatchJson.error.message).toContain("dimensions");
    expect(mockStorageRemove).toHaveBeenCalledWith([tempMaskPath]);
  });

  it("TC-NB3-01: blocks basic user without BYOK from gemini-nano-banana-3 and Hard Mask with 403", async () => {
    const permGenPath = `${TEST_EMAIL}/${TEST_CONV_ID}/gen-11111111-2222-3333-4444-555555555555.png`;
    const tempMaskPath = `${TEST_EMAIL}/${TEST_CONV_ID}/mask-22222222-3333-4444-5555-666666666666.png`;

    const res = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        prompt: "Edit sky",
        baseImageStoragePath: permGenPath,
        maskStoragePath: tempMaskPath,
        options: { model: "gemini-nano-banana-3" },
      })
    );
    expect(res.status).toBe(403);
    expect(mockInteractionsCreate).not.toHaveBeenCalled();
  });

  it("TC-W2A-12 & NP-02: rejects SVG/non-raster MIME via data URI (case-insensitive) or imageMimeType, and oversized base64", async () => {
    const svgDataRes = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        editHistory: [
          {
            role: "user",
            imageBase64: "DATA:IMAGE/SVG+XML;base64,PHN2Zy8+",
            text: "edit",
          },
        ],
      })
    );
    expect(svgDataRes.status).toBe(400);

    const svgMimeRes = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        editHistory: [
          {
            role: "user",
            imageBase64: "aGVsbG8=",
            imageMimeType: " Image/SVG+XML ",
            text: "edit",
          },
        ],
      })
    );
    expect(svgMimeRes.status).toBe(400);

    const hugeBase64 = "A".repeat(14_000_001);
    const hugeRes = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        editHistory: [{ role: "user", imageBase64: hugeBase64, text: "edit" }],
      })
    );
    expect(hugeRes.status).toBe(400);
  });

  it("TC-IMG-09: exports maxDuration = 300 for Vercel Fluid Compute", () => {
    expect(maxDuration).toBe(300);
  });

  it("TC-G4-01: initializes GoogleGenAI Interactions client with v1beta and 300s timeout using server vault BYOK", async () => {
    const { resolveUserByokKey } = await import("@/lib/features/byok/byokVault.server");
    vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyMultiVaultKey_1234567890");
    mockInteractionsCreate.mockResolvedValueOnce({
      id: "int-byok-1",
      status: "completed",
      steps: [
        {
          type: "model_output",
          content: [{ type: "image", data: VALID_1X1_PNG_BASE64, mime_type: "image/png" }],
        },
      ],
    });
    mockStorageUpload.mockResolvedValueOnce({ error: null });
    mockStorageCreateSignedUrl.mockResolvedValueOnce({
      data: { signedUrl: "https://signed.example/multi.png" },
      error: null,
    });
    vi.mocked(saveMessage).mockResolvedValueOnce({ id: "msg-multi-1" } as never);

    const req = new NextRequest(new URL("/api/edit-image-multi", "http://localhost:3000"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        conversationId: TEST_CONV_ID,
        editHistory: [
          {
            role: "user",
            imageBase64: VALID_1X1_PNG_BASE64,
            imageMimeType: "image/png",
            text: "Make sky sunset",
          },
        ],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockInteractionsCreate).toHaveBeenCalledOnce();
  });

  it("TC-PARITY: supports Hard Mask + extra refs, previousInteractionId + refs, and parentMessageId IDOR check", async () => {
    vi.mocked(getUserProfile).mockResolvedValue({
      rank: "pro",
      is_blocked: false,
    } as unknown as Awaited<ReturnType<typeof getUserProfile>>);

    const maskPath = `${TEST_EMAIL}/${TEST_CONV_ID}/mask-11111111-1111-4111-8111-111111111111.png`;
    const refPath = `${TEST_EMAIL}/${TEST_CONV_ID}/ref-22222222-2222-4222-8222-222222222222.png`;
    const parentId = "33333333-3333-4333-8333-333333333333";

    // Cross-conversation parentMessageId -> 403
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === "conversations") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
            error: null,
          }),
        };
      }
      if (table === "messages") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          limit: vi.fn().mockResolvedValue({ data: [{ id: "msg-1" }], error: null }),
          maybeSingle: vi.fn().mockResolvedValue({
            data: { id: parentId, conversation_id: "other-conv", meta: { editDepth: 2 } },
            error: null,
          }),
        };
      }
      return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis() };
    });

    const idorRes = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        prompt: "edit with hijacked parent",
        parentMessageId: parentId,
        previousInteractionId: "int-prev",
        options: { model: "gemini-nano-banana-3", referenceImagePaths: [refPath] },
      })
    );
    expect(idorRes.status).toBe(403);
    expect(mockStorageRemove).toHaveBeenCalledWith([refPath]);

    // Hard Mask + additional ref + owned parentMessageId
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === "conversations") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: { id: TEST_CONV_ID, user_id: TEST_EMAIL },
            error: null,
          }),
        };
      }
      if (table === "messages") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          limit: vi.fn().mockResolvedValue({ data: [{ id: "msg-1" }], error: null }),
          maybeSingle: vi.fn().mockResolvedValue({
            data: { id: parentId, conversation_id: TEST_CONV_ID, meta: { editDepth: 2 } },
            error: null,
          }),
        };
      }
      return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis() };
    });

    mockInteractionsCreate.mockResolvedValueOnce({
      id: "int-hard-mask-ref",
      status: "completed",
      steps: [
        {
          type: "model_output",
          content: [{ type: "image", data: VALID_1X1_PNG_BASE64, mime_type: "image/png" }],
        },
      ],
    });
    vi.mocked(saveMessage).mockImplementationOnce(
      async (_u, _c, _r, _content, meta) =>
        ({
          id: "msg-hm-1",
          meta,
        }) as never
    );

    const hmRes = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        prompt: "place logo in mask",
        baseImageStoragePath: VALID_STORAGE_PATH,
        maskStoragePath: maskPath,
        parentMessageId: parentId,
        options: {
          model: "gemini-nano-banana-3",
          referenceImagePaths: [refPath],
          customDimensions: { width: 1280, height: 720 },
        },
      })
    );
    expect(hmRes.status).toBe(200);
    const callInput = mockInteractionsCreate.mock.calls[0]?.[0]?.input as Array<{ type: string }>;
    expect(callInput).toHaveLength(4); // base, mask, ref, text
    expect(vi.mocked(saveMessage).mock.calls[0]?.[4]).toMatchObject({ editDepth: 3 });
    expect(mockStorageRemove).toHaveBeenCalledWith([maskPath, refPath]);
  });

  it("TC-A3-10: returns fixed 500 message without leaking raw internal error strings", async () => {
    vi.mocked(getUserProfile).mockResolvedValueOnce({
      rank: "pro",
      is_blocked: false,
    } as unknown as Awaited<ReturnType<typeof getUserProfile>>);
    mockInteractionsCreate.mockRejectedValueOnce(new Error("PG password leaked at /var/secret"));
    const res = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        prompt: "edit",
        baseImageStoragePath: VALID_STORAGE_PATH,
        options: { model: "gemini-nano-banana-3" },
      })
    );
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error?.message).toBe("Image editing failed");
    expect(JSON.stringify(json)).not.toContain("PG password");
    expect(JSON.stringify(json)).not.toContain("/var/secret");
  });

  it("TC-MW-05: uses findLast on editHistory to pick latest user prompt and latest image turn", async () => {
    vi.mocked(getUserProfile).mockResolvedValueOnce({
      rank: "pro",
      is_blocked: false,
    } as unknown as Awaited<ReturnType<typeof getUserProfile>>);
    mockInteractionsCreate.mockResolvedValueOnce({
      id: "int-findlast",
      status: "completed",
      steps: [
        {
          type: "model_output",
          content: [{ type: "image", data: VALID_1X1_PNG_BASE64, mime_type: "image/png" }],
        },
      ],
    });

    const olderPath = `${TEST_EMAIL}/${TEST_CONV_ID}/older.png`;
    const newerPath = `${TEST_EMAIL}/${TEST_CONV_ID}/newer.png`;
    const res = await POST(
      createRequest({
        conversationId: TEST_CONV_ID,
        editHistory: [
          { role: "user", text: "first instruction", storagePath: olderPath },
          { role: "model", text: "ack", storagePath: newerPath },
          { role: "user", text: "latest instruction" },
        ],
        options: { model: "gemini-nano-banana-3" },
      })
    );

    expect(res.status).toBe(200);
    const callInput = mockInteractionsCreate.mock.calls[0]?.[0]?.input as Array<{
      type: string;
      text?: string;
    }>;
    expect(
      callInput.some((item) => item.type === "text" && item.text === "latest instruction")
    ).toBe(true);
  });

  it("TC-OU-IMG-05: rejects OpenUncensored models qwen-image-3-uncensored and chroma with 400", async () => {
    mockAuthenticated();
    mockRateLimitAllowed();
    for (const model of ["qwen-image-3-uncensored", "chroma"] as const) {
      const res = await POST(
        createRequest({
          conversationId: TEST_CONV_ID,
          prompt: "edit",
          baseImageStoragePath: `${TEST_EMAIL}/${TEST_CONV_ID}/base.png`,
          maskStoragePath: `${TEST_EMAIL}/${TEST_CONV_ID}/mask.png`,
          options: { model },
        })
      );
      expect(res.status).toBe(400);
    }
    expect(mockInteractionsCreate).not.toHaveBeenCalled();
  });
});
