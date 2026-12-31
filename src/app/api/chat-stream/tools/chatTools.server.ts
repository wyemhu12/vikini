import type OpenAI from "openai";
import type Anthropic from "@anthropic-ai/sdk";
import { getSupabaseAdmin } from "@/lib/core/supabase.server";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import { redactApiSecrets } from "@/lib/core/byokHelpers";
import {
  isOpenUncensoredModel,
  isVeniceModel,
  modelSupportsVision,
} from "@/lib/core/modelRegistry";
import { removeOwnedStoragePaths } from "@/lib/core/storageCleanup";
import { ServiceUnavailableError, redactAlertContext } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import {
  executeFunction,
  getAllDeclarations,
  type FunctionDeclaration,
} from "@/lib/features/chat/functionRegistry";
import type { GeneratedChatImage } from "@/lib/features/chat/streamProtocolTypes";
import { resolveUserByokKey } from "@/lib/features/byok/byokVault.server";
import {
  DEFAULT_NB2_BACKUP_MODEL,
  DEFAULT_NB3_MODEL,
  OPENUNCENSORED_CHROMA_MODEL,
  OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS,
  OPENUNCENSORED_QWEN_IMAGE_MODEL,
  VENICE_LUSTIFY_MODEL,
  canSelectImageModel,
  canUseOpenUncensoredImageModels,
  isActiveImageModelId,
  isOpenUncensoredImageModel,
  isUncensoredImageModel,
  isVeniceImageModel,
  resolveDefaultStudioModel,
  resolveRetiredImageModelReplacement,
  type ActiveImageModelId,
  type ImageAccessContext,
  type StudioAspectRatio,
} from "@/lib/features/image-gen/modelCapabilities";
import { evaluateImageStudioAccess } from "@/lib/features/image-gen/studioAccessPolicy";
import {
  buildOpenUncensoredImagePrompt,
  runOpenUncensoredImageGeneration,
} from "@/lib/features/image-gen/openUncensoredImageService.server";
import {
  buildVeniceImagePrompt,
  runVeniceImageGeneration,
} from "@/lib/features/image-gen/veniceImageService.server";
import { runNb3ImageInteraction } from "@/lib/features/image-gen/nb3InteractionsService.server";
import { probeImageDimensions } from "@/lib/features/image-gen/imageDimensionProbe";
import { detectImageMimeFromBytes } from "@/lib/features/image-gen/mediaMagicBytes";
import { uploadAndSignAsset } from "@/lib/features/image-gen/studioStorageUpload.server";
import {
  MAX_GENERATED_VISION_IMAGE_BYTES,
  isChatToolInlineImageMime,
} from "../generatedImageVision.server";
import {
  CHAT_IMAGE_ASPECT_RATIOS,
  CHAT_IMAGE_TOOL_NAME,
  GEMINI_CHAT_IMAGE_MAX_PROMPT_CHARS,
  MAX_CHAT_IMAGE_CALLS_PER_TURN,
  type ChatToolContext,
  type ChatToolEmitEvent,
  type ChatToolExecutionResult,
  type ChatToolInlineImage,
} from "./chatToolTypes";

export {
  CHAT_IMAGE_TOOL_NAME,
  MAX_CHAT_IMAGE_CALLS_PER_TURN,
  MAX_TOOL_ROUNDS,
  type ChatToolContext,
  type ChatToolEmitEvent,
  type ChatToolExecutionResult,
  type ChatToolExecutor,
} from "./chatToolTypes";

const toolLogger = logger.withContext("chatTools");
const TOOL_KEEPALIVE_INTERVAL_MS = 10_000;

const CANDIDATE_CHAT_IMAGE_MODELS: readonly ActiveImageModelId[] = [
  DEFAULT_NB3_MODEL,
  DEFAULT_NB2_BACKUP_MODEL,
  OPENUNCENSORED_QWEN_IMAGE_MODEL,
  OPENUNCENSORED_CHROMA_MODEL,
  VENICE_LUSTIFY_MODEL,
];

const OPENUNCENSORED_ASPECT_MAP: Readonly<Record<string, StudioAspectRatio>> = {
  "1:1": "1:1",
  "16:9": "16:9",
  "9:16": "9:16",
  "3:2": "3:2",
  "2:3": "2:3",
  "4:3": "3:2",
  "3:4": "2:3",
};

const GEMINI_ASPECT_SET = new Set<string>(CHAT_IMAGE_ASPECT_RATIOS);

