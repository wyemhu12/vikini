// /lib/features/live/liveTokenService.server.ts
// Provisions short-lived Ephemeral Auth Tokens across Classic Bidi WS (dictation) and Live Interactions API (live_1 / live_duplex).

import crypto from "crypto";
import { AudioTranscriptionConfigMode, Modality, type GoogleGenAI } from "@google/genai";
import { createGenAIClient, GEMINI_API_VERSION } from "@/lib/core/genaiClient";
import { LIVE_MODEL_IDS } from "@/lib/utils/constants";
import { ServiceUnavailableError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import { redactApiSecrets } from "@/lib/core/byokHelpers";
import type { LiveSessionMode, LiveTokenResponseData } from "./liveTypes";

const tokenServiceLogger = logger.withContext("liveTokenService");
const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;
const GCM_HEX_RE = /^[0-9a-fA-F]+$/;

function getLazyEncryptionKey(): Buffer | null {
  const raw = (process.env.DATA_ENCRYPTION_KEY || "").trim();
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) return null;
  return Buffer.from(raw, "hex");
}

export function sealLiveAuthToken(rawToken: string): string | undefined {
  const trimmed = rawToken.trim();
  const key = getLazyEncryptionKey();
  if (!trimmed || !key) return undefined;
  const iv = crypto.randomBytes(GCM_IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: GCM_TAG_BYTES,
  });
  const encrypted = Buffer.concat([cipher.update(trimmed, "utf8"), cipher.final()]);
  return `${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${encrypted.toString("hex")}`;
}

export function unsealLiveAuthToken(sealed?: string): string | undefined {
  const trimmed = typeof sealed === "string" ? sealed.trim() : "";
  const key = getLazyEncryptionKey();
  if (!trimmed || !key) return undefined;
  const parts = trimmed.split(":");
  if (parts.length !== 3) return undefined;
  try {
    const [ivHex, tagHex, ctHex] = parts;
    if (
      !ivHex ||
      !tagHex ||
      !ctHex ||
      ivHex.length !== GCM_IV_BYTES * 2 ||
      tagHex.length !== GCM_TAG_BYTES * 2 ||
      ctHex.length % 2 !== 0 ||
      !GCM_HEX_RE.test(ivHex) ||
      !GCM_HEX_RE.test(tagHex) ||
      !GCM_HEX_RE.test(ctHex)
    ) {
      return undefined;
    }
    const iv = Buffer.from(ivHex, "hex");
    const tag = Buffer.from(tagHex, "hex");
    const ct = Buffer.from(ctHex, "hex");
    if (iv.length !== GCM_IV_BYTES || tag.length !== GCM_TAG_BYTES) return undefined;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: GCM_TAG_BYTES,
    });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  } catch {
    return undefined;
  }
}

export function redactLiveSecrets(message: string): string {
  return redactApiSecrets(message);
}

function getServerGeminiApiKey(): string {
  const key = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  if (!key) {
    throw new ServiceUnavailableError("AI service configuration is missing");
  }
  return key;
}

function createScopedLiveClient(byokKey?: string | null): GoogleGenAI {
  const trimmed = typeof byokKey === "string" ? byokKey.trim() : "";
  const key = trimmed.length > 0 ? trimmed : getServerGeminiApiKey();
  return createGenAIClient(key);
}

export interface ProvisionLiveTokenInput {
  sessionId: string;
  mode: LiveSessionMode;
  byokKey?: string | null;
  isByok: boolean;
  expiresAt: string;
  maxDurationSeconds: number;
  remainingSecondsToday: number | null;
  voiceName?: string;
  languageCode?: "vi-VN" | "en-US";
  thinkingLevel?: "minimal" | "low" | "medium";
  systemInstruction: string;
  videoAllowed: boolean;
  webSearchEnabled: boolean;
  ragToolEnabled: boolean;
  projectId: string | null;
}

export async function revokeInteractionAuthTokenBestEffort(
  interactionId: string,
  authToken: string,
  byokKey?: string | null
): Promise<void> {
  const trimmedId = interactionId.trim();
  const trimmedToken = authToken.trim();
  if (!trimmedId || !trimmedToken) return;

  try {
    const ai = createScopedLiveClient(byokKey);
    await ai.interactions.authTokens.delete(trimmedId, trimmedToken, {
      api_version: GEMINI_API_VERSION,
    });
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : "Unknown error";
    const safeMsg = redactLiveSecrets(rawMsg).split(trimmedToken).join("[REDACTED_TOKEN]");
    tokenServiceLogger.warn("Best-effort interaction auth token revoke failed:", safeMsg);
  }
}

