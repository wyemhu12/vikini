// /lib/features/live/liveTypes.ts
// Shared types, Zod schemas, voice allowlist, dictation text merger, and Live Interactions event parser.

import type { ClientEvent } from "@google/genai";
import { z } from "zod";
import { LIVE_MODEL_IDS, UUID_REGEX } from "@/lib/utils/constants";
import { AppError, ValidationError } from "@/lib/utils/errors";

export function parseBoundedJson(rawText: string, maxBytes: number): unknown {
  if (new TextEncoder().encode(rawText).byteLength > maxBytes) {
    throw new AppError("Request payload too large", 413, "PAYLOAD_TOO_LARGE");
  }
  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new ValidationError("Invalid JSON body");
  }
}

export type LiveSessionMode = "dictation" | "live_1" | "live_duplex";

export type LiveContextType = "chat" | "novelcrafter_workshop" | "image_studio";

export interface LiveVoicePreset {
  id: string;
  label: string;
}

export const CURATED_LIVE_VOICES: readonly LiveVoicePreset[] = [
  { id: "Aoede", label: "Aoede" },
  { id: "Charon", label: "Charon" },
  { id: "Fenrir", label: "Fenrir" },
  { id: "Kore", label: "Kore" },
  { id: "Puck", label: "Puck" },
  { id: "Leda", label: "Leda" },
  { id: "Orus", label: "Orus" },
  { id: "Zephyr", label: "Zephyr" },
  { id: "Autonoe", label: "Autonoe" },
  { id: "Callirrhoe", label: "Callirrhoe" },
  { id: "Despina", label: "Despina" },
  { id: "Erinome", label: "Erinome" },
] as const;

const VOICE_IDS = new Set<string>(CURATED_LIVE_VOICES.map((v) => v.id));

export const WorkshopLiveContextSchema = z.object({
  storyId: z.string().min(1).max(120),
  storyTitle: z.string().max(300).optional(),
  chapterTitle: z.string().max(300).optional(),
  chapterProse: z.string().max(20000).optional(),
  storyBibleSummary: z.string().max(16000).optional(),
  selectedCodexLabels: z.array(z.string().max(120)).max(12).optional(),
});

export type WorkshopLiveContextInput = z.infer<typeof WorkshopLiveContextSchema>;

export const LiveTokenRequestSchema = z.object({
  mode: z.enum(["dictation", "live_1", "live_duplex"]),
  contextType: z.enum(["chat", "novelcrafter_workshop", "image_studio"]).optional(),
  conversationId: z.string().regex(UUID_REGEX, "Invalid conversationId").nullable().optional(),
  gemId: z.string().regex(UUID_REGEX, "Invalid gemId").nullable().optional(),
  personaId: z.string().regex(UUID_REGEX, "Invalid personaId").nullable().optional(),
  voiceName: z
    .string()
    .refine((v) => VOICE_IDS.has(v), "Unsupported preset voice")
    .optional(),
  languageCode: z.enum(["vi-VN", "en-US"]).optional(),
  thinkingLevel: z.enum(["minimal", "low", "medium"]).optional(),
  enableVideo: z.boolean().optional(),
  enableWebSearch: z.boolean().optional(),
  forceTakeover: z.boolean().optional(),
  workshopContext: WorkshopLiveContextSchema.optional(),
  resumeSummary: z.string().max(2000).optional(),
});

export type LiveTokenRequest = z.infer<typeof LiveTokenRequestSchema>;

export interface LiveTokenResponseData {
  sessionId: string;
  mode: LiveSessionMode;
  model:
    | typeof LIVE_MODEL_IDS.TRANSCRIBE_LIVE
    | typeof LIVE_MODEL_IDS.LIVE_1
    | typeof LIVE_MODEL_IDS.LIVE_DUPLEX_1;
  transportProtocol: "bidi_websocket" | "interactions_webrtc";
  authToken: string;
  interactionId?: string;
  languageCodes?: string[];
  expiresAt: string;
  maxDurationSeconds: number;
  remainingSecondsToday: number | null;
  isByok: boolean;
  capabilities: {
    videoAllowed: boolean;
    webSearchEnabled: boolean;
    ragToolEnabled: boolean;
    projectId: string | null;
  };
}

export const LiveUsageRequestSchema = z.object({
  sessionId: z.string().regex(UUID_REGEX, "Invalid sessionId"),
  mode: z.enum(["dictation", "live_1", "live_duplex"]),
  action: z.enum(["heartbeat", "finalize"]),
  interactionId: z.string().max(200).optional(),
});

export type LiveUsageRequest = z.infer<typeof LiveUsageRequestSchema>;

export interface LiveUsageResponseData {
  accountedDeltaSeconds: number;
  usedSecondsToday: number;
  limitSecondsToday: number | null;
  remainingSecondsToday: number | null;
  shouldDisconnect: boolean;
}

export const LiveToolRequestSchema = z.object({
  sessionId: z.string().regex(UUID_REGEX, "Invalid sessionId"),
  conversationId: z.string().regex(UUID_REGEX, "Invalid conversationId"),
  toolName: z.literal("search_project_knowledge"),
  args: z.object({
    query: z.string().trim().min(1).max(500),
    limit: z.number().int().min(1).max(5).optional(),
  }),
});

