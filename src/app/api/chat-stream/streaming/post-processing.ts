// /app/api/chat-stream/streaming/post-processing.ts
import type { ChatStreamParams, Message, UsageMetadata } from "./types";
import { sendEvent, pick, streamLogger } from "./utils";

function handleSafetyBlocking(
  controller: ReadableStreamDefaultController<Uint8Array>,
  full: string,
  promptFeedback: unknown,
  finishReason: string,
  safetyRatings: unknown
): { full: string; isActuallyBlocked: boolean } {
  const blockReason = pick<string>(promptFeedback, ["blockReason", "block_reason"]);
  const isBlocked = Boolean(blockReason) || String(finishReason || "").toUpperCase() === "SAFETY";
  let isActuallyBlocked = false;

  if (!full.trim() && isBlocked) {
    isActuallyBlocked = true;
    sendEvent(controller, "meta", {
      type: "safety",
      blocked: true,
      blockReason: blockReason || "",
      finishReason: finishReason || "",
      safetyRatings: safetyRatings || null,
    });

    const msg =
      "Nội dung bị chặn bởi safety filter. Hãy thử đổi tên GEM hoặc viết lại yêu cầu theo hướng trung lập.";
    full = msg;
    sendEvent(controller, "token", { t: msg });
  }

  return { full, isActuallyBlocked };
}

function processGroundingMetadata(
  controller: ReadableStreamDefaultController<Uint8Array>,
  groundingMetadata: unknown
): Array<{ uri: string; title: string }> {
  const grounding = groundingMetadata as {
    groundingChunks?: Array<{
      web?: {
        uri?: string;
        title?: string;
      };
    }>;
    // snake_case variant from some SDK versions
    grounding_chunks?: Array<{
      web?: {
        uri?: string;
        title?: string;
      };
    }>;
  } | null;

  const chunks = grounding?.groundingChunks || grounding?.grounding_chunks;

  if (chunks) {
    const sources = chunks
      .map((c) => (c?.web?.uri ? { uri: c.web.uri, title: c.web.title || c.web.uri } : null))
      .filter((s): s is { uri: string; title: string } => s !== null);

    if (sources.length) {
      sendEvent(controller, "meta", { type: "sources", sources });
      return sources;
    }
  }

  // Debug: log when grounding metadata exists but no chunks found
  if (groundingMetadata) {
    const keys = Object.keys(groundingMetadata as Record<string, unknown>);
    streamLogger.info(`Grounding metadata keys: ${keys.join(", ")}`);
  }

  return [];
}

export interface UrlContextEntry {
  retrievedUrl: string;
  status: string;
}

/**
 * Merges pre-resolved URL context entries (e.g. Google Workspace) with native provider URL metadata.
 * Deduplicates by trimmed `retrievedUrl`, preserving initial Google Docs statuses on collision.
 */
function mergeUrlContextEntries(
  initial?: readonly UrlContextEntry[],
  incoming?: readonly UrlContextEntry[]
): UrlContextEntry[] {
  const seen = new Set<string>();
  const merged: UrlContextEntry[] = [];

  for (const list of [initial, incoming]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const url = typeof item?.retrievedUrl === "string" ? item.retrievedUrl.trim() : "";
      if (!url || seen.has(url)) continue;
      seen.add(url);
      merged.push({
        retrievedUrl: url,
        status: typeof item.status === "string" ? item.status : "",
      });
    }
  }

  return merged;
}