export async function provisionLiveToken(
  input: ProvisionLiveTokenInput
): Promise<LiveTokenResponseData> {
  const ai = createScopedLiveClient(input.byokKey);

  try {
    if (input.mode === "dictation") {
      const dictationLanguageCodes =
        input.languageCode === "vi-VN" ? ["vi-VN", "en-US"] : undefined;
      const newSessionExpireTime = new Date(Date.now() + 60 * 1000).toISOString();
      const token = await ai.authTokens.create({
        config: {
          uses: 1,
          expireTime: input.expiresAt,
          newSessionExpireTime,
          liveConnectConstraints: {
            model: LIVE_MODEL_IDS.TRANSCRIBE_LIVE,
            config: {
              responseModalities: [Modality.TEXT],
              inputAudioTranscription: {
                mode: AudioTranscriptionConfigMode.SMART,
                ...(dictationLanguageCodes ? { languageCodes: dictationLanguageCodes } : {}),
              },
            },
          },
        },
      });

      const authToken = token?.name?.trim();
      if (!authToken) {
        throw new Error("Ephemeral token response missing token name");
      }

      return {
        sessionId: input.sessionId,
        mode: input.mode,
        model: LIVE_MODEL_IDS.TRANSCRIBE_LIVE,
        transportProtocol: "bidi_websocket",
        authToken,
        ...(dictationLanguageCodes ? { languageCodes: dictationLanguageCodes } : {}),
        expiresAt: input.expiresAt,
        maxDurationSeconds: input.maxDurationSeconds,
        remainingSecondsToday: input.remainingSecondsToday,
        isByok: input.isByok,
        capabilities: {
          videoAllowed: false,
          webSearchEnabled: false,
          ragToolEnabled: false,
          projectId: null,
        },
      };
    }

    const targetModel =
      input.mode === "live_duplex" ? LIVE_MODEL_IDS.LIVE_DUPLEX_1 : LIVE_MODEL_IDS.LIVE_1;

    const tools: Array<
      | { type: "google_search" }
      | {
          type: "function";
          name: string;
          description: string;
          parameters: Record<string, unknown>;
        }
    > = [];

    if (input.webSearchEnabled) {
      tools.push({ type: "google_search" });
    }
    if (input.ragToolEnabled) {
      tools.push({
        type: "function",
        name: "search_project_knowledge",
        description:
          "Search the user's Project Knowledge Base documents for relevant facts, policies, or details.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search query text" },
            limit: { type: "integer", description: "Maximum number of chunks (1 to 5)" },
          },
          required: ["query"],
        },
      });
    }

    const interaction = await ai.interactions.create({
      model: targetModel,
      store: false,
      system_instruction: input.systemInstruction,
      ...(tools.length > 0 ? { tools } : {}),
      generation_config: {
        thinking_level: input.thinkingLevel ?? "minimal",
        speech_config: [
          {
            voice: input.voiceName ?? "Aoede",
            language: input.languageCode ?? "vi-VN",
          },
        ],
      },
      api_version: GEMINI_API_VERSION,
    });

    const tokenRes = await ai.interactions.authTokens.create(interaction.id, {
      expire_time: input.expiresAt,
      api_version: GEMINI_API_VERSION,
    });

    const authToken = tokenRes?.auth_token?.trim();
    if (!authToken) {
      throw new Error("Interaction auth token missing auth_token");
    }

    return {
      sessionId: input.sessionId,
      mode: input.mode,
      model: targetModel,
      transportProtocol: "interactions_webrtc",
      authToken,
      interactionId: interaction.id,
      expiresAt: tokenRes.expires_at ?? input.expiresAt,
      maxDurationSeconds: input.maxDurationSeconds,
      remainingSecondsToday: input.remainingSecondsToday,
      isByok: input.isByok,
      capabilities: {
        videoAllowed: input.videoAllowed,
        webSearchEnabled: input.webSearchEnabled,
        ragToolEnabled: input.ragToolEnabled,
        projectId: input.projectId,
      },
    };
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : "Live token provisioning failed";
    const safeMsg = redactLiveSecrets(rawMsg);
    tokenServiceLogger.error("Live token provisioning failed:", safeMsg);
    throw new ServiceUnavailableError(
      process.env.NODE_ENV === "production" ? "Live voice service unavailable" : safeMsg
    );
  }
}