function sanitizeToolError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return redactAlertContext(redactApiSecrets(raw));
}

function mimeToExt(mimeType: string): string {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  return "png";
}

function trimPromptWordBoundary(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxChars * 0.6)) {
    return slice.slice(0, lastSpace).trimEnd();
  }
  return slice.trimEnd();
}

export function isImageToolSupportedChatModel(model: string): boolean {
  const m = model.trim().toLowerCase();
  if (!m) return false;
  if (isOpenUncensoredModel(m) || isVeniceModel(m)) return true;
  if (m.startsWith("claude-") && Boolean(process.env.ANTHROPIC_API_KEY?.trim())) return true;
  if (m.startsWith("gemini-") && !m.startsWith("gemini-nano-banana-") && !m.includes("-image")) {
    return true;
  }
  return false;
}

export function getAllowedChatImageModels(
  ctx: ImageAccessContext,
  hasOpenUncensoredKey: boolean,
  hasVeniceKey: boolean = false
): ActiveImageModelId[] {
  if (ctx.rank === "not_whitelisted") return [];
  return CANDIDATE_CHAT_IMAGE_MODELS.filter((modelId) => {
    if (!canSelectImageModel(modelId, ctx)) return false;
    if (isOpenUncensoredImageModel(modelId) && !hasOpenUncensoredKey) return false;
    if (isVeniceImageModel(modelId) && !hasVeniceKey) return false;
    return true;
  });
}

export function resolveDefaultChatImageModel(
  chatModel: string,
  ctx: ImageAccessContext,
  hasOpenUncensoredKey: boolean,
  hasVeniceKey: boolean = false
): ActiveImageModelId {
  if (canUseOpenUncensoredImageModels(ctx)) {
    if (isVeniceModel(chatModel)) {
      if (hasVeniceKey) return VENICE_LUSTIFY_MODEL;
      if (hasOpenUncensoredKey) return OPENUNCENSORED_CHROMA_MODEL;
    } else if (isOpenUncensoredModel(chatModel)) {
      if (hasOpenUncensoredKey) return OPENUNCENSORED_CHROMA_MODEL;
      if (hasVeniceKey) return VENICE_LUSTIFY_MODEL;
    }
  }
  return resolveDefaultStudioModel(ctx);
}

export function normalizeAspectRatioForModel(
  rawRatio: unknown,
  modelId: ActiveImageModelId
): StudioAspectRatio {
  const value = typeof rawRatio === "string" ? rawRatio.trim() : "";
  if (isUncensoredImageModel(modelId)) {
    return Object.hasOwn(OPENUNCENSORED_ASPECT_MAP, value)
      ? OPENUNCENSORED_ASPECT_MAP[value]
      : "1:1";
  }
  return (GEMINI_ASPECT_SET.has(value) ? value : "1:1") as StudioAspectRatio;
}

export function safeParseToolArgs(
  raw: string
): { ok: true; args: Record<string, unknown> } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, args: {} };
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { ok: false, error: "Tool arguments must be a JSON object." };
    }
    return { ok: true, args: parsed as Record<string, unknown> };
  } catch (err: unknown) {
    return {
      ok: false,
      error: `Invalid JSON arguments: ${sanitizeToolError(err)}`,
    };
  }
}

function buildModelParamDescription(allowedModels: readonly ActiveImageModelId[]): string {
  const hints: string[] = [];
  if (allowedModels.includes(VENICE_LUSTIFY_MODEL)) {
    hints.push(
      `"${VENICE_LUSTIFY_MODEL}" for photorealistic/uncensored human portraits and photography via Venice AI`
    );
  }
  if (allowedModels.includes(OPENUNCENSORED_QWEN_IMAGE_MODEL)) {
    hints.push(
      `"${OPENUNCENSORED_QWEN_IMAGE_MODEL}" for high-detail photorealistic/artistic/uncensored scenes and crisp quoted text in uncensored contexts`
    );
  }
  if (allowedModels.includes(OPENUNCENSORED_CHROMA_MODEL)) {
    hints.push(
      `"${OPENUNCENSORED_CHROMA_MODEL}" for general/artistic/anime/stylized/uncensored scenes`
    );
  }
  if (allowedModels.includes(DEFAULT_NB3_MODEL)) {
    hints.push(
      `"${DEFAULT_NB3_MODEL}" for standard clean images, accurate rendered text, logos, or diagrams`
    );
  }
  if (allowedModels.includes(DEFAULT_NB2_BACKUP_MODEL)) {
    hints.push(
      `"${DEFAULT_NB2_BACKUP_MODEL}" for fast standard clean images, text rendering, or diagrams`
    );
  }
  return `Optional image model ID chosen by context: ${hints.join("; ")}.`;
}

