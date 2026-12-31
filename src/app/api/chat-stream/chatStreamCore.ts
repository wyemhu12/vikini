// /app/api/chat-stream/chatStreamCore.ts
// Thin orchestrator — delegates to extracted modules

import { z } from "zod";
import type OpenAI from "openai";
import type Anthropic from "@anthropic-ai/sdk";
import { getGenAIClient } from "@/lib/core/genaiClient";
import { getGroqClient } from "@/lib/core/groqClient";
import { getOpenRouterClient } from "@/lib/core/openRouterClient";
import { getOpenUncensoredClient } from "@/lib/core/openUncensoredClient";
import { getVeniceClient } from "@/lib/core/veniceClient";
import { getClaudeClient } from "@/lib/core/claudeClient";
import { resolveEffectiveDefaultModel } from "@/lib/core/defaultModel";
import {
  DEFAULT_MODEL,
  normalizeModelForApi,
  coerceStoredModel,
  isOpenUncensoredModel,
  isVeniceModel,
  isGroqModel,
  isStrataLocalModel,
} from "@/lib/core/modelRegistry";
import { CLAUDE_API_MODELS, MODEL_IDS, STRATA_DEFAULTS } from "@/lib/utils/constants";
import { getStrataConfig } from "@/lib/core/strataConfig";
import { getStrataAdmission } from "@/lib/core/strataQueue";
import {
  resolveStrataThinkingPlan,
  type StrataSamplingInput,
} from "@/lib/features/local-llm/strataThinking";
import { getOrCreateCompositeCache } from "@/lib/core/contextCache";
import { assertModelAllowedForUser, getUserLimits } from "@/lib/core/limits";
import { error, errorFromAppError } from "@/lib/utils/apiResponse";
import { AppError } from "@/lib/utils/errors";
import { estimateTokens } from "@/lib/utils/tokenEstimate";
import { saveMessage as insertUserMessage, upsertMessage } from "@/lib/features/chat/messages";
import {
  resolveGoogleWorkspaceLinks,
  cleanupTempGeminiFiles,
} from "@/lib/features/chat/googleDocsResolver.server";
import { extractGoogleWorkspaceLinks } from "@/lib/features/chat/googleDocsUrl";
import {
  deriveTurnMediaRequirements,
  resolveChatTurnDecisions,
  type TurnMediaRequirements,
} from "@/lib/features/chat/chatDecisionRouter.server";
import { linkFilesToMessage, listFiles } from "@/lib/features/files/fileService.server";
import type { FileRow } from "@/types/files";
import { setConversationAutoTitle } from "@/lib/features/chat/conversations";
import { getUserByokStatus } from "@/lib/features/byok/byokVault.server";
import type { ImageAccessContext } from "@/lib/features/image-gen/modelCapabilities";
import {
  buildAnthropicGenerateImageTool,
  buildGeminiGenerateImageDeclaration,
  buildImageToolProtocol,
  buildOpenUncensoredTools,
  cleanupUnpersistedChatImages,
  executeChatTool,
  getAllowedChatImageModels,
  isImageToolSupportedChatModel,
  type ChatToolContext,
} from "./tools/chatTools.server";
import {
  composeSystemPromptWithBudget,
  resolveSystemPromptBudget,
} from "@/lib/core/systemPromptBudget";
import { getGemInstructionsForConversation } from "@/lib/features/gems/gems";
import { getPersonaInstructionsForConversation } from "@/lib/features/personas/personas";
import {
  applyRAGContext,
  buildRAGContext,
  type RAGContext,
} from "@/lib/features/projects/ragContext.server";
import { generateOptimisticTitle, generateFinalTitle } from "@/lib/core/autoTitleEngine";

import {
  createChatReadableStream,
  createOpenAICompatibleStream,
  createOpenUncensoredStream,
  createVeniceStream,
  createAnthropicStream,
  createStrataStream,
  type ChatStreamParams,
} from "./streaming";
import { chatStreamRequestSchema, type ChatStreamRequest } from "./validators";

// Extracted modules
import {
  coreLogger,
  getMaxChatStreamPayloadSize,
  parseCookieHeader,
  type HandleChatStreamCoreParams,
  type ConversationContext,
} from "./chatStreamHelpers";
import { readBoundedJsonBody } from "@/lib/utils/requestBody";
import { loadOrCreateConversation, handleMessageTruncation } from "./conversationLoader";
import { resolveCompareStreamLocks, validateCompareModelOverride } from "./compareOverrides";
import {
  ALWAYS_SEARCH_PROTOCOL,
  buildMessageContext,
  getWebSearchConfig,
  setupToolsAndSafety,
} from "./contextBuilder";
import { processAttachments } from "./attachmentProcessor";
import { completeGenAiTelemetryTurn } from "@/lib/core/genAiTelemetry";
import { wrapChatStreamForQuotaLifecycle } from "./chatStreamQuotaLifecycle";

// AttachmentBytes interface removed - now using batchDownloadAttachments which returns Buffer directly

