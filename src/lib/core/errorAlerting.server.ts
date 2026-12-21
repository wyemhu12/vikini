/**
 * Production Error-Rate Tracking & Alerting (Server-Side Only)
 *
 * Design invariants:
 * - Zero recursion: NEVER imports `logger` or calls `logger.error`; emits `[ALERT]` and internal
 *   diagnostics strictly via `console.error`.
 * - Zero TOCTOU DNS Rebinding: delivers optional HTTPS webhooks exclusively via `postPinnedHttpsJson()`.
 * - Atomic 1-RTT sliding-window counter + cooldown lock on Upstash Redis, with bounded in-memory
 *   fallback when Redis is unavailable or failing.
 * - Unified bounded concurrency cap (`MAX_IN_FLIGHT_TRACKS`) enforced inside `trackProductionError()`.
 */
import crypto from "node:crypto";
import { getSharedRedis } from "./redis.server";
import { postPinnedHttpsJson } from "./ssrfGuard.server";
import { redactAlertContext, sanitizeError } from "@/lib/utils/errors";

export const ERROR_RATE_EVENTS_KEY = "alert:error-rate:events";
export const ERROR_RATE_COOLDOWN_KEY = "alert:error-rate:cooldown";
export const DEFAULT_ERROR_ALERT_THRESHOLD = 20;
export const DEFAULT_ERROR_ALERT_WINDOW_SECONDS = 300;
export const DEFAULT_ERROR_ALERT_COOLDOWN_SECONDS = 900;
export const WEBHOOK_TIMEOUT_MS = 3000;
export const MAX_IN_FLIGHT_TRACKS = 32;
export const MAX_REDIS_ZSET_ENTRIES = 10000;

const MAX_MESSAGE_LENGTH = 300;
const MAX_CONTEXT_LENGTH = 300;

const DISCORD_HOSTS: ReadonlySet<string> = new Set([
  "discord.com",
  "discordapp.com",
  "ptb.discord.com",
  "canary.discord.com",
]);

const ERROR_RATE_ALERT_LUA = `
local events_key = KEYS[1]
local cooldown_key = KEYS[2]
local now_ms = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local threshold = tonumber(ARGV[3])
local member = ARGV[4]
local window_ttl_sec = tonumber(ARGV[5])
local cooldown_sec = tonumber(ARGV[6])
local max_entries = tonumber(ARGV[7])

local cutoff = now_ms - window_ms
redis.call("ZREMRANGEBYSCORE", events_key, "-inf", cutoff)
redis.call("ZADD", events_key, now_ms, member)
redis.call("ZREMRANGEBYRANK", events_key, 0, -(max_entries + 1))
redis.call("EXPIRE", events_key, window_ttl_sec)

local count = redis.call("ZCARD", events_key)
local should_alert = 0
if count >= threshold then
  local locked = redis.call("SET", cooldown_key, tostring(now_ms), "EX", cooldown_sec, "NX")
  if locked then
    should_alert = 1
  end
end
return { count, should_alert }
`.trim();

export interface ErrorAlertConfig {
  threshold: number;
  windowSeconds: number;
  cooldownSeconds: number;
  webhookUrl: string | null;
}

export interface ErrorAlertPayload {
  event: "error_rate_alert";
  service: "vikini";
  count: number;
  threshold: number;
  windowSeconds: number;
  cooldownSeconds: number;
  sampleMessage: string;
  sampleContext?: string;
  backend: "upstash" | "memory";
  timestamp: string;
}

export interface FormattedWebhookRequest {
  targetUrl: string;
  body: Record<string, unknown>;
}

export interface TrackErrorResult {
  count: number;
  alertTriggered: boolean;
  webhookAttempted: boolean;
  webhookDelivered: boolean;
  backend: "upstash" | "memory" | "skipped";
}

let inFlightTracks = 0;
let memoryEvents: number[] = [];
let memoryCooldownUntilMs = 0;

function parseClampedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function getErrorAlertConfig(): ErrorAlertConfig {
  const rawWebhook = process.env.ERROR_ALERT_WEBHOOK_URL?.trim();
  return {
    threshold: parseClampedInt(
      process.env.ERROR_ALERT_THRESHOLD,
      DEFAULT_ERROR_ALERT_THRESHOLD,
      1,
      10000
    ),
    windowSeconds: parseClampedInt(
      process.env.ERROR_ALERT_WINDOW_SECONDS,
      DEFAULT_ERROR_ALERT_WINDOW_SECONDS,
      10,
      86400
    ),
    cooldownSeconds: parseClampedInt(
      process.env.ERROR_ALERT_COOLDOWN_SECONDS,
      DEFAULT_ERROR_ALERT_COOLDOWN_SECONDS,
      30,
      86400
    ),
    webhookUrl: rawWebhook ? rawWebhook : null,
  };
}

function buildAlertSummaryText(payload: ErrorAlertPayload): string {
  const parts = [
    `[Vikini ALERT] Error rate spike: ${payload.count}/${payload.threshold} errors in ${payload.windowSeconds}s (${payload.backend})`,
    `Message: ${payload.sampleMessage}`,
  ];
  if (payload.sampleContext) {
    parts.push(`Context: ${payload.sampleContext}`);
  }
  parts.push(`Time: ${payload.timestamp}`);
  return parts.join("\n");
}

export function formatWebhookRequest(
  rawUrl: URL,
  payload: ErrorAlertPayload
): FormattedWebhookRequest | null {
  const host = rawUrl.hostname.toLowerCase();
  const summaryText = buildAlertSummaryText(payload);

  if (DISCORD_HOSTS.has(host) && rawUrl.pathname.startsWith("/api/webhooks/")) {
    return {
      targetUrl: rawUrl.toString(),
      body: { content: summaryText },
    };
  }

  if (host === "hooks.slack.com") {
    return {
      targetUrl: rawUrl.toString(),
      body: { text: summaryText },
    };
  }

  if (host === "api.telegram.org" && /^\/bot[^/]+\/sendMessage$/i.test(rawUrl.pathname)) {
    const chatId = rawUrl.searchParams.get("chat_id")?.trim();
    if (!chatId) {
      console.error("[ALERT_INTERNAL]", "Telegram webhook URL missing required chat_id parameter");
      return null;
    }
    const cleanUrl = new URL(rawUrl.toString());
    cleanUrl.searchParams.delete("chat_id");
    return {
      targetUrl: cleanUrl.toString(),
      body: { chat_id: chatId, text: summaryText },
    };
  }

  return {
    targetUrl: rawUrl.toString(),
    body: payload as unknown as Record<string, unknown>,
  };
}

function recordMemoryEvent(
  nowMs: number,
  config: ErrorAlertConfig
): { count: number; shouldAlert: boolean } {
  const cutoff = nowMs - config.windowSeconds * 1000;
  memoryEvents = memoryEvents.filter((ts) => ts > cutoff);
  memoryEvents.push(nowMs);
  if (memoryEvents.length > MAX_REDIS_ZSET_ENTRIES) {
    memoryEvents.splice(0, memoryEvents.length - MAX_REDIS_ZSET_ENTRIES);
  }
  const count = memoryEvents.length;
  let shouldAlert = false;
  if (count >= config.threshold && nowMs >= memoryCooldownUntilMs) {
    memoryCooldownUntilMs = nowMs + config.cooldownSeconds * 1000;
    shouldAlert = true;
  }
  return { count, shouldAlert };
}

function parseLuaResult(raw: unknown): { count: number; shouldAlert: boolean } | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const count = Number(raw[0]);
  const flag = Number(raw[1]);
  if (!Number.isFinite(count) || !Number.isFinite(flag)) return null;
  return { count, shouldAlert: flag === 1 };
}

async function recordErrorEvent(
  nowMs: number,
  config: ErrorAlertConfig
): Promise<{ count: number; shouldAlert: boolean; backend: "upstash" | "memory" }> {
  const redis = getSharedRedis();
  if (!redis) {
    const mem = recordMemoryEvent(nowMs, config);
    return { ...mem, backend: "memory" };
  }

  try {
    const member = `${nowMs}:${crypto.randomUUID()}`;
    const windowMs = config.windowSeconds * 1000;
    const windowTtlSec = config.windowSeconds + 60;
    const raw = await redis.eval(
      ERROR_RATE_ALERT_LUA,
      [ERROR_RATE_EVENTS_KEY, ERROR_RATE_COOLDOWN_KEY],
      [
        nowMs,
        windowMs,
        config.threshold,
        member,
        windowTtlSec,
        config.cooldownSeconds,
        MAX_REDIS_ZSET_ENTRIES,
      ]
    );
    const parsed = parseLuaResult(raw);
    if (parsed) {
      return { ...parsed, backend: "upstash" };
    }
    console.error("[ALERT_INTERNAL]", "Unexpected Redis Lua response shape; using memory fallback");
  } catch (err: unknown) {
    console.error(
      "[ALERT_INTERNAL]",
      "Redis error-rate tracking failed:",
      sanitizeError(err, true)
    );
  }

  const mem = recordMemoryEvent(nowMs, config);
  return { ...mem, backend: "memory" };
}

