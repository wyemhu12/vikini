// /app/api/chat-stream/route.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/features/auth/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: vi.fn(),
}));

vi.mock("@/lib/core/limits", () => ({
  getUserLimits: vi.fn(),
  tryConsumeDailyMessageQuota: vi.fn(),
}));

vi.mock("@/app/api/chat-stream/chatStreamCore", () => ({
  handleChatStreamCore: vi.fn(),
}));

const mockPerfEnd = vi.hoisted(() => vi.fn());
vi.mock("@/lib/utils/performance", () => ({
  createPerformanceMonitor: vi.fn(() => ({ end: mockPerfEnd, userId: "" })),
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

import { POST } from "./route";
import { auth } from "@/lib/features/auth/auth";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { getUserLimits, tryConsumeDailyMessageQuota } from "@/lib/core/limits";
import { handleChatStreamCore } from "@/app/api/chat-stream/chatStreamCore";
import { AppError, ServiceUnavailableError } from "@/lib/utils/errors";

const TEST_USER_EMAIL = "test@example.com";
const releaseMock = vi.fn().mockResolvedValue(undefined);

const BASIC_LIMITS = {
  userId: TEST_USER_EMAIL,
  email: TEST_USER_EMAIL,
  rank: "basic" as const,
  daily_message_limit: 100,
  max_file_size_mb: 10,
  features: { web_search: true, unlimited_gems: true },
  allowed_models: [],
};

function createRequest(
  method: string,
  url: string,
  body?: unknown,
  headers?: Record<string, string>
): NextRequest {
  const init = {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
  return new NextRequest(new URL(url, "http://localhost:3000"), init);
}

function mockAuthenticated() {
  vi.mocked(auth).mockResolvedValue({
    user: { email: TEST_USER_EMAIL },
  } as unknown as Awaited<ReturnType<typeof auth>>);
}

function mockUnauthenticated() {
  vi.mocked(auth).mockResolvedValue(null as unknown as Awaited<ReturnType<typeof auth>>);
}

function mockAllPassing() {
  mockAuthenticated();
  vi.mocked(getUserLimits).mockResolvedValue(BASIC_LIMITS);
  vi.mocked(consumeRateLimit).mockResolvedValue({
    allowed: true,
    retryAfterSeconds: 0,
    limit: 10,
    remaining: 9,
    resetInMs: 60000,
    backend: "upstash",
  });
  vi.mocked(tryConsumeDailyMessageQuota).mockResolvedValue({
    allowed: true,
    count: 6,
    limit: 100,
    remaining: 94,
    rank: "basic",
    release: releaseMock,
  });
  vi.mocked(handleChatStreamCore).mockResolvedValue(new Response("ok", { status: 200 }));
}

describe("/api/chat-stream", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    releaseMock.mockResolvedValue(undefined);
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("POST", () => {
    it("should return 400 PAYLOAD_TOO_LARGE when content-length exceeds limit", async () => {
      const twoMB = String(2 * 1024 * 1024);
      const req = new NextRequest(new URL("/api/chat-stream", "http://localhost:3000"), {
        method: "POST",
      });
      req.headers.set("content-length", twoMB);
      const res = await POST(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("PAYLOAD_TOO_LARGE");
    });

    it("should return 401 if not authenticated (no session)", async () => {
      mockUnauthenticated();

      const req = createRequest("POST", "/api/chat-stream", { content: "hi" });
      const res = await POST(req);

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("UNAUTHORIZED");
    });

    it("should return 401 if session has no valid canonical email", async () => {
      vi.mocked(auth).mockResolvedValue({
        user: { email: "   " },
      } as unknown as Awaited<ReturnType<typeof auth>>);

      const req = createRequest("POST", "/api/chat-stream", { content: "hi" });
      const res = await POST(req);

      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("UNAUTHORIZED");
    });

    it("should return 403 ACCESS_PENDING without consuming rate limit or DB quota when user is not whitelisted", async () => {
      mockAuthenticated();
      vi.mocked(getUserLimits).mockResolvedValue({
        ...BASIC_LIMITS,
        rank: "not_whitelisted",
        daily_message_limit: 0,
      });

      const req = createRequest("POST", "/api/chat-stream", { content: "hi" });
      const res = await POST(req);

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("ACCESS_PENDING");
      expect(json.error.rank).toBe("not_whitelisted");
      expect(consumeRateLimit).not.toHaveBeenCalled();
      expect(tryConsumeDailyMessageQuota).not.toHaveBeenCalled();
    });

    it("should return 429 RATE_LIMIT_EXCEEDED without touching daily quota RPC", async () => {
      mockAuthenticated();
      vi.mocked(getUserLimits).mockResolvedValue(BASIC_LIMITS);
      vi.mocked(consumeRateLimit).mockResolvedValue({
        allowed: false,
        retryAfterSeconds: 30,
        limit: 10,
        remaining: 0,
        resetInMs: 30000,
        backend: "upstash",
      });

      const req = createRequest("POST", "/api/chat-stream", { content: "hi" });
      const res = await POST(req);

      expect(res.status).toBe(429);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("RATE_LIMIT_EXCEEDED");
      expect(json.error.retryAfterSeconds).toBe(30);
      expect(tryConsumeDailyMessageQuota).not.toHaveBeenCalled();
    });

    it("should return 429 DAILY_LIMIT_EXCEEDED when atomic consume denies", async () => {
      mockAuthenticated();
      vi.mocked(getUserLimits).mockResolvedValue(BASIC_LIMITS);
      vi.mocked(consumeRateLimit).mockResolvedValue({
        allowed: true,
        retryAfterSeconds: 0,
        limit: 10,
        remaining: 9,
        resetInMs: 60000,
        backend: "upstash",
      });
      vi.mocked(tryConsumeDailyMessageQuota).mockResolvedValue({
        allowed: false,
        count: 100,
        limit: 100,
        remaining: 0,
        rank: "basic",
      });

      const req = createRequest("POST", "/api/chat-stream", { content: "hi" });
      const res = await POST(req);

      expect(res.status).toBe(429);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("DAILY_LIMIT_EXCEEDED");
      expect(json.error.count).toBe(100);
      expect(json.error.limit).toBe(100);
      expect(handleChatStreamCore).not.toHaveBeenCalled();
    });

    it("should return 200 streaming response and keep reserved quota without calling release", async () => {
      mockAllPassing();

      const req = createRequest("POST", "/api/chat-stream", { content: "Hello!" });
      const res = await POST(req);

      expect(res.status).toBe(200);
      expect(await res.text()).toBe("ok");
      expect(tryConsumeDailyMessageQuota).toHaveBeenCalledWith(TEST_USER_EMAIL, BASIC_LIMITS);
      expect(handleChatStreamCore).toHaveBeenCalledWith({
        req,
        userId: TEST_USER_EMAIL,
        onFirstModelOutput: expect.any(Function),
        onStreamSettled: expect.any(Function),
      });
      expect(releaseMock).not.toHaveBeenCalled();
    });

    it("D7-F02: returns 503 SERVICE_UNAVAILABLE without reserving daily quota when rate limiter fails closed", async () => {
      mockAllPassing();
      const { ServiceUnavailableError } = await import("@/lib/utils/errors");
      vi.mocked(consumeRateLimit).mockRejectedValueOnce(
        new ServiceUnavailableError("Rate limiting service temporarily unavailable")
      );

      const res = await POST(createRequest("POST", "/api/chat-stream", { content: "Hello!" }));
      expect(res.status).toBe(503);
      const json = await res.json();
      expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
      expect(tryConsumeDailyMessageQuota).not.toHaveBeenCalled();
      expect(handleChatStreamCore).not.toHaveBeenCalled();
    });

    it("D7-F06: refunds quota on pre-token stream settlement and locks quota after onFirstModelOutput", async () => {
      mockAllPassing();
      let capturedHooks: {
        onFirstModelOutput?: () => void;
        onStreamSettled?: () => Promise<void>;
      } = {};
      vi.mocked(handleChatStreamCore).mockImplementationOnce(async (params) => {
        capturedHooks = params;
        return new Response("sse", { status: 200 });
      });

      const res1 = await POST(createRequest("POST", "/api/chat-stream", { content: "Hi" }));
      expect(res1.status).toBe(200);
      expect(mockPerfEnd).not.toHaveBeenCalled();
      await capturedHooks.onStreamSettled?.();
      expect(releaseMock).toHaveBeenCalledTimes(1);
      expect(mockPerfEnd).toHaveBeenCalledWith(200, expect.objectContaining({ streaming: true }));

      releaseMock.mockClear();
      mockPerfEnd.mockClear();
      vi.mocked(handleChatStreamCore).mockImplementationOnce(async (params) => {
        capturedHooks = params;
        return new Response("sse", { status: 200 });
      });

      const res2 = await POST(createRequest("POST", "/api/chat-stream", { content: "Hi" }));
      expect(res2.status).toBe(200);
      capturedHooks.onFirstModelOutput?.();
      await capturedHooks.onStreamSettled?.();
      expect(releaseMock).not.toHaveBeenCalled();
      expect(mockPerfEnd).toHaveBeenCalledWith(
        200,
        expect.objectContaining({ streaming: true, ttftMs: expect.any(Number) })
      );
    });

    it("should refund reserved quota when handleChatStreamCore returns non-OK response (400/499/500)", async () => {
      mockAllPassing();
      vi.mocked(handleChatStreamCore).mockResolvedValueOnce(
        new Response("bad request", { status: 400 })
      );

      const res = await POST(createRequest("POST", "/api/chat-stream", { content: "Hello!" }));
      expect(res.status).toBe(400);
      expect(releaseMock).toHaveBeenCalledTimes(1);
      expect(mockPerfEnd).toHaveBeenCalledWith(400, { streaming: false });
    });

    it("should refund reserved quota and propagate status when handleChatStreamCore throws AppError", async () => {
      mockAllPassing();
      vi.mocked(handleChatStreamCore).mockRejectedValueOnce(
        new AppError("Gem not found", 404, "NOT_FOUND")
      );

      const res = await POST(createRequest("POST", "/api/chat-stream", { content: "Hello!" }));
      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("NOT_FOUND");
      expect(releaseMock).toHaveBeenCalledTimes(1);
    });

    it("should refund reserved quota and return 500 when handleChatStreamCore throws generic Error", async () => {
      mockAllPassing();
      vi.mocked(handleChatStreamCore).mockRejectedValueOnce(new Error("Something broke"));

      const res = await POST(createRequest("POST", "/api/chat-stream", { content: "Hello!" }));
      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(releaseMock).toHaveBeenCalledTimes(1);
    });

    it("should fail closed with 503 when tryConsumeDailyMessageQuota throws ServiceUnavailableError", async () => {
      mockAllPassing();
      vi.mocked(tryConsumeDailyMessageQuota).mockRejectedValueOnce(
        new ServiceUnavailableError("Unable to verify daily message quota")
      );

      const res = await POST(createRequest("POST", "/api/chat-stream", { content: "Hello!" }));
      expect(res.status).toBe(503);
      expect(handleChatStreamCore).not.toHaveBeenCalled();
    });

    it("should respect MAX_PAYLOAD_SIZE_MB env var for payload limit", async () => {
      process.env.MAX_PAYLOAD_SIZE_MB = "2";
      const onePointFiveMB = String(Math.floor(1.5 * 1024 * 1024));
      mockAllPassing();

      const req = new NextRequest(new URL("/api/chat-stream", "http://localhost:3000"), {
        method: "POST",
      });
      req.headers.set("content-length", onePointFiveMB);
      const res = await POST(req);

      expect(res.status).toBe(200);
    });

    it("should reject payload exceeding custom MAX_PAYLOAD_SIZE_MB", async () => {
      process.env.MAX_PAYLOAD_SIZE_MB = "0.5";
      const oneMB = String(1 * 1024 * 1024);
      const req = new NextRequest(new URL("/api/chat-stream", "http://localhost:3000"), {
        method: "POST",
      });
      req.headers.set("content-length", oneMB);
      const res = await POST(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error.code).toBe("PAYLOAD_TOO_LARGE");
    });
  });
});
