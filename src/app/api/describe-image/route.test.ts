// Tests for /api/describe-image route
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

vi.mock("@/lib/core/genaiClient", () => ({
  getGenAIClient: () => ({
    models: {
      generateContent: mockGenerateContent,
    },
  }),
}));

vi.mock("@/lib/core/limits", () => ({
  getUserProfile: vi.fn(),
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
import { POST } from "./route";
import { auth } from "@/lib/features/auth/auth";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getUserProfile } from "@/lib/core/limits";

// ── Helpers ───────────────────────────────────────────────────────────
const TEST_EMAIL = "test@example.com";
const TEST_USER_ID = "user-123";

function createRequest(body?: unknown): NextRequest {
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
  return new NextRequest(new URL("/api/describe-image", "http://localhost:3000"), init);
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

// ── Tests ─────────────────────────────────────────────────────────────
describe("/api/describe-image", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUserProfile).mockResolvedValue({
      rank: "basic",
      is_blocked: false,
    } as unknown as Awaited<ReturnType<typeof getUserProfile>>);
  });

  // ── Auth ─────────────────────────────────────────────────────────────
  describe("POST - Auth", () => {
    it("should return 401 if not authenticated", async () => {
      mockUnauthenticated();

      const req = createRequest({ imageUrl: "data:image/png;base64,abc" });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(401);
      expect(json.success).toBe(false);
    });
  });

  // ── Rate Limiting ───────────────────────────────────────────────────
  describe("POST - Rate Limiting", () => {
    it("should return 429 when rate limited", async () => {
      mockAuthenticated();
      mockRateLimitExceeded();

      const req = createRequest({ imageUrl: "data:image/png;base64,abc" });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(429);
      expect(json.success).toBe(false);
    });
  });

  // ── Gatekeeper ──────────────────────────────────────────────────────
  describe("POST - Gatekeeper", () => {
    it("should return 503 if user profile is unavailable", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      vi.mocked(getUserProfile).mockResolvedValue(null);

      const req = createRequest({ imageUrl: "data:image/png;base64,abc" });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(503);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
    });

    it("should return 403 if user is blocked", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      vi.mocked(getUserProfile).mockResolvedValue({
        rank: "basic",
        is_blocked: true,
      } as unknown as Awaited<ReturnType<typeof getUserProfile>>);

      const req = createRequest({ imageUrl: "data:image/png;base64,abc" });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(403);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("USER_BLOCKED");
    });

    it("should return 403 if user rank is not_whitelisted", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      vi.mocked(getUserProfile).mockResolvedValue({
        rank: "not_whitelisted",
        is_blocked: false,
      } as unknown as Awaited<ReturnType<typeof getUserProfile>>);

      const req = createRequest({ imageUrl: "data:image/png;base64,abc" });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(403);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("ACCESS_PENDING");
    });
  });

  // ── Validation ──────────────────────────────────────────────────────
  describe("POST - Validation", () => {
    it("should return 400 if imageUrl is missing", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest({});
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
    });

    it("should return 400 if imageUrl is empty string", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest({ imageUrl: "" });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
    });
  });

  // ── Happy Path ──────────────────────────────────────────────────────
  describe("POST - Success", () => {
    it("should return description for data URL image", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockGenerateContent.mockResolvedValue({
        text: "A stunning sunset over the ocean with warm golden light",
        candidates: [
          {
            content: {
              parts: [
                {
                  text: "A stunning sunset over the ocean with warm golden light",
                },
              ],
            },
          },
        ],
      });

      const req = createRequest({
        imageUrl: "data:image/png;base64,iVBORw0KGgo=",
      });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.description).toBe("A stunning sunset over the ocean with warm golden light");

      // Verify Gemini was called with correct params (TC-DI-01 & TC-DI-02)
      expect(mockGenerateContent).toHaveBeenCalledOnce();
      const callArgs = mockGenerateContent.mock.calls[0][0];
      expect(callArgs.model).toBe("gemini-3.5-flash-lite");
      expect(callArgs.config).toEqual({
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      });
      expect(callArgs.contents[0].parts[0].inlineData.mimeType).toBe("image/png");
    });

    it("TC-DI-03: filters out thought: true parts at index 0 when falling back to candidates", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockGenerateContent.mockResolvedValue({
        text: undefined,
        candidates: [
          {
            content: {
              parts: [{ text: "internal reasoning", thought: true }, { text: "A red fox" }],
            },
          },
        ],
      });

      const req = createRequest({
        imageUrl: "data:image/png;base64,iVBORw0KGgo=",
      });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.description).toBe("A red fox");
    });

    it("should handle function-type text response", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockGenerateContent.mockResolvedValue({
        text: () => "Description from function",
        candidates: [],
      });

      const req = createRequest({
        imageUrl: "data:image/jpeg;base64,/9j/4AAQ",
      });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.description).toBe("Description from function");
    });
  });

  // ── Error Handling ──────────────────────────────────────────────────
  describe("POST - Error handling", () => {
    it("should return 500 when Gemini call fails", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockGenerateContent.mockRejectedValue(new Error("Gemini API error"));

      const req = createRequest({
        imageUrl: "data:image/png;base64,iVBORw0KGgo=",
      });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(json.success).toBe(false);
    });

    it("should reject remote URL targeting private IP with 400 ValidationError (SSRF protection)", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      const req = createRequest({
        imageUrl: "http://127.0.0.1/admin.png",
      });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error.message).toContain(
        "Access to private or restricted network addresses is forbidden"
      );
    });

    it("should fetch remote image using fetchSafeImage and describe it", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();
      mockGenerateContent.mockResolvedValue({
        text: "Remote image description",
        candidates: [],
      });

      const ssrfModule = await import("@/lib/core/ssrfGuard.server");
      const spy = vi.spyOn(ssrfModule, "fetchSafeImage").mockResolvedValueOnce({
        buffer: Buffer.from("fake-png-data"),
        mimeType: "image/png",
      });

      const req = createRequest({
        imageUrl: "https://example.com/safe.png",
      });
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.description).toBe("Remote image description");
      expect(spy).toHaveBeenCalledWith("https://example.com/safe.png");
      spy.mockRestore();
    });

    it("TC-A3-02 / NP-04: rejects invalid JSON, non-base64 data URL, SVG data URL, and >10MB decoded payload without calling Gemini", async () => {
      mockAuthenticated();
      mockRateLimitAllowed();

      // (a) malformed JSON
      const badJsonReq = new NextRequest(new URL("/api/describe-image", "http://localhost:3000"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad",
      });
      expect((await POST(badJsonReq)).status).toBe(400);

      // (b) image/svg+xml
      expect(
        (await POST(createRequest({ imageUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" })))
          .status
      ).toBe(400);

      // (c) missing ;base64,
      expect((await POST(createRequest({ imageUrl: "data:image/png,iVBORw0KGgo=" }))).status).toBe(
        400
      );

      // (d) >10MB decoded base64 (~13.4MB base64 chars -> > 10MB binary)
      const largeB64 = "A".repeat(14 * 1024 * 1024);
      expect(
        (await POST(createRequest({ imageUrl: `data:image/png;base64,${largeB64}` }))).status
      ).toBe(400);

      expect(mockGenerateContent).not.toHaveBeenCalled();
    });
  });
});
