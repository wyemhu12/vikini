// /app/api/chat-stream/contextBuilder.ts

import { getRecentMessages, type Message } from "@/lib/features/chat/messages";
import type { WebSearchConfig } from "@/lib/features/chat/streamProtocolTypes";
export type { WebSearchConfig };
import { pickFirstEnv } from "@/lib/utils/config";
import { STRATA_DEFAULTS } from "@/lib/utils/constants";
import { getAllDeclarations, type FunctionDeclaration } from "@/lib/features/chat/functionRegistry";
import {
  coreLogger,
  estimateTokens,
  envFlag,
  stripOuterQuotes,
  type ContentMetaEntry,
  type ContextMessage,
  type GeneratedImageContextRef,
  type MessageContext,
} from "./chatStreamHelpers";
import { mapMessages } from "./streaming";

export function extractThoughtSignatures(
  meta: unknown
): Pick<ContextMessage, "thoughtSignature" | "thoughtSignatures"> {
  if (typeof meta !== "object" || meta === null) return {};
  const record = meta as Record<string, unknown>;
  const list = Array.isArray(record.thoughtSignatures)
    ? record.thoughtSignatures.filter((s): s is string => typeof s === "string" && s.length > 0)
    : [];
  const legacy =
    typeof record.thoughtSignature === "string" && record.thoughtSignature
      ? record.thoughtSignature
      : undefined;
  return {
    ...(list.length > 0 ? { thoughtSignatures: list } : {}),
    ...(legacy ? { thoughtSignature: legacy } : {}),
  };
}

export interface BuildMessageContextOptions {
  skipSlidingTrim?: boolean;
  maxRawEstimateTokens?: number;
}

function resolveContextMessageContent(m: Message): string {
  if (typeof m?.content === "string" && m.content.trim().length > 0) {
    return m.content;
  }
  if (m?.role === "assistant" && m?.meta && typeof m.meta === "object") {
    const meta = m.meta as {
      generatedImages?: Array<{ model?: string; prompt?: string }>;
      attachment?: { storagePath?: string };
      originalOptions?: { model?: string };
      imageUrl?: string;
      prompt?: string;
    };
    const fallbackModel =
      typeof meta.originalOptions?.model === "string" ? meta.originalOptions.model : undefined;
    const items =
      Array.isArray(meta.generatedImages) && meta.generatedImages.length > 0
        ? meta.generatedImages
        : meta.imageUrl || meta.attachment?.storagePath
          ? [{ model: fallbackModel, prompt: meta.prompt }]
          : [];
    if (items.length > 0) {
      const summaries = items.map((img) => {
        const prompt =
          typeof img?.prompt === "string" && img.prompt.trim()
            ? img.prompt.trim().slice(0, 300)
            : "image";
        const modelTag =
          typeof img?.model === "string" && img.model.trim() ? `${img.model.trim()}: ` : "";
        return `${modelTag}${prompt}`;
      });
      return `[Generated image(s): ${summaries.join(" | ")}]`;
    }
  }
  return "";
}

function extractGeneratedImageRefs(meta: unknown): GeneratedImageContextRef[] {
  if (typeof meta !== "object" || meta === null) return [];
  const record = meta as {
    generatedImages?: Array<{
      storagePath?: unknown;
      mimeType?: unknown;
      model?: unknown;
      prompt?: unknown;
    }>;
    attachment?: {
      storagePath?: unknown;
      mimeType?: unknown;
    };
    originalOptions?: {
      model?: unknown;
    };
    prompt?: unknown;
  };
  const fallbackModel =
    typeof record.originalOptions?.model === "string" && record.originalOptions.model.trim()
      ? record.originalOptions.model.trim()
      : undefined;
  const fallbackPrompt =
    typeof record.prompt === "string" && record.prompt.trim()
      ? record.prompt.trim().slice(0, 300)
      : undefined;

  const refs: GeneratedImageContextRef[] = [];
  const seen = new Set<string>();

  const pushRef = (storagePath: unknown, mimeType: unknown, model: unknown, prompt: unknown) => {
    if (typeof storagePath !== "string") return;
    const cleanPath = storagePath.trim();
    if (!cleanPath || seen.has(cleanPath)) return;
    seen.add(cleanPath);
    refs.push({
      storagePath: cleanPath,
      ...(typeof mimeType === "string" && mimeType.trim() ? { mimeType: mimeType.trim() } : {}),
      ...(typeof model === "string" && model.trim()
        ? { model: model.trim() }
        : fallbackModel
          ? { model: fallbackModel }
          : {}),
      ...(typeof prompt === "string" && prompt.trim()
        ? { prompt: prompt.trim().slice(0, 300) }
        : fallbackPrompt
          ? { prompt: fallbackPrompt }
          : {}),
    });
  };

  if (Array.isArray(record.generatedImages)) {
    for (const img of record.generatedImages) {
      if (img && typeof img === "object") {
        pushRef(img.storagePath, img.mimeType, img.model, img.prompt);
      }
    }
  }
  if (record.attachment && typeof record.attachment === "object") {
    pushRef(
      record.attachment.storagePath,
      record.attachment.mimeType,
      fallbackModel,
      fallbackPrompt
    );
  }

  return refs;
}