export async function handleChatStreamCore({
  req,
  userId,
  onFirstModelOutput,
  onStreamSettled,
}: HandleChatStreamCoreParams): Promise<Response> {
  // Parse and validate request body with hard byte cap (prevents chunked bypass — D1-F04)
  let rawBody: unknown;
  try {
    rawBody = await readBoundedJsonBody(req, getMaxChatStreamPayloadSize());
  } catch (parseErr: unknown) {
    if (parseErr instanceof AppError) {
      return errorFromAppError(parseErr);
    }
    return error("Invalid JSON body", 400, "VALIDATION_ERROR");
  }

  let body: ChatStreamRequest;
  try {
    body = chatStreamRequestSchema.parse(rawBody);
  } catch (e: unknown) {
    if (e instanceof z.ZodError) {
      const firstIssue = e.issues[0];
      const field = firstIssue?.path.join(".");
      const msg = field
        ? `Validation error: ${field} - ${firstIssue.message}`
        : `Validation error: ${firstIssue?.message || "Invalid request body"}`;
      return error(msg, 400, "VALIDATION_ERROR");
    }
    return error("Invalid request body", 400, "VALIDATION_ERROR");
  }

  const {
    conversationId: conversationIdRaw,
    content,
    regenerate,
    truncateMessageId,
    truncateClientMessageId,
    clientMessageId,
    skipSaveUserMessage,
    thinkingLevel,
    strataSampling,
    fileIds,
    autoRoute,
    modelOverride,
    ephemeral,
    skipTitleGeneration,
  } = body;

  const overrideCheck = validateCompareModelOverride(modelOverride);
  if (!overrideCheck.ok) {
    return error(overrideCheck.message, overrideCheck.status, overrideCheck.code);
  }
  const overrideModel = overrideCheck.overrideModel;
  const isEphemeralRequest = ephemeral === true;

  if (isEphemeralRequest && !conversationIdRaw) {
    return error("conversationId is required for ephemeral requests", 400, "VALIDATION_ERROR");
  }

  // Load user limits BEFORE loadOrCreateConversation so rejected (403/503) requests
  // never create orphan conversation rows, and reuse limits for model + web search checks.
  const userLimits = await getUserLimits(userId);

  // Load or create conversation
  const effectiveDefaultModel = resolveEffectiveDefaultModel(
    userLimits.default_model,
    userLimits.allowed_models ?? []
  );
  let convContext: ConversationContext;
  try {
    convContext = await loadOrCreateConversation(
      userId,
      conversationIdRaw,
      effectiveDefaultModel,
      overrideModel,
      isEphemeralRequest
    );
  } catch (e) {
    if (e instanceof AppError) throw e;
    const errorMsg = e as Error;
    return error(
      errorMsg?.message || "Failed to load/create conversation",
      500,
      "CONVERSATION_ERROR"
    );
  }

  const {
    conversation,
    conversationId,
    shouldGenerateTitle,
    requestedModel,
    model,
    modelLimitTokens,
  } = convContext;

  // Enforce rank-based model access using preloaded limits (avoids duplicate DB lookup)
  await assertModelAllowedForUser(userId, model, userLimits);

  // Pre-DB admission check for Local Strata LLM (M-1):
  // Reject with 503 LOCAL_LLM_DISABLED or 429 LOCAL_LLM_BUSY before mutating DB or messages.
  const isLocalModel = isStrataLocalModel(model);
  if (isLocalModel) {
    const admission = getStrataAdmission();
    if (!admission.ok) {
      return error(admission.message, admission.status, admission.code);
    }
  }

  // Setup web search config BEFORE turn routing so Auto Router and Smart Web Search run in 1 Decisions pass
  const cookies = parseCookieHeader(req?.headers?.get?.("cookie") || undefined);
  const webSearchConfig = getWebSearchConfig(cookies, userLimits.features.web_search === true);
  const { alwaysSearch, WEB_SEARCH_AVAILABLE } = webSearchConfig;
  const cookieWeb = cookies?.webSearchEnabled ?? cookies?.webSearch ?? "";
  const cookieAlways = cookies?.alwaysSearch ?? "";

  const compareLocks = resolveCompareStreamLocks({
    ephemeral,
    skipSaveUserMessage,
    skipTitleGeneration,
    overrideModel,
    autoRoute,
    shouldGenerateTitle,
    regenerate,
  });

  // Collect media requirements ONLY when Auto Router is enabled on cloud models (zero DB overhead otherwise)
  let mediaRequirements: TurnMediaRequirements | undefined;
  if (compareLocks.effectiveAutoRoute && !isLocalModel) {
    let convFiles: FileRow[] = [];
    try {
      convFiles = await listFiles({ userId, conversationId });
    } catch (err: unknown) {
      coreLogger.warn("[AUTO ROUTER] listFiles failed (fail-open):", err);
    }
    const googleLinks = extractGoogleWorkspaceLinks(content).links;
    mediaRequirements = deriveTurnMediaRequirements(convFiles, googleLinks);
  }

  const turnDecision = await resolveChatTurnDecisions({
    content,
    currentModel: model,
    currentModelLimitTokens: modelLimitTokens,
    requestedThinkingLevel: thinkingLevel,
    autoRouteEnabled: compareLocks.effectiveAutoRoute,
    isLocalModel,
    allowedModels: userLimits.allowed_models ?? [],
    webSearchConfig,
    mediaRequirements,
    signal: req?.signal,
  });

  // Immediate abort gate before truncating history or inserting user message
  if (req?.signal?.aborted) {
    return new Response(null, { status: 499 });
  }

  const effectiveModel = turnDecision.effectiveModel;
  const effectiveModelLimitTokens = turnDecision.effectiveModelLimitTokens;
  const effectiveThinkingLevel = turnDecision.effectiveThinkingLevel;
  const enableWebSearch = turnDecision.effectiveWebSearch;
  const webSearchSmartSuppressed = turnDecision.webSearchSmartSuppressed;
  const autoRouteMeta = turnDecision.autoRouteMeta;
  const canonicalEffectiveModel = coerceStoredModel(effectiveModel);

  // Second-layer rank enforcement whenever Auto Router selects a different model
  if (effectiveModel !== model) {
    await assertModelAllowedForUser(userId, effectiveModel, userLimits);
  }

  const createdConversation = convContext.isNew ? conversation : null;
  const finalShouldGenerateTitle = compareLocks.effectiveShouldGenerateTitle;

  // Handle message truncation/regeneration (strictly skipped for ephemeral compare requests)
  if (!compareLocks.skipTruncation) {
    await handleMessageTruncation(
      userId,
      conversationId,
      truncateMessageId,
      regenerate,
      truncateClientMessageId
    );
  }

  // Save user message (with fileIds in meta if present; strictly skipped for ephemeral requests)
  if (!compareLocks.effectiveSkipSaveUserMessage) {
    try {
      const userMeta = fileIds && fileIds.length > 0 ? { fileIds } : undefined;
      const savedUserMsg = await insertUserMessage(
        userId,
        conversationId,
        "user",
        content,
        userMeta
      );
      if (fileIds && fileIds.length > 0 && savedUserMsg?.id) {
        await linkFilesToMessage(userId, conversationId, fileIds, savedUserMsg.id);
      }
    } catch (e) {
      const errorMsg = e as Error;
      return error(errorMsg?.message || "Failed to save user message", 500, "MESSAGE_SAVE_ERROR");
    }
  }

  // Load system prompt (and BYOK status in parallel for image-tool-capable non-ephemeral turns)
  const shouldCheckImageTool =
    !compareLocks.isEphemeral && isImageToolSupportedChatModel(effectiveModel);
  const [{ sysPrompt, gemLoadError, ragSources, ragContext }, byokStatus] = await Promise.all([
    buildSystemPrompt(userId, conversationId, content, {
      gemId: conversation?.gemId,
      personaId: conversation?.personaId,
      projectId: conversation?.projectId,
      model: effectiveModel,
    }),
    shouldCheckImageTool
      ? getUserByokStatus(userId).catch((err: unknown) => {
          coreLogger.warn(
            "Failed to read BYOK status for chat image tool; failing closed:",
            err instanceof Error ? err.message : "Unknown"
          );
          return { configured: false, keyHint: null, updatedAt: null };
        })
      : Promise.resolve({ configured: false, keyHint: null, updatedAt: null }),
  ]);

  // Build message context with smart token window
  const messageContext = await buildMessageContext(
    conversationId,
    content,
    sysPrompt,
    effectiveModelLimitTokens,
    { skipSlidingTrim: isLocalModel }
  );

  // Process files + attachments (provider-aware, with priority for newly attached files)
  const attachmentResult = await processAttachments(
    userId,
    conversationId,
    messageContext.contents,
    sysPrompt,
    messageContext.currentTokenCount,
    isLocalModel ? STRATA_DEFAULTS.RAW_CONTEXT_CEILING_TOKENS : effectiveModelLimitTokens,
    effectiveModel,
    fileIds,
    messageContext.contentsMeta,
    req?.signal
  );

  // Preserve exact gemMeta semantics (computed before appending chartProtocol / Google Docs guard)
  const baseSysPromptForGemMeta = attachmentResult.sysPrompt;

  // Inject Chart Generation Protocol BEFORE computing Strata current-turn doc budget
  const chartProtocol = `
\n\n[CHART GENERATION PROTOCOL]
If the user asks to visualize data, output a JSON code block (language="json").
The JSON must follow this schema exactly:
{
  "type": "chart",
  "chartType": "bar" | "line" | "area" | "pie",
  "title": "Chart Title",
  "data": [{ "name": "Category A", "value": 100 }, ...],
  "xKey": "name",
  "yKeys": ["value"],
  "colors": ["#3b82f6", "#ef4444", ...] (optional)
}
DO NOT output the chart as an image or ASCII art. Use this JSON format ONLY when specifically asked for a chart or visualization.
`;

  const sysPromptWithCharts = (attachmentResult.sysPrompt || "") + chartProtocol;

  // Apply RAG context in exact order (D2-F01 / D2-F10):
  // AFTER baseSysPromptForGemMeta & sysPromptWithCharts, BEFORE token-budget computation & Google Workspace links.
  const ragApplied = applyRAGContext(sysPromptWithCharts, attachmentResult.contents, ragContext);
  const ragContextTokens = ragContext.contextChunks ? estimateTokens(ragContext.contextChunks) : 0;

  // Compute remaining token budget for public Google Workspace links
  const defaultCloudRemainingTokens = Math.max(
    0,
    effectiveModelLimitTokens - messageContext.currentTokenCount - 2000
  );
  const baseCloudRemainingTokens = attachmentResult.remainingTokens ?? defaultCloudRemainingTokens;
  const remainingTokensForDocs = isLocalModel
    ? computeStrataDocsTokenBudget(
        ragApplied.contents,
        ragApplied.sysPrompt,
        content,
        effectiveThinkingLevel
      )
    : Math.max(0, baseCloudRemainingTokens - ragContextTokens);

  const googleDocsResult = await resolveGoogleWorkspaceLinks({
    content,
    contents: ragApplied.contents,
    sysPrompt: ragApplied.sysPrompt,
    model: effectiveModel,
    isLocalModel,
    remainingTokens: remainingTokensForDocs,
    existingPdfBytesUsed: attachmentResult.pdfBytesUsed ?? 0,
    signal: req?.signal,
  });

  const contents = googleDocsResult.contents;
  const finalSysPromptWithCharts = googleDocsResult.sysPrompt;
  const tempGeminiFileNames = googleDocsResult.tempGeminiFileNames;

  // If client aborted while fetching Google Docs, clean up any temporary Gemini files and exit early
  if (req?.signal?.aborted) {
    await cleanupTempGeminiFiles(tempGeminiFileNames);
    return new Response(null, { status: 499 });
  }

  // Setup per-request automatic image generation tool context (strictly disabled in ephemeral/unsupported turns)
  const hasOpenUncensoredImageKey = Boolean(process.env.OPENUNCENSORED_API_KEY?.trim());
  const hasVeniceImageKey = Boolean(process.env.VENICE_API_KEY?.trim());
  const rawRank = (userLimits as { rank?: string })?.rank;
  const imageRank: ImageAccessContext["rank"] =
    rawRank === "admin" || rawRank === "pro" || rawRank === "basic" ? rawRank : "not_whitelisted";
  const imageAccessCtx: ImageAccessContext = {
    rank: imageRank,
    hasByokKey: Boolean(byokStatus?.configured),
  };
  const allowedImageModels = shouldCheckImageTool
    ? getAllowedChatImageModels(imageAccessCtx, hasOpenUncensoredImageKey, hasVeniceImageKey)
    : [];

  const isEffectiveGemini =
    effectiveModel.startsWith("gemini-") &&
    !effectiveModel.startsWith("gemini-nano-banana-") &&
    !effectiveModel.includes("-image");
  const isGemini3Or4 =
    effectiveModel.startsWith("gemini-3") || effectiveModel.startsWith("gemini-4");
  const geminiAllowsFnDeclarations =
    isEffectiveGemini && (isGemini3Or4 || !(enableWebSearch && WEB_SEARCH_AVAILABLE));

  const extraGeminiDeclarations =
    geminiAllowsFnDeclarations && allowedImageModels.length > 0
      ? [buildGeminiGenerateImageDeclaration(allowedImageModels, effectiveModel)]
      : undefined;

  // Setup web search tools and safety settings using resolved turn decisions
  const { tools, safetySettings, toolConfig } = setupToolsAndSafety(
    enableWebSearch,
    WEB_SEARCH_AVAILABLE,
    effectiveModel,
    extraGeminiDeclarations
  );

  const isEffectiveOu = isOpenUncensoredModel(effectiveModel);
  const isEffectiveVenice = isVeniceModel(effectiveModel);
  const isEffectiveDirectClaude =
    effectiveModel.startsWith("claude-") && Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  const imageToolActuallyAttached =
    allowedImageModels.length > 0 &&
    (isEffectiveOu ||
      isEffectiveVenice ||
      isEffectiveDirectClaude ||
      (isEffectiveGemini && Boolean(extraGeminiDeclarations?.length)));

  const finalSysPromptWithTools = imageToolActuallyAttached
    ? finalSysPromptWithCharts + buildImageToolProtocol(allowedImageModels, effectiveModel)
    : finalSysPromptWithCharts;

  const chatToolContext: ChatToolContext | null = imageToolActuallyAttached
    ? {
        userId,
        rank: imageRank,
        hasByokKey: Boolean(byokStatus?.configured),
        conversationId,
        chatModel: effectiveModel,
        ephemeral: Boolean(compareLocks.isEphemeral),
        turnState: {
          imageCallCount: 0,
          generatedImages: [],
          uploadedStoragePaths: [],
          imagesPersisted: false,
        },
      }
    : null;

  const extraAnthropicTools =
    chatToolContext && isEffectiveDirectClaude
      ? [
          buildAnthropicGenerateImageTool(allowedImageModels, effectiveModel) as unknown as Record<
            string,
            unknown
          >,
        ]
      : undefined;

  const openUncensoredTools =
    chatToolContext && isEffectiveOu
      ? (buildOpenUncensoredTools(allowedImageModels, effectiveModel) as unknown as Array<
          Record<string, unknown>
        >)
      : undefined;

  const veniceTools =
    chatToolContext && isEffectiveVenice
      ? (buildOpenUncensoredTools(allowedImageModels, effectiveModel) as unknown as Array<
          Record<string, unknown>
        >)
      : undefined;

  // Debug: Log web search configuration
  coreLogger.info(
    `[WEB SEARCH] env.WEB_SEARCH_ENABLED=${JSON.stringify(process.env.WEB_SEARCH_ENABLED)} | available=${WEB_SEARCH_AVAILABLE} | enabled=${enableWebSearch} | smartSuppressed=${webSearchSmartSuppressed} | alwaysSearch=${alwaysSearch} | cookieWeb=${cookieWeb} | cookieAlways=${cookieAlways} | tools=${tools.map((t) => Object.keys(t).join(",")).join("; ")}`
  );

  // Create stream
  const upsertAssistantMessage = compareLocks.isEphemeral
    ? async () => null
    : async ({
        conversationId,
        userId,
        role,
        content,
        meta,
      }: {
        conversationId: string;
        userId: string;
        role: string;
        content: string;
        meta?: Record<string, unknown>;
      }) => {
        const enrichedMeta: Record<string, unknown> = {
          ...(meta || {}),
          ...(clientMessageId ? { clientMessageId } : {}),
          ...(autoRouteMeta ? { model: canonicalEffectiveModel, autoRoute: autoRouteMeta } : {}),
        };
        const res = await upsertMessage(
          userId,
          conversationId,
          role,
          content,
          enrichedMeta,
          clientMessageId || undefined
        );
        return res.message;
      };

  // Build shared meta objects
  const gemMeta = {
    gemId: conversation?.gemId ?? null,
    hasSystemInstruction: Boolean(
      baseSysPromptForGemMeta && String(baseSysPromptForGemMeta).trim()
    ),
    systemInstructionChars:
      typeof baseSysPromptForGemMeta === "string" ? baseSysPromptForGemMeta.length : 0,
    error: gemLoadError || "",
  };
  const modelMeta = {
    model: canonicalEffectiveModel,
    requestedModel,
    apiModel: effectiveModel,
    normalized: normalizeModelForApi(requestedModel) !== canonicalEffectiveModel,
    isDefault: normalizeModelForApi(effectiveModel) === normalizeModelForApi(DEFAULT_MODEL),
    ...(autoRouteMeta ? { autoRoute: autoRouteMeta } : {}),
    ...(webSearchSmartSuppressed ? { webSearchSmartSuppressed: true } : {}),
  };
  const sharedParams = {
    createdConversation,
    shouldGenerateTitle: finalShouldGenerateTitle,
    enableWebSearch,
    WEB_SEARCH_AVAILABLE,
    cookieWeb,
    userId,
    conversationId,
    content,
    contextMessages: messageContext.contextMessages,
    appendToContext: async () => {},
    upsertAssistantMessage,
    setConversationAutoTitle: compareLocks.isEphemeral
      ? async () => {}
      : async (userId: string, conversationId: string, title: string) => {
          await setConversationAutoTitle(userId, conversationId, title);
        },
    generateOptimisticTitle,
    generateFinalTitle,
    clientMessageId: clientMessageId || undefined,
    signal: req.signal,
    ragSources,
    ...(googleDocsResult.urlContext.length > 0
      ? { initialUrlContext: googleDocsResult.urlContext }
      : {}),
    ...(chatToolContext
      ? {
          executeTool: (
            name: string,
            args: Record<string, unknown>,
            emitEvent: (event: string, data: unknown) => void,
            sig?: AbortSignal
          ) => executeChatTool(name, args, chatToolContext, emitEvent, sig),
          getGeneratedImages: () => chatToolContext.turnState.generatedImages,
          markImagesPersisted: () => {
            chatToolContext.turnState.imagesPersisted = true;
          },
          cleanupUnpersistedImages: () => cleanupUnpersistedChatImages(chatToolContext),
        }
      : {}),
  };

  // Route to provider-specific stream (clean up temporary Gemini files on init failure)
  let stream: ReadableStream | Response;
  try {
    stream = await createProviderStream({
      model: effectiveModel,
      requestedModel,
      finalSysPromptWithCharts: finalSysPromptWithTools,
      contents,
      contentsMeta: messageContext.contentsMeta,
      tools,
      safetySettings,
      toolConfig,
      alwaysSearch,
      gemMeta,
      modelMeta,
      sharedParams,
      thinkingLevel: effectiveThinkingLevel,
      strataSampling,
      regenerate: Boolean(regenerate),
      onStreamFinally:
        tempGeminiFileNames.length > 0
          ? () => cleanupTempGeminiFiles(tempGeminiFileNames)
          : undefined,
      extraAnthropicTools,
      openUncensoredTools,
      veniceTools,
    });
  } catch (err: unknown) {
    await cleanupTempGeminiFiles(tempGeminiFileNames);
    throw err;
  }

  if (stream instanceof Response) {
    await cleanupTempGeminiFiles(tempGeminiFileNames);
    return stream; // Error response from provider init
  }

  const streamStartedAtMs = Date.now();
  const bodyStream =
    !onFirstModelOutput && !onStreamSettled
      ? stream
      : wrapChatStreamForQuotaLifecycle(stream, {
          signal: req.signal,
          onFirstModelOutput,
          onStreamSettled,
          onTelemetrySummary: (summary) => {
            const estimatedOut = summary.outputChars > 0 ? Math.ceil(summary.outputChars / 4) : 0;
            const resolvedProvider = isStrataLocalModel(effectiveModel)
              ? "local"
              : isOpenUncensoredModel(effectiveModel)
                ? "openuncensored"
                : isVeniceModel(effectiveModel)
                  ? "venice"
                  : isGroqModel(effectiveModel)
                    ? "groq"
                    : effectiveModel in CLAUDE_API_MODELS
                      ? "anthropic"
                      : "gemini";
            completeGenAiTelemetryTurn({
              feature: compareLocks.isEphemeral ? "chat_compare" : "chat",
              providerId: resolvedProvider,
              requestModel: effectiveModel,
              responseModel: summary.responseModel || effectiveModel,
              userId,
              startedAtMs: streamStartedAtMs,
              firstOutputAtMs: summary.firstOutputAtMs,
              settledAtMs: summary.settledAtMs,
              inputTokens: summary.inputTokens ?? messageContext.currentTokenCount ?? 0,
              outputTokens: summary.outputTokens ?? estimatedOut,
              cachedInputTokens: summary.cachedInputTokens ?? 0,
              isError: summary.hasErrorFrame,
              ...(summary.hasErrorFrame ? { errorType: "STREAM_ERROR" } : {}),
            });
          },
        });

  return new Response(bodyStream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
    },
  });
}

