import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { mockGetSharedRedis, mockPostPinnedHttpsJson } = vi.hoisted(() => ({
  mockGetSharedRedis: vi.fn(),
  mockPostPinnedHttpsJson: vi.fn(),
}));

vi.mock("./redis.server", () => ({
  getSharedRedis: () => mockGetSharedRedis(),
}));

vi.mock("./ssrfGuard.server", () => ({
  postPinnedHttpsJson: (...args: unknown[]) => mockPostPinnedHttpsJson(...args),
}));

import {
  ERROR_RATE_EVENTS_KEY,
  ERROR_RATE_COOLDOWN_KEY,
  MAX_IN_FLIGHT_TRACKS,
  MAX_REDIS_ZSET_ENTRIES,
  WEBHOOK_TIMEOUT_MS,
  formatWebhookRequest,
  getErrorAlertConfig,
  resetErrorAlertingForTests,
  trackProductionError,
  type ErrorAlertPayload,
} from "./errorAlerting.server";

describe("errorAlerting.server (TC-SEC-06 / NP-03 / NP-04 / NP-05)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetErrorAlertingForTests();
    vi.stubEnv("ERROR_ALERT_THRESHOLD", "3");
    vi.stubEnv("ERROR_ALERT_WINDOW_SECONDS", "60");
    vi.stubEnv("ERROR_ALERT_COOLDOWN_SECONDS", "300");
    vi.stubEnv("ERROR_ALERT_WEBHOOK_URL", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetErrorAlertingForTests();
  });

  it("clamps config values safely and returns null for blank webhook URL", () => {
    vi.stubEnv("ERROR_ALERT_THRESHOLD", "0");
    vi.stubEnv("ERROR_ALERT_WINDOW_SECONDS", "5");
    vi.stubEnv("ERROR_ALERT_COOLDOWN_SECONDS", "999999");
    vi.stubEnv("ERROR_ALERT_WEBHOOK_URL", "   ");

    const cfg = getErrorAlertConfig();
    expect(cfg.threshold).toBe(20);
    expect(cfg.windowSeconds).toBe(10);
    expect(cfg.cooldownSeconds).toBe(86400);
    expect(cfg.webhookUrl).toBeNull();
  });

  it("formats Discord (including ptb/canary), Slack, Telegram (stripping chat_id), and Generic JSON payloads", () => {
    const samplePayload: ErrorAlertPayload = {
      event: "error_rate_alert",
      service: "vikini",
      count: 5,
      threshold: 3,
      windowSeconds: 60,
      cooldownSeconds: 300,
      sampleMessage: "DB timeout",
      sampleContext: "route=/api/chat-stream/route",
      backend: "upstash",
      timestamp: "2026-12-21T12:00:00.000Z",
    };

    for (const host of ["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"]) {
      const req = formatWebhookRequest(
        new URL(`https://${host}/api/webhooks/123/abc`),
        samplePayload
      );
      expect(req).not.toBeNull();
      expect(typeof req?.body.content).toBe("string");
      expect(String(req?.body.content)).toContain("route=/api/chat-stream/route");
    }

    const slack = formatWebhookRequest(
      new URL("https://hooks.slack.com/services/T1/B1/S1"),
      samplePayload
    );
    expect(typeof slack?.body.text).toBe("string");

    const tg = formatWebhookRequest(
      new URL("https://api.telegram.org/bot123:tok/sendMessage?chat_id=-10042"),
      samplePayload
    );
    expect(tg).not.toBeNull();
    expect(tg?.targetUrl).toBe("https://api.telegram.org/bot123:tok/sendMessage");
    expect(tg?.body.chat_id).toBe("-10042");
    expect(typeof tg?.body.text).toBe("string");

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const tgMissingChat = formatWebhookRequest(
        new URL("https://api.telegram.org/bot123:tok/sendMessage"),
        samplePayload
      );
      expect(tgMissingChat).toBeNull();
    } finally {
      consoleSpy.mockRestore();
    }

    const generic = formatWebhookRequest(new URL("https://alerts.example/ingest"), samplePayload);
    expect(generic?.body).toEqual(samplePayload);
  });

  it("uses atomic 1-RTT Lua script on Upstash Redis, respects cooldown, and redacts secrets while keeping /api/ routes", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const mockEval = vi.fn().mockResolvedValueOnce([3, 1]).mockResolvedValueOnce([4, 0]);
    mockGetSharedRedis.mockReturnValue({ eval: mockEval });
    mockPostPinnedHttpsJson.mockResolvedValue({ statusCode: 200 });
    vi.stubEnv("ERROR_ALERT_WEBHOOK_URL", "https://hooks.slack.com/services/T/B/S");

    try {
      const first = await trackProductionError(
        new Error(
          "Boom with ERROR_ALERT_WEBHOOK_URL=https://alerts.example/secret-val and GEMINI_API_KEY"
        ),
        "route=/api/chat-stream/route cookie: __Host-next-auth.session-token=tok; email=u@example.com path=/api/x?token=abc"
      );

      expect(first).toEqual({
        count: 3,
        alertTriggered: true,
        webhookAttempted: true,
        webhookDelivered: true,
        backend: "upstash",
      });

      expect(mockEval).toHaveBeenCalledTimes(1);
      const [luaScript, keys, args] = mockEval.mock.calls[0] as [string, string[], unknown[]];
      expect(luaScript).toContain("ZREMRANGEBYRANK");
      expect(keys).toEqual([ERROR_RATE_EVENTS_KEY, ERROR_RATE_COOLDOWN_KEY]);
      expect(args).toHaveLength(7);
      expect(args[2]).toBe(3);
      expect(String(args[3])).toMatch(/^\d+:/);
      expect(args[6]).toBe(MAX_REDIS_ZSET_ENTRIES);

      expect(mockPostPinnedHttpsJson).toHaveBeenCalledWith(
        "https://hooks.slack.com/services/T/B/S",
        expect.objectContaining({ text: expect.stringContaining("route=/api/chat-stream/route") }),
        { timeoutMs: WEBHOOK_TIMEOUT_MS }
      );

      const alertLogCall = consoleSpy.mock.calls.find((c) => c[0] === "[ALERT]");
      expect(alertLogCall).toBeDefined();
      const alertJson = String(alertLogCall?.[1]);
      expect(alertJson).toContain("route=/api/chat-stream/route");
      expect(alertJson).not.toContain("secret-val");
      expect(alertJson).not.toContain("GEMINI_API_KEY");
      expect(alertJson).not.toContain("tok;");
      expect(alertJson).not.toContain("u@example.com");
      expect(alertJson).not.toContain("=abc");

      // Next error inside cooldown must NOT re-trigger alert or webhook
      const second = await trackProductionError(new Error("another"), "route=/api/x");
      expect(second).toEqual({
        count: 4,
        alertTriggered: false,
        webhookAttempted: false,
        webhookDelivered: false,
        backend: "upstash",
      });
      expect(mockPostPinnedHttpsJson).toHaveBeenCalledTimes(1);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("falls back to bounded in-memory sliding window when Redis is unavailable or throws", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockGetSharedRedis.mockReturnValue(null);

    try {
      expect((await trackProductionError(new Error("e1"))).alertTriggered).toBe(false);
      expect((await trackProductionError(new Error("e2"))).alertTriggered).toBe(false);
      const third = await trackProductionError(new Error("e3"));
      expect(third.backend).toBe("memory");
      expect(third.alertTriggered).toBe(true);
      expect(third.count).toBe(3);

      // Cooldown blocks 4th alert in memory fallback
      const fourth = await trackProductionError(new Error("e4"));
      expect(fourth.alertTriggered).toBe(false);
      expect(fourth.count).toBe(4);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("NP-04: enforces MAX_IN_FLIGHT_TRACKS inside trackProductionError and swallows webhook failures", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const pendingResolvers: Array<(value: unknown) => void> = [];
    mockGetSharedRedis.mockReturnValue({
      eval: () =>
        new Promise((resolve) => {
          pendingResolvers.push(resolve);
        }),
    });

    try {
      const inflight = Array.from({ length: MAX_IN_FLIGHT_TRACKS }, () =>
        trackProductionError(new Error("storm"))
      );
      const overflow = await trackProductionError(new Error("overflow"));
      expect(overflow).toEqual({
        count: 0,
        alertTriggered: false,
        webhookAttempted: false,
        webhookDelivered: false,
        backend: "skipped",
      });

      for (const resolve of pendingResolvers) {
        resolve([1, 0]);
      }
      await Promise.all(inflight);

      // Webhook failure does not throw or reject
      mockGetSharedRedis.mockReturnValue({ eval: vi.fn().mockResolvedValue([3, 1]) });
      mockPostPinnedHttpsJson.mockRejectedValueOnce(new Error("TLS/SSRF rejected"));
      vi.stubEnv("ERROR_ALERT_WEBHOOK_URL", "https://hooks.slack.com/services/T/B/S");

      const failedWebhook = await trackProductionError(new Error("trigger"));
      expect(failedWebhook.alertTriggered).toBe(true);
      expect(failedWebhook.webhookAttempted).toBe(true);
      expect(failedWebhook.webhookDelivered).toBe(false);
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