export async function buildMessageContext(
  conversationId: string,
  content: string,
  sysPrompt: string,
  modelLimitTokens: number,
  options?: BuildMessageContextOptions
): Promise<MessageContext> {
  let contextMessages: ContextMessage[] = [];
  let contents: Array<{ role: string; parts: unknown[] }> = [
    { role: "user", parts: [{ text: content }] },
  ];
  let contentsMeta: ContentMetaEntry[] = [{ messageId: undefined, fileIds: undefined }];
  const sysPromptTokens = estimateTokens(sysPrompt);
  let currentTokenCount = estimateTokens(content) + sysPromptTokens;

  try {
    const fetchLimit = 200; // Increased for long-context models
    const rows = await getRecentMessages(conversationId, fetchLimit);

    const validRows = (Array.isArray(rows) ? rows : [])
      .map((m): Message | null => {
        if (m?.role !== "user" && m?.role !== "assistant") return null;
        const resolved = resolveContextMessageContent(m);
        if (!resolved.trim()) return null;
        return resolved === m.content ? m : { ...m, content: resolved };
      })
      .filter((m): m is Message => m !== null);

    // Start from sysPrompt tokens only when DB history is present (DB rows already include the current user message)
    let accumulatedTokens = validRows.length > 0 ? sysPromptTokens : currentTokenCount;

    const messagesToKeep: ContextMessage[] = [];
    const contentsMetaToKeep: ContentMetaEntry[] = [];
    const skipSlidingTrim = options?.skipSlidingTrim === true;
    const effectiveLimit = skipSlidingTrim
      ? (options?.maxRawEstimateTokens ?? STRATA_DEFAULTS.RAW_CONTEXT_CEILING_TOKENS)
      : modelLimitTokens;
    // Adaptive safety buffer: 0 when anchor fitter handles trimming, smaller for large context models (1M+)
    const safetyBuffer = skipSlidingTrim ? 0 : modelLimitTokens >= 500000 ? 2000 : 4000;

    // Process from newest to oldest
    for (let i = validRows.length - 1; i >= 0; i--) {
      const msg = validRows[i];
      const msgTokens = estimateTokens(msg.content);

      if (accumulatedTokens + msgTokens < effectiveLimit - safetyBuffer) {
        messagesToKeep.unshift({
          role: msg.role,
          content: msg.content,
          ...(msg.role === "assistant" ? extractThoughtSignatures(msg.meta) : {}),
        });
        const generatedImages = msg.role === "assistant" ? extractGeneratedImageRefs(msg.meta) : [];
        contentsMetaToKeep.unshift({
          messageId: msg.id,
          fileIds: Array.isArray(msg.meta?.fileIds) ? (msg.meta.fileIds as string[]) : undefined,
          ...(generatedImages.length > 0 ? { generatedImages } : {}),
        });
        accumulatedTokens += msgTokens;
      } else {
        coreLogger.info(
          `Context limit reached: ${accumulatedTokens} tokens used. Skipping older messages.`
        );
        break;
      }
    }

    contextMessages = messagesToKeep;
    contentsMeta = contentsMetaToKeep;
    const mapped = mapMessages(contextMessages);
    if (Array.isArray(mapped) && mapped.length > 0) {
      contents = mapped as Array<{ role: string; parts: unknown[] }>;
      currentTokenCount = accumulatedTokens;
    } else {
      contentsMeta = [{ messageId: undefined, fileIds: undefined }];
    }
  } catch (e) {
    coreLogger.error("Context load error:", e);
    // fallback empty context
  }

  return {
    contextMessages,
    contents,
    contentsMeta: contentsMeta || [{ messageId: undefined, fileIds: undefined }],
    currentTokenCount,
  };
}