// --- INTERNAL HELPERS ---

function computeStrataDocsTokenBudget(
  contentsAfterAttachments: Array<{ role: string; parts: unknown[] }>,
  currentSysPrompt: string,
  fallbackUserContent: string,
  level: unknown
): number {
  let contextWindow: number = STRATA_DEFAULTS.CONTEXT_WINDOW;
  try {
    contextWindow = getStrataConfig().contextWindow;
  } catch {
    contextWindow = STRATA_DEFAULTS.CONTEXT_WINDOW;
  }

  let promptBudgetTokens: number;
  try {
    promptBudgetTokens = resolveStrataThinkingPlan(level, contextWindow).promptBudgetTokens;
  } catch {
    promptBudgetTokens = resolveStrataThinkingPlan(
      level,
      STRATA_DEFAULTS.CONTEXT_WINDOW
    ).promptBudgetTokens;
  }

  // Divide by 1.25 to stay strictly inside fitStrataPrompt()'s 1.25x heuristic fallback multiplier
  const safePromptBudget = Math.floor(promptBudgetTokens / 1.25);

  // Subtract ONLY current-turn tokens (system + chartProtocol + last user message after attachments),
  // NEVER messageContext.currentTokenCount (which sums up to 128K un-trimmed history).
  const lastUserMsg = contentsAfterAttachments.findLast((m) => m.role === "user");
  const lastUserText = Array.isArray(lastUserMsg?.parts)
    ? lastUserMsg.parts
        .map((p) =>
          typeof p === "object" && p !== null && "text" in p && typeof p.text === "string"
            ? p.text
            : ""
        )
        .join("")
    : fallbackUserContent;

  const currentTurnTokens = estimateTokens(currentSysPrompt) + estimateTokens(lastUserText);
  return Math.max(0, safePromptBudget - currentTurnTokens - 1024);
}