export type LiveToolRequest = z.infer<typeof LiveToolRequestSchema>;

export interface LiveToolResponseData {
  results: Array<{ filename: string; content: string; similarity: number }>;
}

export const LiveTranscriptTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(12000),
  timestampMs: z.number().int().nonnegative().optional(),
});

export type LiveTranscriptTurn = z.infer<typeof LiveTranscriptTurnSchema>;

export const LiveTranscriptRequestSchema = z.object({
  conversationId: z.string().regex(UUID_REGEX, "Invalid conversationId"),
  sessionId: z.string().regex(UUID_REGEX, "Invalid sessionId"),
  model: z.enum([LIVE_MODEL_IDS.LIVE_1, LIVE_MODEL_IDS.LIVE_DUPLEX_1]),
  durationSec: z.number().int().min(0).max(86400),
  isByok: z.boolean(),
  turns: z.array(LiveTranscriptTurnSchema).min(1).max(200),
});

export type LiveTranscriptRequest = z.infer<typeof LiveTranscriptRequestSchema>;

export interface DailyLiveUsage {
  utcDate: string;
  dictationSeconds: number;
  live1Seconds: number;
  liveDuplexSeconds: number;
}

export interface DynamicFeaturesLimitsResponse {
  currentUser: {
    rank: "basic" | "pro" | "admin";
    dailyMessagesUsed: number;
    hasByok?: boolean;
    liveUsageToday: DailyLiveUsage;
  };
  ranks: Array<{
    rank: "basic" | "pro" | "admin";
    dailyMessageLimit: number;
    maxFileSizeMb: number;
    dailyDictationMinutes: number;
    dailyLive1Minutes: number;
    dailyLiveDuplexMinutes: number;
    features: {
      web_search: boolean;
      unlimited_gems: boolean;
      live_voice: boolean;
      live_video: boolean;
    };
    imageBatchLimits: {
      source: "rank_config" | "system_constant";
      maxBatchSize: number;
      quotas: Record<number, number>;
    };
    allowedModels: Array<{
      id: string;
      name: string;
      uiGroup: string;
      contextWindow: number;
      priceTier: "free" | "budget" | "standard" | "premium";
    }>;
  }>;
}

/**
 * Replaces the active Smart Dictation segment on top of existing prefix text
 * without duplicating cumulative hypothesis updates.
 */
export function mergeSmartDictationText(prefix: string, cumulativeTranscript: string): string {
  const cleanTranscript = cumulativeTranscript.trimStart();
  if (!cleanTranscript) return prefix;
  if (!prefix) return cleanTranscript;
  const needsSpace = !/\s$/.test(prefix);
  return `${prefix}${needsSpace ? " " : ""}${cleanTranscript}`;
}

export {
  parseLiveInteractionEvent,
  type LiveStepKind,
  type ParsedLiveInteractionEvent,
} from "./liveEventParser";

export interface LiveConnectionLike {
  send: (input: ClientEvent) => Promise<void>;
  receive: () => AsyncGenerator<unknown>;
  cancel: () => Promise<void>;
}

export function buildLiveResumeSummary(turns: readonly LiveTranscriptTurn[]): string {
  return turns
    .slice(-6)
    .map((t) => `${t.role === "user" ? "User" : "Assistant"}: ${t.content}`)
    .join("\n")
    .slice(0, 1800);
}

export async function postLiveUsageAction(
  sessionId: string,
  mode: LiveSessionMode,
  action: "heartbeat" | "finalize",
  keepalive = false
): Promise<{ shouldDisconnect?: boolean; remainingSecondsToday?: number | null } | null> {
  try {
    const res = await fetch("/api/live/usage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive,
      body: JSON.stringify({ sessionId, mode, action }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: { shouldDisconnect?: boolean; remainingSecondsToday?: number | null };
    };
    return json.data ?? null;
  } catch {
    return null;
  }
}

export async function executeLiveToolCall(
  conn: LiveConnectionLike,
  sessionId: string,
  conversationId: string | null | undefined,
  callId: string,
  toolName: string,
  args: Record<string, unknown>
): Promise<void> {
  let result: unknown = { error: "Unsupported tool or missing conversation" };
  let isError = true;
  if (toolName === "search_project_knowledge" && conversationId) {
    try {
      const res = await fetch("/api/live/tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          conversationId,
          toolName,
          args: {
            query: typeof args.query === "string" ? args.query : "",
            limit: typeof args.limit === "number" ? args.limit : 3,
          },
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: unknown;
        error?: { message?: string };
      };
      result =
        res.ok && json.success
          ? json.data
          : { error: json.error?.message || "Knowledge lookup failed" };
      isError = !(res.ok && json.success);
    } catch {
      result = { error: "Network failure executing knowledge lookup" };
    }
  }
  await conn
    .send({
      event_type: "function_result",
      call_id: callId,
      name: toolName,
      result,
      is_error: isError,
    })
    .catch(() => undefined);
}
