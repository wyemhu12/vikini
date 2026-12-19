// /app/api/messages/validators.ts
// Strict Zod v4 validation and streaming bounded JSON reader for POST /api/messages.

import { NextRequest } from "next/server";
import { z } from "zod";
import { isSelectableChatModelId } from "@/lib/core/modelRegistry";
import { AppError } from "@/lib/utils/errors";
import { HTTP_STATUS } from "@/lib/utils/constants";
import { isValidUrl } from "@/lib/utils/xssProtection";

export const MAX_MESSAGES_PAYLOAD_BYTES = 1 * 1024 * 1024; // 1 MiB

const safeHttpUrlSchema = z.string().max(2048).refine(isValidUrl, {
  message: "Must be a valid http(s) URL",
});

const tokenCountSchema = z.number().int().finite().min(0).max(10_000_000);

export const compareMetaSchema = z.object({
  mode: z.literal("dual"),
  partnerModel: z
    .string()
    .min(1)
    .max(120)
    .refine(isSelectableChatModelId, { message: "Invalid partner model" }),
  side: z.enum(["a", "b"]),
  latencyMs: z.number().finite().min(0).max(3_600_000).optional(),
});

// Note: clientMessageId is intentionally omitted; server always sets meta.clientMessageId from top-level field.
export const assistantMetaSchema = z.object({
  isPartial: z.boolean().optional(),
  aborted: z.boolean().optional(),
  status: z.enum(["aborted", "error", "complete"]).optional(),
  model: z.string().max(120).optional(),
  emptyAnswerReason: z.enum(["length", "no_content"]).optional(),
  reasoning: z.string().max(200_000).optional(),
  thinkingStats: z
    .object({
      tokens: z.number().finite().min(0),
      elapsedMs: z.number().finite().min(0),
    })
    .optional(),
  sources: z
    .array(
      z.object({
        uri: safeHttpUrlSchema,
        title: z.string().max(500),
      })
    )
    .max(100)
    .optional(),
  urlContext: z
    .array(
      z.object({
        retrievedUrl: safeHttpUrlSchema,
        status: z.string().max(100),
      })
    )
    .max(100)
    .optional(),
  ragSources: z
    .array(
      z.object({
        filename: z.string().max(500),
        documentId: z.string().max(128),
        chunkId: z.string().max(128),
        similarity: z.number().finite(),
      })
    )
    .max(50)
    .optional(),
  autoRoute: z
    .object({
      routedModel: z.string().min(1).max(120),
      originalModel: z.string().min(1).max(120),
      thinkingLevel: z.enum(["off", "low", "medium", "high", "minimal", "xhigh"]).optional(),
      tier: z.enum(["fast", "balanced", "deep_reasoning", "coding", "creative"]),
      complexityScore: z.number().finite().min(0).max(3).optional(),
      confidence: z.number().finite().min(0).max(1).optional(),
    })
    .optional(),
  thoughtSignatures: z.array(z.string().min(1).max(8_192)).max(20).optional(),
  promptTokenCount: tokenCountSchema.optional(),
  candidatesTokenCount: tokenCountSchema.optional(),
  thoughtsTokenCount: tokenCountSchema.optional(),
  cachedContentTokenCount: tokenCountSchema.optional(),
  totalTokenCount: tokenCountSchema.optional(),
  compare: compareMetaSchema.optional(),
});

const userMessageSchema = z.object({
  conversationId: z.string().uuid(),
  role: z.literal("user"),
  content: z
    .string()
    .min(1)
    .max(100_000)
    .refine((s) => s.trim().length > 0, {
      message: "content must not be empty",
    }),
  clientMessageId: z.string().min(1).max(128),
  fileIds: z.array(z.string().uuid()).max(20).optional(),
});

const assistantMessageSchema = z
  .object({
    conversationId: z.string().uuid(),
    role: z.literal("assistant"),
    content: z.string().max(500_000),
    clientMessageId: z.string().min(1).max(128),
    meta: assistantMetaSchema.optional(),
  })
  .refine(
    (data) => {
      if (data.content.trim().length > 0) return true;
      const reasoning = data.meta?.reasoning;
      return typeof reasoning === "string" && reasoning.trim().length > 0;
    },
    {
      message: "content must not be empty unless meta.reasoning contains text",
      path: ["content"],
    }
  );

export const postMessageSchema = z.discriminatedUnion("role", [
  userMessageSchema,
  assistantMessageSchema,
]);

export type PostMessageInput = z.infer<typeof postMessageSchema>;

/**
 * Stream-read request body with hard cumulative byte cap to prevent chunked DoS buffering.
 * Collects raw Uint8Array chunks before decoding UTF-8 once so multi-byte characters are never split.
 */
export async function readBoundedJsonBody(
  req: NextRequest,
  maxBytes: number = MAX_MESSAGES_PAYLOAD_BYTES
): Promise<unknown> {
  if (!req.body) {
    throw new AppError("Invalid JSON", HTTP_STATUS.BAD_REQUEST, "INVALID_JSON");
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          throw new AppError("Payload too large", 413, "PAYLOAD_TOO_LARGE");
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const rawText = Buffer.concat(chunks, totalBytes).toString("utf8");
  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new AppError("Invalid JSON", HTTP_STATUS.BAD_REQUEST, "INVALID_JSON");
  }
}