async function buildSystemPrompt(
  userId: string,
  conversationId: string,
  content: string,
  preloaded?: {
    gemId?: string | null;
    personaId?: string | null;
    projectId?: string | null;
    model?: string;
  }
): Promise<{
  sysPrompt: string;
  gemLoadError: string;
  ragSources: Array<{ filename: string; documentId: string; chunkId: string; similarity: number }>;
  ragContext: RAGContext;
}> {
  let sysPrompt = "";
  let gemLoadError = "";
  let ragSources: Array<{
    filename: string;
    documentId: string;
    chunkId: string;
    similarity: number;
  }> = [];
  let ragContext: RAGContext = {
    contextChunks: "",
    sources: [],
    ragEnabled: false,
    projectId: null,
  };

  // Run independent read queries (GEM, Persona, RAG) concurrently to reduce TTFT
  const [gemResult, personaResult, ragResult] = await Promise.all([
    getGemInstructionsForConversation(userId, conversationId, preloaded?.gemId)
      .then((prompt) => ({ ok: true as const, prompt }))
      .catch((e: unknown) => ({ ok: false as const, error: e })),
    getPersonaInstructionsForConversation(userId, conversationId, preloaded?.personaId)
      .then((prompt) => ({ ok: true as const, prompt }))
      .catch((e: unknown) => ({ ok: false as const, error: e })),
    buildRAGContext(
      userId,
      conversationId,
      content,
      preloaded?.projectId !== undefined ? { projectId: preloaded.projectId } : undefined
    )
      .then((ragContext) => ({ ok: true as const, ragContext }))
      .catch((e: unknown) => ({ ok: false as const, error: e })),
  ]);

  // Step 1: GEM instructions (highest priority)
  let gemPrompt = "";
  if (gemResult.ok) {
    gemPrompt = gemResult.prompt;
    if (gemPrompt) {
      coreLogger.info(
        `[GEM ACTIVE] Conversation ${conversationId} has gem instructions (${gemPrompt.length} chars)`
      );
    } else {
      coreLogger.info(`[GEM NONE] Conversation ${conversationId} has no gem applied`);
    }
  } else {
    const rawGemError =
      gemResult.error instanceof Error
        ? gemResult.error.message
        : String(gemResult.error ?? "Unknown error");
    coreLogger.error(
      `[GEM LOAD FAILED] Conversation ${conversationId} (gemId=${preloaded?.gemId ?? "unknown"}):`,
      rawGemError
    );
    gemLoadError =
      process.env.NODE_ENV === "production" ? "GEM_LOAD_FAILED" : rawGemError || "GEM_LOAD_FAILED";
  }

  // Step 2: Persona instructions (supplementary - lower priority than GEM)
  let personaPrompt = "";
  if (personaResult.ok) {
    personaPrompt = personaResult.prompt;
    if (personaPrompt) {
      coreLogger.info(
        `[PERSONA ACTIVE] Conversation ${conversationId} has persona instructions (${personaPrompt.length} chars)`
      );
    }
  } else {
    const personaError = personaResult.error as Error;
    coreLogger.error("Persona load failed (non-blocking):", personaError?.message);
  }

  // Step 3 & 4: Compose XML system prompt within model-tier budget (50K cloud / 12K Strata Local)
  // Priority order: GEM (task/role) > Persona (style/preferences); XML closing tags are preserved
  const effectiveModel = preloaded?.model ?? DEFAULT_MODEL;
  const budget = resolveSystemPromptBudget(effectiveModel);
  const composed = composeSystemPromptWithBudget({
    gemPrompt,
    personaPrompt,
    maxChars: budget.maxChars,
  });
  sysPrompt = composed.sysPrompt;

  if (composed.truncated) {
    const targetLabel =
      composed.truncatedTarget === "both"
        ? "dropped persona and truncated GEM"
        : composed.truncatedTarget === "gem"
          ? "truncated GEM"
          : composed.personaDropped
            ? "dropped persona"
            : "truncated persona";
    coreLogger.warn(
      `[PROMPT BUDGET] System prompt exceeds ${budget.maxChars} chars (${composed.originalChars} -> ${composed.finalChars}, tier=${budget.tier}, model=${effectiveModel}): ${targetLabel}.`
    );
  }

  // Step 5: Collect RAG context (ALWAYS returned when ragEnabled so D2-F10 empty-hit notice fires;
  // untrusted KB chunks are injected into user message later via applyRAGContext — never into sysPrompt)
  if (ragResult.ok) {
    ragContext = ragResult.ragContext;
    if (ragContext.ragEnabled && ragContext.sources.length > 0) {
      ragSources = ragContext.sources;
      coreLogger.info(
        `[RAG ACTIVE] ${ragContext.sources.length} KB chunks prepared for user context in conversation ${conversationId}`
      );
    }
  } else {
    coreLogger.error("RAG context injection failed:", ragResult.error);
  }

  return { sysPrompt, gemLoadError, ragSources, ragContext };
}