export const ALWAYS_SEARCH_PROTOCOL = `

[ALWAYS SEARCH PROTOCOL]
The user has enabled Always Search mode. When the Google Search tool is available, you MUST invoke Google Search to verify and ground your response with live web information BEFORE answering EVERY user message—do not skip searching based on internal knowledge alone, even for seemingly evergreen or conversational topics. Base your answer on up-to-date search results and cite relevant findings naturally.
`;

export function getWebSearchConfig(
  cookies: Record<string, string>,
  webSearchAllowed: boolean = true
): WebSearchConfig {
  const WEB_SEARCH_AVAILABLE = envFlag(process.env.WEB_SEARCH_ENABLED, false);
  if (!webSearchAllowed || !WEB_SEARCH_AVAILABLE) {
    return { enableWebSearch: false, alwaysSearch: false, WEB_SEARCH_AVAILABLE };
  }
  const cookieWeb = cookies?.webSearchEnabled ?? cookies?.webSearch ?? "";
  const cookieAlways = cookies?.alwaysSearch ?? "";

  // Explicit webSearchEnabled=0 ALWAYS disables both web search and alwaysSearch
  const enableWebSearch = cookieWeb === "0" ? false : true;
  const alwaysSearch = enableWebSearch && cookieAlways === "1";

  return { enableWebSearch, alwaysSearch, WEB_SEARCH_AVAILABLE };
}

export function setupToolsAndSafety(
  enableWebSearch: boolean,
  WEB_SEARCH_AVAILABLE: boolean,
  model: string,
  extraDeclarations?: FunctionDeclaration[]
): {
  tools: Array<Record<string, unknown>>;
  safetySettings: unknown[] | null;
  toolConfig: Record<string, unknown> | undefined;
} {
  const tools: Array<Record<string, unknown>> = [];
  const isGemini3Or4 = model.startsWith("gemini-3") || model.startsWith("gemini-4");
  const useGoogleSearch = enableWebSearch && WEB_SEARCH_AVAILABLE;

  if (useGoogleSearch) {
    tools.push({ googleSearch: {} });
  }

  // Gemini 3+ and Gemini 4+ support combining googleSearch with other tools via Tool Context Circulation.
  // Requires includeServerSideToolInvocations: true in toolConfig.
  // Gemini 2.5 CANNOT mix googleSearch with codeExecution/functionDeclarations - send search alone.
  if (isGemini3Or4 || !useGoogleSearch) {
    tools.push({ codeExecution: {} });
    const declarations = [
      ...getAllDeclarations(),
      ...(Array.isArray(extraDeclarations) ? extraDeclarations : []),
    ];
    if (declarations.length > 0) {
      tools.push({ functionDeclarations: declarations });
    }
  }

  // Enable Tool Context Circulation for Gemini 3/4 when mixing built-in + custom tools
  // https://ai.google.dev/gemini-api/docs/tool-combination
  const toolConfig =
    isGemini3Or4 && useGoogleSearch ? { includeServerSideToolInvocations: true } : undefined;

  let safetySettings: unknown[] | null = null;
  const safetyJson = pickFirstEnv(["GEMINI_SAFETY_SETTINGS_JSON"]);
  if (safetyJson) {
    try {
      const parsed = JSON.parse(stripOuterQuotes(safetyJson));
      if (Array.isArray(parsed) && parsed.length > 0) safetySettings = parsed;
    } catch {
      // ignore
    }
  }

  return { tools, safetySettings, toolConfig };
}
