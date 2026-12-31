// /app/api/chat-stream/chatStreamHelpers.ts

import { logger } from "@/lib/utils/logger";

export const coreLogger = logger.withContext("chatStreamCore");

// --- MIME TYPE HELPERS ---

export function isOfficeDocMime(m: unknown): boolean {
  const mime = String(m || "").toLowerCase();
  return (
    mime === "application/msword" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    mime === "application/vnd.ms-excel" ||
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
}

export function isPdfMime(m: unknown): boolean {
  const mime = String(m || "").toLowerCase();
  return mime === "application/pdf";
}

// --- PARSING HELPERS ---

export function parseCookieHeader(cookieHeader: string | null | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const out: Record<string, string> = {};
  const parts = cookieHeader
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean);
  for (const p of parts) {
    const idx = p.indexOf("=");
    if (idx === -1) continue;
    const k = p.slice(0, idx);
    const v = p.slice(idx + 1);
    try {
      out[k] = decodeURIComponent(v || "");
    } catch {
      out[k] = v || "";
    }
  }
  return out;
}

export function envFlag(value: unknown, defaultValue: boolean = false): boolean {
  if (value === undefined || value === null) return defaultValue;
  let v = String(value).trim().toLowerCase();
  // Strip surrounding quotes (common in .env files / Vercel config)
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1).trim();
  }
  if (["1", "true", "yes", "y", "on"].includes(v)) return true;
  if (["0", "false", "no", "n", "off"].includes(v)) return false;
  return defaultValue;
}

export function stripOuterQuotes(s: unknown): string {
  const v = String(s || "").trim();
  if (v.length >= 2) {
    const first = v[0];
    const last = v[v.length - 1];
    if ((first === "'" && last === "'") || (first === '"' && last === '"')) {
      return v.slice(1, -1).trim();
    }
  }
  return v;
}

// --- PAYLOAD SIZE ---

const DEFAULT_MAX_PAYLOAD_SIZE_MB = 1;

/**
 * Returns the maximum allowed JSON payload size (bytes) for /api/chat-stream.
 * Reads MAX_PAYLOAD_SIZE_MB (0 < value <= 10), defaulting to 1 MB.
 */
export function getMaxChatStreamPayloadSize(
  env: Record<string, string | undefined> = process.env
): number {
  const envValue = env.MAX_PAYLOAD_SIZE_MB;
  if (envValue) {
    const parsed = parseFloat(envValue);
    if (!isNaN(parsed) && parsed > 0 && parsed <= 10) {
      return Math.floor(parsed * 1024 * 1024);
    }
  }
  return DEFAULT_MAX_PAYLOAD_SIZE_MB * 1024 * 1024;
}

// --- TOKEN ESTIMATION ---

export { estimateTokens } from "@/lib/utils/tokenEstimate";

// --- INTERFACES ---

export interface HandleChatStreamCoreParams {
  req: import("next/server").NextRequest;
  userId: string;
  onFirstModelOutput?: () => void;
  onStreamSettled?: () => Promise<void>;
}

export interface ConversationContext {
  conversation: import("@/lib/features/chat/conversations").Conversation;
  conversationId: string;
  isNew: boolean;
  isUntitled: boolean;
  shouldGenerateTitle: boolean;
  requestedModel: string;
  model: string;
  modelLimitTokens: number;
}

export type ContextMessage = {
  role: string;
  content: string;
  thoughtSignature?: string;
  thoughtSignatures?: string[];
};

export interface GeneratedImageContextRef {
  storagePath: string;
  mimeType?: string;
  model?: string;
  prompt?: string;
}

export interface ContentMetaEntry {
  messageId?: string;
  fileIds?: string[];
  generatedImages?: GeneratedImageContextRef[];
}

export interface MessageContext {
  contextMessages: ContextMessage[];
  contents: Array<{ role: string; parts: unknown[] }>;
  contentsMeta?: ContentMetaEntry[];
  currentTokenCount: number;
}