interface CreateProviderStreamParams {
  model: string;
  requestedModel: string;
  finalSysPromptWithCharts: string;
  contents: Array<{ role: string; parts: unknown[] }>;
  contentsMeta?: Array<{ messageId?: string; fileIds?: string[] }>;
  tools: Array<Record<string, unknown>>;
  safetySettings: unknown[] | null;
  toolConfig: Record<string, unknown> | undefined;
  alwaysSearch: boolean;
  gemMeta: {
    gemId: string | null;
    hasSystemInstruction: boolean;
    systemInstructionChars: number;
    error: string;
  };
  modelMeta: {
    model: string;
    requestedModel: string;
    apiModel: string;
    normalized: boolean;
    isDefault: boolean;
  };
  sharedParams: Record<string, unknown>;
  thinkingLevel?: string;
  strataSampling?: StrataSamplingInput;
  regenerate: boolean;
  onStreamFinally?: () => Promise<void>;
  extraAnthropicTools?: Array<Record<string, unknown>>;
  openUncensoredTools?: Array<Record<string, unknown>>;
  veniceTools?: Array<Record<string, unknown>>;
}

async function createProviderStream(
  params: CreateProviderStreamParams
): Promise<ReadableStream | Response> {
  const {
    model,
    finalSysPromptWithCharts,
    contents,
    contentsMeta,
    tools,
    safetySettings,
    toolConfig,
    alwaysSearch,
    gemMeta,
    modelMeta,
    sharedParams,
    thinkingLevel,
    strataSampling,
    regenerate,
    onStreamFinally,
    extraAnthropicTools,
    openUncensoredTools,
    veniceTools,
  } = params;

  if (isStrataLocalModel(model)) {
    return createStrataStream({
      ...sharedParams,
      model,
      sysPrompt: finalSysPromptWithCharts,
      contents,
      contentsMeta,
      gemMeta,
      modelMeta: { ...modelMeta, apiModel: model },
      thinkingLevel: thinkingLevel as
        | "off"
        | "low"
        | "medium"
        | "high"
        | "minimal"
        | "xhigh"
        | undefined,
      strataSampling,
      regenerate,
    } as unknown as Parameters<typeof createStrataStream>[0]);
  }

  const isGroq = isGroqModel(model);
  const isOpenUncensored = isOpenUncensoredModel(model);
  const isVenice = isVeniceModel(model);
  const isOpenRouter =
    !isGroq && !isOpenUncensored && !isVenice && (model.includes("/") || model.includes(":free"));
  const isClaude = model.startsWith("claude-");
  const useDirectAnthropic = isClaude && Boolean(process.env.ANTHROPIC_API_KEY);

  // Map Claude model IDs to OpenRouter format when falling back to OpenRouter
  const apiModel =
    isClaude && !useDirectAnthropic
      ? CLAUDE_API_MODELS.OPENROUTER[model as keyof typeof CLAUDE_API_MODELS.OPENROUTER] ||
        CLAUDE_API_MODELS.OPENROUTER[MODEL_IDS.CLAUDE_HAIKU_55]
      : model;

  const streamParams = {
    ...sharedParams,
    contents,
    sysPrompt: finalSysPromptWithCharts,
    gemMeta,
    modelMeta: { ...modelMeta, apiModel },
  };

  // Direct Anthropic Claude takes precedence over OpenRouter (does not require OPENROUTER_API_KEY)
  if (useDirectAnthropic) {
    let claudeClient: Anthropic;
    try {
      claudeClient = getClaudeClient();
    } catch (e: unknown) {
      coreLogger.error("Claude Init Error:", e);
      return error("Claude configuration missing", 500, "CONFIG_ERROR");
    }

    const claudeModel =
      CLAUDE_API_MODELS.ANTHROPIC[model as keyof typeof CLAUDE_API_MODELS.ANTHROPIC] ||
      CLAUDE_API_MODELS.ANTHROPIC[MODEL_IDS.CLAUDE_HAIKU_55];

    return createAnthropicStream({
      ...streamParams,
      ai: claudeClient,
      model: claudeModel,
      modelMeta: { ...modelMeta, apiModel: claudeModel },
      tools: [],
      safetySettings: null,
      regenerate,
      thinkingLevel,
      extraAnthropicTools,
    } as unknown as Parameters<typeof createAnthropicStream>[0]);
  }

  // OpenUncensored models (DeepSeek V4.1 Flash Uncensored, GLM 5.3, Kimi K3.1 Pro, Qwen4 35B A3B)
  if (isOpenUncensored) {
    let openUncensoredClient: OpenAI;
    try {
      openUncensoredClient = getOpenUncensoredClient();
    } catch (e: unknown) {
      coreLogger.error("OpenUncensored Init Error:", e);
      return error(
        "OpenUncensored configuration missing. Add OPENUNCENSORED_API_KEY to .env",
        500,
        "CONFIG_ERROR"
      );
    }

    return createOpenUncensoredStream({
      ...streamParams,
      ai: openUncensoredClient,
      model: apiModel,
      thinkingLevel,
      openUncensoredTools,
    } as unknown as Parameters<typeof createOpenUncensoredStream>[0]);
  }

  // Venice AI models (Mistral Uncensored 1.2)
  if (isVenice) {
    let veniceClient: OpenAI;
    try {
      veniceClient = getVeniceClient();
    } catch (e: unknown) {
      coreLogger.error("Venice Init Error:", e);
      return error(
        "Venice AI configuration missing. Add VENICE_API_KEY to .env",
        500,
        "CONFIG_ERROR"
      );
    }

    return createVeniceStream({
      ...streamParams,
      ai: veniceClient,
      model: apiModel,
      thinkingLevel,
      veniceTools,
    } as unknown as Parameters<typeof createVeniceStream>[0]);
  }

  // OpenRouter / Groq / Claude-via-OpenRouter
  if (isOpenRouter || isGroq || isClaude) {
    let openAiClient: OpenAI;
    try {
      openAiClient = isGroq ? getGroqClient() : getOpenRouterClient();
    } catch (e: unknown) {
      coreLogger.error(isGroq ? "Groq Init Error:" : "OpenRouter Init Error:", e);
      return error(
        isClaude
          ? "Claude via OpenRouter configuration missing. Add OPENROUTER_API_KEY to .env"
          : isGroq
            ? "Groq configuration missing"
            : "OpenRouter configuration missing",
        500,
        "CONFIG_ERROR"
      );
    }

    return createOpenAICompatibleStream({
      ...streamParams,
      ai: openAiClient,
      model: apiModel,
      thinkingLevel,
    } as unknown as Parameters<typeof createOpenAICompatibleStream>[0]);
  }

  // Gemini Native — initialize GenAI client lazily only when a Gemini model is requested
  let ai: ReturnType<typeof getGenAIClient>;
  try {
    ai = getGenAIClient();
  } catch (e: unknown) {
    const errorMsg = e instanceof Error ? e.message : "AI service unavailable";
    return error(errorMsg || "AI service unavailable", 500, "AI_SERVICE_ERROR");
  }

  return createGeminiStream({
    ai: ai as unknown as ChatStreamParams["ai"],
    model,
    contents,
    finalSysPromptWithCharts,
    tools,
    safetySettings,
    toolConfig,
    alwaysSearch,
    gemMeta,
    modelMeta,
    sharedParams,
    thinkingLevel,
    regenerate,
    onStreamFinally,
  });
}