export async function trackProductionError(
  error: unknown,
  context?: string
): Promise<TrackErrorResult> {
  if (inFlightTracks >= MAX_IN_FLIGHT_TRACKS) {
    return {
      count: 0,
      alertTriggered: false,
      webhookAttempted: false,
      webhookDelivered: false,
      backend: "skipped",
    };
  }

  inFlightTracks++;
  try {
    const nowMs = Date.now();
    const config = getErrorAlertConfig();
    const { count, shouldAlert, backend } = await recordErrorEvent(nowMs, config);

    if (!shouldAlert) {
      return {
        count,
        alertTriggered: false,
        webhookAttempted: false,
        webhookDelivered: false,
        backend,
      };
    }

    const sampleMessage = sanitizeError(error, true).slice(0, MAX_MESSAGE_LENGTH);
    const sampleContext = context
      ? redactAlertContext(context).slice(0, MAX_CONTEXT_LENGTH)
      : undefined;

    const payload: ErrorAlertPayload = {
      event: "error_rate_alert",
      service: "vikini",
      count,
      threshold: config.threshold,
      windowSeconds: config.windowSeconds,
      cooldownSeconds: config.cooldownSeconds,
      sampleMessage,
      ...(sampleContext ? { sampleContext } : {}),
      backend,
      timestamp: new Date(nowMs).toISOString(),
    };

    console.error("[ALERT]", JSON.stringify(payload));

    if (!config.webhookUrl) {
      return {
        count,
        alertTriggered: true,
        webhookAttempted: false,
        webhookDelivered: false,
        backend,
      };
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(config.webhookUrl);
    } catch {
      console.error("[ALERT_INTERNAL]", "Invalid ERROR_ALERT_WEBHOOK_URL format");
      return {
        count,
        alertTriggered: true,
        webhookAttempted: false,
        webhookDelivered: false,
        backend,
      };
    }

    const formatted = formatWebhookRequest(parsedUrl, payload);
    if (!formatted) {
      return {
        count,
        alertTriggered: true,
        webhookAttempted: false,
        webhookDelivered: false,
        backend,
      };
    }

    try {
      const res = await postPinnedHttpsJson(formatted.targetUrl, formatted.body, {
        timeoutMs: WEBHOOK_TIMEOUT_MS,
      });
      const delivered = res.statusCode >= 200 && res.statusCode < 300;
      if (!delivered) {
        console.error("[ALERT_INTERNAL]", `Alert webhook returned HTTP ${res.statusCode}`);
      }
      return {
        count,
        alertTriggered: true,
        webhookAttempted: true,
        webhookDelivered: delivered,
        backend,
      };
    } catch (err: unknown) {
      console.error("[ALERT_INTERNAL]", "Alert webhook delivery failed:", sanitizeError(err, true));
      return {
        count,
        alertTriggered: true,
        webhookAttempted: true,
        webhookDelivered: false,
        backend,
      };
    }
  } catch (err: unknown) {
    console.error(
      "[ALERT_INTERNAL]",
      "Unexpected errorAlerting failure:",
      sanitizeError(err, true)
    );
    return {
      count: 0,
      alertTriggered: false,
      webhookAttempted: false,
      webhookDelivered: false,
      backend: "skipped",
    };
  } finally {
    inFlightTracks--;
  }
}

export function createProductionErrorTracker(): (error: Error, context?: string) => void {
  return (error: Error, context?: string) => {
    void trackProductionError(error, context).catch(() => {});
  };
}

export function resetErrorAlertingForTests(): void {
  inFlightTracks = 0;
  memoryEvents = [];
  memoryCooldownUntilMs = 0;
}