export function buildGeminiGenerateImageDeclaration(
  allowedModels: readonly ActiveImageModelId[],
  chatModel: string
): FunctionDeclaration {
  const defaultNote =
    isOpenUncensoredModel(chatModel) || isVeniceModel(chatModel)
      ? "Choose lustify-v8 (if allowed) for photorealistic/uncensored portraits, qwen-image-3-uncensored for high-detail photorealistic/artistic/uncensored scenes or crisp quoted text in uncensored contexts, chroma for general/stylized/uncensored scenes, or Nano Banana for clean/standard requests."
      : "Prefer Nano Banana for clean/standard/text-accurate requests, or uncensored models when allowed and contextually appropriate.";

  return {
    name: CHAT_IMAGE_TOOL_NAME,
    description: `Generate a new image and display it directly inside the chat UI. Call ONLY when the user explicitly asks to create, draw, illustrate, or design an image (never for plain Q&A, code, or data charts). ${defaultNote}`,
    parameters: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description:
            "Detailed, self-contained English image generation prompt (max 1500 chars for lustify-v8/qwen-image-3-uncensored/chroma).",
        },
        model: {
          type: "string",
          enum: [...allowedModels],
          description: buildModelParamDescription(allowedModels),
        },
        aspect_ratio: {
          type: "string",
          enum: [...CHAT_IMAGE_ASPECT_RATIOS],
          description: 'Aspect ratio of the generated image (default "1:1").',
        },
      },
      required: ["prompt"],
    },
  };
}

export function buildAnthropicGenerateImageTool(
  allowedModels: readonly ActiveImageModelId[],
  chatModel: string
): Anthropic.Beta.Messages.BetaTool {
  const decl = buildGeminiGenerateImageDeclaration(allowedModels, chatModel);
  return {
    name: decl.name,
    description: decl.description,
    input_schema: {
      type: "object",
      properties: decl.parameters?.properties ?? {},
      required: decl.parameters?.required ?? ["prompt"],
    },
  };
}

export function buildOpenUncensoredTools(
  allowedModels: readonly ActiveImageModelId[],
  chatModel: string
): OpenAI.Chat.Completions.ChatCompletionTool[] {
  const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [];
  const imageDecl = buildGeminiGenerateImageDeclaration(allowedModels, chatModel);
  tools.push({
    type: "function",
    function: {
      name: imageDecl.name,
      description: imageDecl.description,
      parameters: imageDecl.parameters as unknown as Record<string, unknown>,
    },
  });

  // Also expose pure utility functions (get_current_time, calculate) already in functionRegistry
  for (const decl of getAllDeclarations()) {
    if (decl.name === "get_current_time" || decl.name === "calculate") {
      tools.push({
        type: "function",
        function: {
          name: decl.name,
          description: decl.description,
          parameters: (decl.parameters ?? { type: "object", properties: {} }) as unknown as Record<
            string,
            unknown
          >,
        },
      });
    }
  }
  return tools;
}

export function buildImageToolProtocol(
  allowedModels: readonly ActiveImageModelId[],
  chatModel: string
): string {
  const isUncensoredChat = isOpenUncensoredModel(chatModel) || isVeniceModel(chatModel);
  const canInspectImages = modelSupportsVision(chatModel);
  const modelList = allowedModels.join(", ");
  return [
    "",
    "<image_generation_tool_protocol>",
    `You have access to the \`${CHAT_IMAGE_TOOL_NAME}\` tool to create images directly inside the chat UI.`,
    "- Call it ONLY when the user explicitly wants a new image created, drawn, illustrated, or designed. Do NOT call it for normal Q&A, coding, summaries, or data charts (use the chart protocol for charts).",
    `- Allowed image models for this user: [${modelList}]. Choose the best model by context: use \`lustify-v8\` (if allowed) for photorealistic/uncensored portraits, \`qwen-image-3-uncensored\` (if allowed) for high-detail photorealistic/artistic/uncensored scenes and crisp quoted text in uncensored contexts, \`chroma\` (if allowed) for general/artistic/anime/uncensored scenes, and Nano Banana (\`gemini-nano-banana-3\` / \`gemini-nano-banana-2.1\`) for standard clean visuals, text-in-image, logos, or diagrams.`,
    isUncensoredChat
      ? "- For `lustify-v8`, `qwen-image-3-uncensored`, and `chroma`, write concise detailed English prompts under 1500 characters."
      : "- Write clear, self-contained English prompts describing subject, setting, lighting, composition, and style.",
    "- Generate 1 image per turn by default unless the user explicitly asks for multiple variations (hard cap: 2 images per turn).",
    ...(canInspectImages
      ? [
          "- After the tool returns the generated image, inspect it visually to describe details accurately, spot defects, or answer follow-up questions about what actually rendered.",
        ]
      : []),
    "- Do NOT output raw image URLs or markdown image syntax (`![...](...)`) in your reply; Vikini renders generated images directly in the message bubble.",
    "- If the tool returns `REQUIRES_PRO_OR_ADMIN_RANK` or `REQUIRES_PRO_OR_BYOK`, explain clearly why that model is unavailable and suggest one of the allowed models instead of retrying silently.",
    "</image_generation_tool_protocol>",
  ].join("\n");
}