interface GeminiStreamParams {
  ai: ChatStreamParams["ai"];
  model: string;
  contents: Array<{ role: string; parts: unknown[] }>;
  finalSysPromptWithCharts: string;
  tools: Array<Record<string, unknown>>;
  safetySettings: unknown[] | null;
  toolConfig: Record<string, unknown> | undefined;
  alwaysSearch: boolean;
  gemMeta: CreateProviderStreamParams["gemMeta"];
  modelMeta: CreateProviderStreamParams["modelMeta"];
  sharedParams: Record<string, unknown>;
  thinkingLevel?: string;
  regenerate: boolean;
  onStreamFinally?: () => Promise<void>;
}

async function createGeminiStream(params: GeminiStreamParams): Promise<ReadableStream> {
  const {
    ai,
    model,
    contents,
    finalSysPromptWithCharts,
    tools,
    safetySettings,
    toolConfig,
    alwaysSearch,
    gemMeta,
    modelMeta,
    sharedParams,
    thinkingLevel,
    regenerate,
    onStreamFinally,
  } = params;

  const enforceAlwaysSearch = Boolean(
    alwaysSearch && model.startsWith("gemini-") && tools.some((t) => "googleSearch" in t)
  );
  const effectiveSysPrompt = enforceAlwaysSearch
    ? finalSysPromptWithCharts + ALWAYS_SEARCH_PROTOCOL
    : finalSysPromptWithCharts;

  // ================================================================
  // Strategy B: Composite Cache - cache sysInstruction + tools together
  // Strategy D: KB Cache - cache large project KB documents
  // ================================================================
  let cachedContent: string | undefined;

  // Strategy B: Composite cache (system instruction + tools + toolConfig)
  // Skip composite caching when per-query RAG chunks are injected into the system prompt
  const ragSourcesList = Array.isArray(sharedParams.ragSources) ? sharedParams.ragSources : [];
  const cacheUserId = typeof sharedParams.userId === "string" ? sharedParams.userId : "";
  if (ragSourcesList.length === 0 && cacheUserId) {
    try {
      const cacheResult = await getOrCreateCompositeCache({
        userId: cacheUserId,
        model,
        systemInstruction: effectiveSysPrompt,
        tools: tools.length > 0 ? tools : undefined,
        toolConfig,
      });
      if (cacheResult) {
        cachedContent = cacheResult.cacheName;
        coreLogger.info(
          `[COMPOSITE CACHE] ${cacheResult.cacheHit ? "HIT" : "CREATED"}: ${cachedContent}`
        );
      }
    } catch (cacheErr) {
      coreLogger.error("Composite cache error (non-fatal):", cacheErr);
      // Continue without cache - standard request
    }
  }

  return createChatReadableStream({
    ai,
    model,
    contents,
    sysPrompt: effectiveSysPrompt,
    tools,
    safetySettings,
    toolConfig,
    cachedContent,
    gemMeta,
    modelMeta: { ...modelMeta, apiModel: model },
    ...sharedParams,
    regenerate,
    thinkingLevel,
    onStreamFinally,
  } as unknown as Parameters<typeof createChatReadableStream>[0]);
}
