import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ============================================================================
// Mocks - declared BEFORE importing the route
// ============================================================================

const mockAuth = vi.hoisted(() => vi.fn());
const mockConsumeRateLimit = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 60 })
);
const mockRequireApprovedUserOverride = vi.hoisted(() => ({
  fn: null as null | (() => Promise<never>),
}));

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: async () => {
    if (mockRequireApprovedUserOverride.fn) return mockRequireApprovedUserOverride.fn();
    const session = await mockAuth();
    const email = (session as { user?: { email?: string } } | null | undefined)?.user?.email;
    if (!email) {
      const { UnauthorizedError } = await import("@/lib/utils/errors");
      throw new UnauthorizedError();
    }
    return { userId: email.toLowerCase(), rank: "pro" };
  },
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

// Chainable Supabase query builder mock
const mockSupabaseQuery = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(),
  not: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
};

const mockFrom = vi.fn(() => mockSupabaseQuery);

const mockStorageCreateSignedUrls = vi.fn();
const mockStorageCreateSignedUrl = vi.fn();
vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: mockFrom,
    storage: {
      from: vi.fn(() => ({
        createSignedUrls: mockStorageCreateSignedUrls,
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

import { GET } from "./route";
import { AccessPendingError } from "@/lib/utils/errors";
import { MODEL_IDS } from "@/lib/utils/constants";

const auth = mockAuth;

// ============================================================================
// Helpers
// ============================================================================

function createRequest(url: string): NextRequest {
  return new NextRequest(new URL(url, "http://localhost:3000"), {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  });
}

/** Reset the chainable mock so each call to `from()` starts fresh. */
function resetSupabaseMock() {
  mockFrom.mockClear();
  for (const method of Object.values(mockSupabaseQuery)) {
    (method as ReturnType<typeof vi.fn>).mockClear().mockReturnThis();
  }
}

// Convenience: simulate a Supabase response at the end of the chain
type SupabaseResult<T> = { data: T | null; error: unknown };

/**
 * Configure the Supabase chain to resolve with the given result.
 * The result is returned by the **last** chained method (order / eq / etc.).
 * We use `order` for the messages query and `eq` for the conversations query.
 */
function _mockSupabaseChainResult(result: SupabaseResult<unknown>) {
  // Because the route does two separate `from()` calls the mock needs to
  // return different results for each call.  We track this via `mockFrom`.
  // Default: the terminal method (order / eq) resolves with the result.
  mockSupabaseQuery.eq.mockReturnValue(result);
  mockSupabaseQuery.order.mockReturnValue(result);
}

function mockBothQueries(convResult: SupabaseResult<unknown>, msgResult: SupabaseResult<unknown>) {
  const resultToReturn = convResult?.error ? convResult : msgResult;
  const chain: Record<string, unknown> = {};
  const methods = ["select", "eq", "neq", "or", "not", "in", "order", "range"];
  for (const method of methods) {
    chain[method] = vi.fn().mockImplementation((...args: unknown[]) => {
      if (method === "range") {
        if (resultToReturn.error || !Array.isArray(resultToReturn.data)) {
          return Promise.resolve(resultToReturn);
        }
        const offset = typeof args[0] === "number" ? args[0] : 0;
        const to = typeof args[1] === "number" ? args[1] : offset + 20;
        const sliced = resultToReturn.data.slice(offset, to + 1);
        return Promise.resolve({ data: sliced, error: null });
      }
      return chain;
    });
  }
  chain["then"] = (resolve: (val: unknown) => unknown) =>
    Promise.resolve(resultToReturn).then(resolve);

  mockFrom.mockReturnValue(chain as unknown as ReturnType<typeof mockFrom>);
  return chain;
}

// ============================================================================
// Fixtures
// ============================================================================

const AUTHENTICATED_SESSION = {
  user: { email: "Test@Example.com", id: "user-1" },
};

const SAMPLE_CONVERSATIONS = [
  { id: "conv-1", model: "gemini-2.5-flash" },
  { id: "conv-2", model: "vikini-image-studio" }, // should be included (API-02)
  { id: "conv-3", model: null },
];

const SAMPLE_MESSAGES = [
  {
    id: "msg-1",
    content: "A sunset over mountains",
    role: "assistant",
    created_at: "2026-06-01T00:00:00Z",
    meta: {
      type: "image_gen",
      imageUrl: "https://cdn.example.com/img1.png",
      prompt: "sunset mountains",
      originalOptions: { aspectRatio: "16:9", style: "vivid", model: "gemini-3.1-flash-image" },
    },
  },
  {
    id: "msg-2",
    content: "Photo of a cat",
    role: "assistant",
    created_at: "2026-06-02T00:00:00Z",
    meta: {
      imageUrl: "https://cdn.example.com/img2.png",
      prompt: "cute cat",
    },
  },
  {
    id: "msg-3",
    content: "Attachment image",
    role: "user",
    created_at: "2026-06-03T00:00:00Z",
    meta: {
      attachment: { url: "https://cdn.example.com/img3.png" },
    },
  },
  {
    id: "msg-no-url",
    content: "No image here",
    role: "assistant",
    created_at: "2026-06-04T00:00:00Z",
    meta: { type: "text" },
  },
];

// ============================================================================
// Tests
// ============================================================================

describe("/api/gallery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireApprovedUserOverride.fn = null;
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 60 });
    resetSupabaseMock();
  });

  // --------------------------------------------------------------------------
  // Auth
  // --------------------------------------------------------------------------
  describe("GET - Auth", () => {
    it("should return 401 when session is null", async () => {
      vi.mocked(auth).mockResolvedValue(null as unknown as Awaited<ReturnType<typeof auth>>);

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(401);
      expect(json.success).toBe(false);
    });

    it("D1-F01 / D1-F03: returns 403 ACCESS_PENDING and 429 Retry-After without querying DB", async () => {
      mockRequireApprovedUserOverride.fn = async () => {
        throw new AccessPendingError();
      };
      const r403 = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      expect(r403.status).toBe(403);
      expect(mockFrom).not.toHaveBeenCalled();

      mockRequireApprovedUserOverride.fn = null;
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });
      const r429 = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      expect(r429.status).toBe(429);
      expect(r429.headers.get("Retry-After")).toBe("42");
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("should return 401 when session has no user", async () => {
      vi.mocked(auth).mockResolvedValue({ user: undefined } as unknown as ReturnType<
        typeof auth
      > extends Promise<infer T>
        ? T
        : never);

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));

      expect(res.status).toBe(401);
    });

    it("should return 401 when user has no email", async () => {
      vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as unknown as ReturnType<
        typeof auth
      > extends Promise<infer T>
        ? T
        : never);

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));

      expect(res.status).toBe(401);
    });
  });

  // --------------------------------------------------------------------------
  // Validation
  // --------------------------------------------------------------------------
  describe("GET - Validation", () => {
    it("should return 400 for invalid limit (negative)", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );

      const res = await GET(createRequest("/api/gallery?limit=-1&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
    });

    it("should return 400 for limit exceeding max (101)", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );

      const res = await GET(createRequest("/api/gallery?limit=101&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
    });

    it("should return 400 for negative offset", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=-5"));
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
    });

    it("should use default limit=20 and offset=0 when no query params provided", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries({ data: [], error: null }, { data: [], error: null });

      const res = await GET(createRequest("/api/gallery"));
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
    });

    it("should accept valid limit and offset without error", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries(
        { data: [{ id: "c1", model: "gemini" }], error: null },
        { data: [], error: null }
      );

      const res = await GET(createRequest("/api/gallery?limit=50&offset=10"));

      expect(res.status).toBe(200);
    });
  });

  // --------------------------------------------------------------------------
  // Empty states
  // --------------------------------------------------------------------------
  describe("GET - Empty states", () => {
    it("should return empty images when user has no conversations", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries({ data: [], error: null }, { data: [], error: null });

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.images).toEqual([]);
      expect(json.data.hasMore).toBe(false);
    });

    it("should include images from Image Studio conversations in gallery and assert query builder filters (API-02 / TC-GAL-04)", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      const studioImageMessage = {
        id: "msg-studio-1",
        content: "A beautiful painted dragon",
        role: "assistant",
        created_at: "2026-06-01T00:00:00Z",
        meta: {
          type: "image_gen",
          imageUrl: "https://cdn.example.com/studio1.png",
          prompt: "painted dragon",
          originalOptions: { model: "gemini-3.1-flash-image" },
        },
      };
      const chain = mockBothQueries(
        { data: [{ id: "c1", model: "vikini-image-studio" }], error: null },
        { data: [studioImageMessage], error: null }
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.images).toHaveLength(1);
      expect(json.data.images[0].url).toBe("https://cdn.example.com/studio1.png");
      expect(json.data.images[0].prompt).toBe("painted dragon");

      // TC-GAL-04 / M2: Verify Query Builder filters
      // (a) neq is called with ("conversations.model", MODEL_IDS.USER_TEMPLATES_STORE)
      expect(chain.neq).toHaveBeenCalledWith("conversations.model", MODEL_IDS.USER_TEMPLATES_STORE);

      // (b) No neq or eq call filters out MODEL_IDS.IMAGE_STUDIO
      const neqCalls = (chain.neq as ReturnType<typeof vi.fn>).mock.calls;
      const eqCalls = (chain.eq as ReturnType<typeof vi.fn>).mock.calls;
      const filtersOutImageStudio = [...neqCalls, ...eqCalls].some((args) =>
        args.includes(MODEL_IDS.IMAGE_STUDIO)
      );
      expect(filtersOutImageStudio).toBe(false);
    });

    it("should apply favorites filter eq('meta->>is_favorite', 'true') when favorites=true (TC-GAL-04)", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      const chain = mockBothQueries(
        { data: SAMPLE_CONVERSATIONS, error: null },
        { data: SAMPLE_MESSAGES, error: null }
      );

      const res = await GET(createRequest("/api/gallery?favorites=true"));
      expect(res.status).toBe(200);

      // (c) favorites=true -> eq("meta->>is_favorite", "true")
      expect(chain.eq).toHaveBeenCalledWith("meta->>is_favorite", "true");
    });

    it("should return empty images when conversations data is null", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries({ data: null, error: null }, { data: [], error: null });

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.images).toEqual([]);
    });
  });

  // --------------------------------------------------------------------------
  // Happy path
  // --------------------------------------------------------------------------
  describe("GET - Happy path", () => {
    it("should return gallery images with correct shape", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries(
        { data: SAMPLE_CONVERSATIONS, error: null },
        { data: SAMPLE_MESSAGES, error: null }
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      // 3 messages have valid URLs (msg-1, msg-2, msg-3). msg-no-url is filtered out.
      expect(json.data.images).toHaveLength(3);
    });

    it("should map image fields correctly from meta", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries(
        { data: [{ id: "c1", model: "gemini" }], error: null },
        { data: [SAMPLE_MESSAGES[0]], error: null }
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();
      const img = json.data.images[0];

      expect(img.id).toBe("msg-1");
      expect(img.url).toBe("https://cdn.example.com/img1.png");
      expect(img.prompt).toBe("sunset mountains");
      expect(img.createdAt).toBe("2026-06-01T00:00:00Z");
      expect(img.aspectRatio).toBe("16:9");
      expect(img.style).toBe("vivid");
      expect(img.model).toBe("gemini-3.1-flash-image");
    });

    it("should use attachment URL when imageUrl is absent", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries(
        { data: [{ id: "c1", model: "gemini" }], error: null },
        { data: [SAMPLE_MESSAGES[2]], error: null } // attachment-only message
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(json.data.images[0].url).toBe("https://cdn.example.com/img3.png");
    });

    it("should lowercase user email for querying", async () => {
      // Session has mixed-case email "Test@Example.com"
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );

      // Capture the eq() call to verify the lowercased conversations.user_id
      const chain: Record<string, unknown> = {};
      const methods = ["select", "eq", "neq", "not", "or", "order", "range"];
      for (const m of methods) {
        chain[m] = vi.fn().mockImplementation((..._args: unknown[]) => {
          if (m === "range") return Promise.resolve({ data: [], error: null });
          return chain;
        });
      }
      mockFrom.mockReturnValue(chain as unknown as ReturnType<typeof mockFrom>);

      await GET(createRequest("/api/gallery?limit=20&offset=0"));

      // Verify query used lowercased email, explicit FK constraint (PGRST201 fix), and meta IS NOT NULL guard
      expect(chain.eq).toHaveBeenCalledWith("conversations.user_id", "test@example.com");
      expect(chain.not).toHaveBeenCalledWith("meta", "is", null);
      expect(chain.select).toHaveBeenCalledWith(
        expect.stringContaining("conversations!messages_conversation_id_fkey!inner")
      );
    });

    it("should map meta.editPrompt when meta.prompt is absent", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );

      mockBothQueries(
        { data: SAMPLE_CONVERSATIONS, error: null },
        {
          data: [
            {
              id: "msg-edit-1",
              content: "Edited Image: Add neon lights",
              role: "assistant",
              created_at: "2026-06-05T00:00:00Z",
              meta: {
                type: "image_edit",
                imageUrl: "https://cdn.example.com/edit1.png",
                editPrompt: "Add neon lights",
              },
            },
          ],
          error: null,
        }
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.images).toHaveLength(1);
      expect(json.data.images[0].prompt).toBe("Add neon lights");
    });

    it("should paginate a large set correctly with explicit limit", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );

      // Create 25 image messages to test pagination
      const manyMessages = Array.from({ length: 25 }, (_, i) => ({
        id: `msg-${i}`,
        content: `Image ${i}`,
        role: "assistant",
        created_at: `2026-06-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
        meta: {
          type: "image_gen",
          imageUrl: `https://cdn.example.com/img${i}.png`,
          prompt: `prompt ${i}`,
        },
      }));

      mockBothQueries(
        { data: [{ id: "c1", model: "gemini" }], error: null },
        { data: manyMessages, error: null }
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(json.data.images).toHaveLength(20);
      expect(json.data.hasMore).toBe(true);
    });
  });

  // --------------------------------------------------------------------------
  // Pagination
  // --------------------------------------------------------------------------
  describe("GET - Pagination", () => {
    it("should respect limit parameter", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries(
        { data: SAMPLE_CONVERSATIONS, error: null },
        { data: SAMPLE_MESSAGES, error: null }
      );

      const res = await GET(createRequest("/api/gallery?limit=2"));
      const json = await res.json();

      expect(json.data.images).toHaveLength(2);
      expect(json.data.hasMore).toBe(true);
    });

    it("should respect offset parameter", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries(
        { data: SAMPLE_CONVERSATIONS, error: null },
        { data: SAMPLE_MESSAGES, error: null }
      );

      // 3 valid images total, offset=2 → 1 remaining
      const res = await GET(createRequest("/api/gallery?offset=2&limit=20"));
      const json = await res.json();

      expect(json.data.images).toHaveLength(1);
      expect(json.data.hasMore).toBe(false);
    });

    it("should return hasMore=false when all images fit within limit", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries(
        { data: SAMPLE_CONVERSATIONS, error: null },
        { data: SAMPLE_MESSAGES, error: null }
      );

      const res = await GET(createRequest("/api/gallery?limit=100"));
      const json = await res.json();

      expect(json.data.hasMore).toBe(false);
    });
  });

  // --------------------------------------------------------------------------
  // Error handling
  // --------------------------------------------------------------------------
  describe("GET - Error handling", () => {
    it("should return 500 when conversations query fails", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries(
        { data: null, error: { message: "DB connection failed" } },
        { data: [], error: null }
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(json.success).toBe(false);
    });

    it("should return 500 when messages query fails", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries(
        { data: SAMPLE_CONVERSATIONS, error: null },
        { data: null, error: { message: "Messages table unavailable" } }
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(json.success).toBe(false);
    });

    it("should return 500 when auth throws an unexpected error", async () => {
      vi.mocked(auth).mockRejectedValue(new Error("Auth service down"));

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(json.success).toBe(false);
    });

    it("TC-NB3-GAL-SVG: includes SVG-only items without imageUrl", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockBothQueries(
        { data: SAMPLE_CONVERSATIONS, error: null },
        {
          data: [
            {
              id: "msg-svg-only",
              content: "Layered SVG",
              role: "assistant",
              created_at: "2026-12-10T00:00:00Z",
              meta: {
                type: "image_gen",
                studioMode: "svg_layering",
                hasSvgOnlyPreview: true,
                svgAsset: {
                  storagePath: "test@example.com/c1/vec.svg",
                  layerCount: 3,
                  hasPngPreview: false,
                },
                prompt: "Minimalist badge",
              },
            },
          ],
          error: null,
        }
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.images).toHaveLength(1);
      expect(json.data.images[0].studioMode).toBe("svg_layering");
      expect(json.data.images[0].hasSvgOnlyPreview).toBe(true);
    });

    it("re-signs owned attachment URLs and wipes foreign attachments URLs", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );
      mockStorageCreateSignedUrls.mockResolvedValueOnce({
        data: [
          {
            path: "test@example.com/c1/owned.png",
            signedUrl: "https://signed.example/owned.png",
            error: null,
          },
        ],
        error: null,
      });
      mockBothQueries(
        { data: SAMPLE_CONVERSATIONS, error: null },
        {
          data: [
            {
              id: "msg-owned",
              content: "Owned image",
              role: "assistant",
              created_at: "2026-12-20T00:00:00Z",
              meta: {
                type: "image_gen",
                imageUrl: "https://stale.example/old.png",
                attachment: { storagePath: "test@example.com/c1/owned.png" },
                sourceAsset: {
                  url: "https://proj.supabase.co/storage/v1/object/public/attachments/victim@example.com/c1/secret.png",
                },
              },
            },
          ],
          error: null,
        }
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.images[0].url).toBe("https://signed.example/owned.png");
      expect(json.data.images[0].sourceAsset.url).toBe("");
      expect(mockStorageCreateSignedUrls).toHaveBeenCalledWith(
        ["test@example.com/c1/owned.png"],
        3600
      );
    });

    it("TC-BUG1-01 & TC-BUG1-02: applies .not('meta', 'is', null) and isolates 57014 timeout without leaking raw SQL error", async () => {
      vi.mocked(auth).mockResolvedValue(
        AUTHENTICATED_SESSION as unknown as ReturnType<typeof auth> extends Promise<infer T>
          ? T
          : never
      );

      const chain = mockBothQueries(
        { data: SAMPLE_CONVERSATIONS, error: null },
        {
          data: null,
          error: {
            code: "57014",
            details: null,
            hint: null,
            message: "canceling statement due to statement timeout",
          },
        }
      );

      const res = await GET(createRequest("/api/gallery?limit=20&offset=0"));
      const json = await res.json();

      expect(chain.not).toHaveBeenCalledWith("meta", "is", null);
      expect(res.status).toBe(500);
      expect(json.success).toBe(false);
      expect(JSON.stringify(json)).not.toContain("57014");
      expect(JSON.stringify(json)).not.toContain("canceling statement");
    });
  });
});