export function buildGeneratedImagesMeta(
  images: readonly GeneratedChatImage[]
): Record<string, unknown> {
  if (images.length === 0) return {};
  const primary = images[0];
  return {
    generatedImages: [...images],
    imageUrl: primary.url,
    prompt: primary.prompt,
    originalOptions: {
      model: primary.model,
      aspectRatio: primary.aspectRatio,
      resolution: primary.resolution,
    },
    attachment: {
      url: primary.url,
      storagePath: primary.storagePath,
      mimeType: primary.mimeType,
      width: primary.width,
      height: primary.height,
    },
  };
}

export async function withToolKeepalive<T>(
  controller: ReadableStreamDefaultController<Uint8Array>,
  signal: AbortSignal | undefined,
  fn: () => Promise<T>
): Promise<T> {
  const encoder = new TextEncoder();
  const timer = setInterval(() => {
    if (signal?.aborted) return;
    try {
      controller.enqueue(encoder.encode(": keepalive\n\n"));
    } catch {
      // Stream already closed
    }
  }, TOOL_KEEPALIVE_INTERVAL_MS);

  try {
    return await fn();
  } finally {
    clearInterval(timer);
  }
}

export async function cleanupUnpersistedChatImages(ctx: ChatToolContext): Promise<void> {
  if (ctx.turnState.imagesPersisted || ctx.turnState.uploadedStoragePaths.length === 0) {
    return;
  }
  const paths = [...ctx.turnState.uploadedStoragePaths];
  ctx.turnState.uploadedStoragePaths.length = 0;
  try {
    const supabase = getSupabaseAdmin();
    await removeOwnedStoragePaths(supabase, ctx.userId, paths);
  } catch (err: unknown) {
    toolLogger.warn(
      { userId: ctx.userId, count: paths.length, err: sanitizeToolError(err) },
      "Failed to roll back unpersisted chat images"
    );
  }
}

function jsonToolError(
  errorCode: string,
  message: string,
  extra?: Record<string, unknown>
): ChatToolExecutionResult {
  return {
    result: JSON.stringify({
      ok: false,
      errorCode,
      message,
      ...extra,
    }),
  };
}