function processUrlContextMetadata(
  controller: ReadableStreamDefaultController<Uint8Array>,
  urlContextMetadata: unknown,
  initialUrlContext?: readonly UrlContextEntry[]
): UrlContextEntry[] {
  const urlMeta =
    (
      urlContextMetadata as {
        urlMetadata?: Array<{
          retrievedUrl?: string;
          retrieved_url?: string;
          urlRetrievalStatus?: string;
          url_retrieval_status?: string;
        }>;
        url_metadata?: Array<{
          retrievedUrl?: string;
          retrieved_url?: string;
          urlRetrievalStatus?: string;
          url_retrieval_status?: string;
        }>;
      } | null
    )?.urlMetadata ||
    (
      urlContextMetadata as {
        url_metadata?: Array<{
          retrievedUrl?: string;
          retrieved_url?: string;
          urlRetrievalStatus?: string;
          url_retrieval_status?: string;
        }>;
      } | null
    )?.url_metadata ||
    [];

  const nativeUrls: UrlContextEntry[] = urlMeta
    .map((u) => ({
      retrievedUrl: (u.retrievedUrl || u.retrieved_url || "").trim(),
      status: u.urlRetrievalStatus || u.url_retrieval_status || "",
    }))
    .filter((u) => u.retrievedUrl.length > 0);

  const merged = mergeUrlContextEntries(initialUrlContext, nativeUrls);

  // Only emit a second SSE urlContext frame when native provider URLs actually exist
  // (avoids overwriting Google Workspace chips in useChatStreamReader with an empty array).
  if (nativeUrls.length > 0) {
    sendEvent(controller, "meta", {
      type: "urlContext",
      urls: merged,
    });
  }

  return merged;
}

async function processPostStream(
  controller: ReadableStreamDefaultController<Uint8Array>,
  params: {
    full: string;
    isActuallyBlocked: boolean;
    shouldGenerateTitle: boolean;
    conversationId: string;
    userId: string;
    contextMessages: Message[];
    content: string;
    appendToContext: ChatStreamParams["appendToContext"];
    upsertAssistantMessage: ChatStreamParams["upsertAssistantMessage"];
    setConversationAutoTitle: ChatStreamParams["setConversationAutoTitle"];
    generateFinalTitle: ChatStreamParams["generateFinalTitle"];
    /** @deprecated Use thoughtSignatures instead */
    thoughtSignature?: string;
    /** All collected signatures from the stream */
    thoughtSignatures?: string[];
    /** Token usage metadata from Gemini API */
    usageMetadata?: UsageMetadata;
    /** Web search sources from grounding metadata */
    sources?: Array<{ uri: string; title: string }>;
    /** URL context metadata */
    urlContext?: Array<{ retrievedUrl: string; status: string }>;
    /** Model used for the generation */
    model?: string;
    /** Reason why answer content was empty despite thinking/CoT */
    emptyAnswerReason?: "length" | "no_content";
    /** Full reasoning content (thoughts) */
    reasoning?: string;
    /** RAG knowledge sources */
    ragSources?: Array<{
      filename: string;
      documentId: string;
      chunkId: string;
      similarity: number;
    }>;
    /** Optional provider-specific metadata to persist on the assistant message */
    extraMeta?: Record<string, unknown>;
    /** Whether this assistant message contains generated chat images */
    hasGeneratedImages?: boolean;
  }
): Promise<boolean> {
  const {
    full,
    isActuallyBlocked,
    shouldGenerateTitle,
    conversationId,
    userId,
    contextMessages,
    content,
    appendToContext,
    upsertAssistantMessage,
    setConversationAutoTitle,
    generateFinalTitle,
    thoughtSignature,
    thoughtSignatures,
    usageMetadata,
    sources,
    urlContext,
    model,
    emptyAnswerReason,
    reasoning,
    ragSources,
    extraMeta,
    hasGeneratedImages,
  } = params;

  const trimmed = full.trim();
  const trimmedReasoning = typeof reasoning === "string" ? reasoning.trim() : "";

  // If answer, reasoning, and generatedImages are all empty, nothing to persist
  if (!trimmed && !trimmedReasoning && !hasGeneratedImages) return false;

  // Case 1: Empty answer but non-empty reasoning and/or generated images (M-1, M-9, m-16)
  if (!trimmed && (trimmedReasoning || hasGeneratedImages)) {
    try {
      const saved = await upsertAssistantMessage({
        conversationId,
        userId,
        role: "assistant",
        content: "",
        meta: {
          ...(trimmedReasoning ? { reasoning: trimmedReasoning } : {}),
          ...(usageMetadata?.promptTokenCount !== undefined
            ? { promptTokenCount: usageMetadata.promptTokenCount }
            : {}),
          ...(usageMetadata?.candidatesTokenCount !== undefined
            ? { candidatesTokenCount: usageMetadata.candidatesTokenCount }
            : {}),
          ...(usageMetadata?.thoughtsTokenCount !== undefined
            ? { thoughtsTokenCount: usageMetadata.thoughtsTokenCount }
            : {}),
          ...(usageMetadata?.cachedContentTokenCount !== undefined
            ? { cachedContentTokenCount: usageMetadata.cachedContentTokenCount }
            : {}),
          ...(usageMetadata?.totalTokenCount !== undefined
            ? { totalTokenCount: usageMetadata.totalTokenCount }
            : {}),
          ...(model ? { model } : {}),
          ...(emptyAnswerReason ? { emptyAnswerReason } : {}),
          ...(sources && sources.length > 0 ? { sources } : {}),
          ...(urlContext && urlContext.length > 0 ? { urlContext } : {}),
          ...(ragSources && ragSources.length > 0 ? { ragSources } : {}),
          ...(extraMeta ? extraMeta : {}),
        },
      });
      // Do NOT append to context when content is empty (m-16)
      // Do NOT generate title when content is empty
      return saved !== null && saved !== undefined;
    } catch (err) {
      streamLogger.error("post-stream reasoning-only/image-only processing error:", err);
      return false;
    }
  }

  // Use array if available, fallback to single signature
  const signatures =
    thoughtSignatures && thoughtSignatures.length > 0
      ? thoughtSignatures
      : thoughtSignature
        ? [thoughtSignature]
        : undefined;

  let persisted = false;
  try {
    const [, savedMsg] = await Promise.all([
      appendToContext(conversationId, {
        role: "assistant",
        content: trimmed,
        ...(signatures && signatures.length > 0 ? { thoughtSignatures: signatures } : {}),
      }),
      upsertAssistantMessage({
        conversationId,
        userId,
        role: "assistant",
        content: trimmed,
        meta: {
          ...(trimmedReasoning ? { reasoning: trimmedReasoning } : {}),
          ...(signatures && signatures.length > 0 ? { thoughtSignatures: signatures } : {}),
          // Include token usage metadata if available
          ...(usageMetadata?.promptTokenCount !== undefined
            ? { promptTokenCount: usageMetadata.promptTokenCount }
            : {}),
          ...(usageMetadata?.candidatesTokenCount !== undefined
            ? { candidatesTokenCount: usageMetadata.candidatesTokenCount }
            : {}),
          ...(usageMetadata?.thoughtsTokenCount !== undefined
            ? { thoughtsTokenCount: usageMetadata.thoughtsTokenCount }
            : {}),
          ...(usageMetadata?.cachedContentTokenCount !== undefined
            ? { cachedContentTokenCount: usageMetadata.cachedContentTokenCount }
            : {}),
          ...(usageMetadata?.totalTokenCount !== undefined
            ? { totalTokenCount: usageMetadata.totalTokenCount }
            : {}),
          // Persist web search sources and URL context so they survive page reload
          ...(sources && sources.length > 0 ? { sources } : {}),
          ...(urlContext && urlContext.length > 0 ? { urlContext } : {}),
          ...(ragSources && ragSources.length > 0 ? { ragSources } : {}),
          ...(model ? { model } : {}),
          ...(emptyAnswerReason ? { emptyAnswerReason } : {}),
          ...(extraMeta ? extraMeta : {}),
        },
      }),
    ]);
    persisted = savedMsg !== null && savedMsg !== undefined;

    if (shouldGenerateTitle && !isActuallyBlocked) {
      const messagesForTitle: Message[] = [
        ...contextMessages,
        { role: "user", content: content },
        { role: "assistant", content: trimmed },
      ];

      const finalTitle = await generateFinalTitle({
        userId,
        conversationId,
        messages: messagesForTitle,
      });

      if (finalTitle?.trim()) {
        await setConversationAutoTitle(userId, conversationId, finalTitle.trim());
        sendEvent(controller, "meta", {
          type: "finalTitle",
          conversationId,
          title: finalTitle.trim(),
        });
      }
    }
  } catch (err) {
    streamLogger.error("post-stream processing error:", err);
  }
  return persisted;
}

export {
  handleSafetyBlocking,
  processGroundingMetadata,
  mergeUrlContextEntries,
  processUrlContextMetadata,
  processPostStream,
};