export async function executeGenerateImageTool(
  args: Record<string, unknown>,
  ctx: ChatToolContext,
  emitEvent: ChatToolEmitEvent,
  signal?: AbortSignal
): Promise<ChatToolExecutionResult> {
  const hasOpenUncensoredKey = Boolean(process.env.OPENUNCENSORED_API_KEY?.trim());
  const hasVeniceKey = Boolean(process.env.VENICE_API_KEY?.trim());
  const accessCtx: ImageAccessContext = { rank: ctx.rank, hasByokKey: ctx.hasByokKey };
  const allowedModels = getAllowedChatImageModels(accessCtx, hasOpenUncensoredKey, hasVeniceKey);

  // Guard 1: Ephemeral / Rank check
  if (ctx.ephemeral) {
    return jsonToolError(
      "EPHEMERAL_MODE_UNSUPPORTED",
      "Image generation tool is disabled in compare/ephemeral mode."
    );
  }
  if (ctx.rank === "not_whitelisted" || allowedModels.length === 0) {
    return jsonToolError(
      "REQUIRES_PRO_OR_BYOK",
      "Image generation requires an active approved account."
    );
  }

  // Guard 2: Per-turn call cap
  if (ctx.turnState.imageCallCount >= MAX_CHAT_IMAGE_CALLS_PER_TURN) {
    return jsonToolError(
      "IMAGE_CALL_LIMIT_REACHED",
      `Maximum ${MAX_CHAT_IMAGE_CALLS_PER_TURN} generated images per turn reached.`
    );
  }

  // Guard 3: Prompt validation
  const rawPrompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
  if (!rawPrompt) {
    return jsonToolError("INVALID_TOOL_ARGUMENTS", "A non-empty English prompt is required.");
  }

  // Guard 4: Model resolution & strict rank policy (NO silent downgrade for known restricted models)
  const rawModel = typeof args.model === "string" ? args.model.trim() : "";
  const resolvedRawModel = resolveRetiredImageModelReplacement(rawModel) ?? rawModel;
  const targetModel: ActiveImageModelId =
    resolvedRawModel && isActiveImageModelId(resolvedRawModel)
      ? resolvedRawModel
      : resolveDefaultChatImageModel(ctx.chatModel, accessCtx, hasOpenUncensoredKey, hasVeniceKey);

  const isOuTarget = isOpenUncensoredImageModel(targetModel);
  const isVeniceTarget = isVeniceImageModel(targetModel);
  const isUncensoredTarget = isOuTarget || isVeniceTarget;
  if (isOuTarget && !hasOpenUncensoredKey) {
    return jsonToolError("CONFIG_ERROR", "OpenUncensored image API key is not configured.", {
      allowedModels,
    });
  }
  if (isVeniceTarget && !hasVeniceKey) {
    return jsonToolError("CONFIG_ERROR", "Venice AI image API key is not configured.", {
      allowedModels,
    });
  }

  const aspectRatio = normalizeAspectRatioForModel(args.aspect_ratio, targetModel);
  const decision = evaluateImageStudioAccess(accessCtx, {
    model: targetModel,
    mode: "create",
    aspectRatio,
    resolution: "1K",
    batchSize: 1,
    referenceImageCount: 0,
  });

  if (!decision.allowed) {
    return jsonToolError(
      decision.reason ?? "MODEL_NOT_ALLOWED",
      decision.message ?? "Selected image model is not permitted for your account.",
      { allowedModels }
    );
  }

  // Guard 5: Prompt length cap
  const effectivePrompt = isVeniceTarget
    ? buildVeniceImagePrompt(rawPrompt)
    : isOuTarget
      ? buildOpenUncensoredImagePrompt(rawPrompt)
      : trimPromptWordBoundary(rawPrompt, GEMINI_CHAT_IMAGE_MAX_PROMPT_CHARS);
  if (isUncensoredTarget && effectivePrompt.length > OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS) {
    return jsonToolError(
      "PROMPT_TOO_LONG",
      `Prompt must not exceed ${OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS} characters.`
    );
  }

  // Guard 6: Shared rate limit bucket with POST /api/generate-image
  let rl: Awaited<ReturnType<typeof consumeRateLimit>>;
  try {
    rl = await consumeRateLimit(`image-gen:${ctx.userId}`);
  } catch (rlErr: unknown) {
    if (rlErr instanceof ServiceUnavailableError) {
      toolLogger.error({ userId: ctx.userId }, "Image tool rate limiter unavailable");
      return jsonToolError(
        "SERVICE_UNAVAILABLE",
        "Image generation rate limiting service temporarily unavailable."
      );
    }
    throw rlErr;
  }
  if (!rl.allowed) {
    return jsonToolError(
      "RATE_LIMIT_EXCEEDED",
      `Image generation rate limit exceeded. Retry in ${rl.retryAfterSeconds}s.`,
      { retryAfterSeconds: rl.retryAfterSeconds }
    );
  }

  if (signal?.aborted) {
    return jsonToolError("ABORTED", "Image generation was cancelled.");
  }

  // Guard 7: Execution + SSE Status + Upload + Rollback tracking
  ctx.turnState.imageCallCount += 1;
  emitEvent("meta", { type: "imageGenStatus", status: "generating", model: targetModel });

  try {
    const supabase = getSupabaseAdmin();
    let imgDataBase64 = "";
    let imgMimeType = "image/png";

    if (isVeniceTarget) {
      const veniceResult = await runVeniceImageGeneration({
        model: targetModel,
        prompt: effectivePrompt,
        aspectRatio,
        batchSize: 1,
        signal,
      });
      imgDataBase64 = veniceResult.images[0].dataBase64;
      imgMimeType = veniceResult.images[0].mimeType;
    } else if (isOuTarget) {
      const ouResult = await runOpenUncensoredImageGeneration({
        model: targetModel,
        prompt: effectivePrompt,
        aspectRatio,
        batchSize: 1,
        signal,
      });
      imgDataBase64 = ouResult.images[0].dataBase64;
      imgMimeType = ouResult.images[0].mimeType;
    } else {
      if (!ctx.turnState.byokKeyResolved) {
        ctx.turnState.byokKeyResolved = true;
        try {
          ctx.turnState.resolvedByokKey = ctx.hasByokKey
            ? await resolveUserByokKey(ctx.userId)
            : null;
        } catch (byokErr: unknown) {
          toolLogger.warn(
            { userId: ctx.userId, err: sanitizeToolError(byokErr) },
            "Failed to resolve user BYOK key for chat image tool"
          );
          ctx.turnState.resolvedByokKey = null;
        }
      }
      const { parsed } = await runNb3ImageInteraction({
        supabase,
        byokKey: ctx.turnState.resolvedByokKey ?? undefined,
        model: targetModel,
        mode: "create",
        prompt: effectivePrompt,
        aspectRatio,
        resolution: "1K",
        signal,
      });
      if (!parsed.images[0]) {
        return jsonToolError("NO_IMAGE_OUTPUT", "Image model returned no image output.");
      }
      imgDataBase64 = parsed.images[0].dataBase64;
      imgMimeType = parsed.images[0].mimeType;
    }

    if (signal?.aborted) {
      return jsonToolError("ABORTED", "Image generation was cancelled.");
    }

    const buffer = Buffer.from(imgDataBase64, "base64");
    const dims = probeImageDimensions(buffer);
    const { storagePath, signedUrl } = await uploadAndSignAsset({
      supabase,
      userId: ctx.userId,
      conversationId: ctx.conversationId,
      prefix: "gen",
      ext: mimeToExt(imgMimeType),
      buffer,
      contentType: imgMimeType,
      uploadedPaths: ctx.turnState.uploadedStoragePaths,
    });

    const image: GeneratedChatImage = {
      url: signedUrl,
      storagePath,
      prompt: effectivePrompt,
      model: targetModel,
      aspectRatio,
      resolution: "1K",
      mimeType: imgMimeType,
      ...(dims ? { width: dims.width, height: dims.height } : {}),
    };

    ctx.turnState.generatedImages.push(image);
    emitEvent("meta", { type: "generatedImage", image });

    let inlineImages: ChatToolInlineImage[] | undefined;
    if (
      modelSupportsVision(ctx.chatModel) &&
      buffer.byteLength > 0 &&
      buffer.byteLength <= MAX_GENERATED_VISION_IMAGE_BYTES
    ) {
      const detectedMime = detectImageMimeFromBytes(new Uint8Array(buffer));
      if (isChatToolInlineImageMime(detectedMime)) {
        inlineImages = [
          {
            dataBase64: imgDataBase64,
            mimeType: detectedMime,
            model: targetModel,
            prompt: effectivePrompt,
            aspectRatio,
          },
        ];
      }
    }

    return {
      result: JSON.stringify({
        ok: true,
        model: targetModel,
        aspectRatio,
        prompt: effectivePrompt,
        note: inlineImages
          ? "Image generated and displayed directly in the chat UI. The generated image is attached for your visual inspection; do not include raw URLs or markdown image syntax in your reply."
          : "Image generated and displayed directly in the chat UI. Do not include raw URLs or markdown image syntax in your reply.",
      }),
      ...(inlineImages ? { inlineImages } : {}),
    };
  } catch (err: unknown) {
    const safeMsg = sanitizeToolError(err);
    toolLogger.error(
      { userId: ctx.userId, model: targetModel, err: safeMsg },
      "Chat generate_image tool failed"
    );
    return jsonToolError("IMAGE_GENERATION_FAILED", safeMsg);
  } finally {
    emitEvent("meta", { type: "imageGenStatus", status: "done" });
  }
}

export async function executeChatTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ChatToolContext,
  emitEvent: ChatToolEmitEvent,
  signal?: AbortSignal
): Promise<ChatToolExecutionResult> {
  if (name === CHAT_IMAGE_TOOL_NAME) {
    return executeGenerateImageTool(args, ctx, emitEvent, signal);
  }
  return executeFunction(name, args);
}
