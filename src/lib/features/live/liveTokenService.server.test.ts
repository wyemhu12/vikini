import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { AudioTranscriptionConfigMode, Modality } from "@google/genai";
import {
  provisionLiveToken,
  redactLiveSecrets,
  revokeInteractionAuthTokenBestEffort,
  sealLiveAuthToken,
  unsealLiveAuthToken,
} from "./liveTokenService.server";
import { ServiceUnavailableError } from "@/lib/utils/errors";

const authTokensCreateMock = vi.fn();
const interactionsCreateMock = vi.fn();
const interactionsAuthTokensCreateMock = vi.fn();
const interactionsAuthTokensDeleteMock = vi.fn();
const loggerWarnMock = vi.fn();
const createGenAIClientMock = vi.fn((_apiKey?: string) => ({
  authTokens: { create: authTokensCreateMock },
  interactions: {
    create: interactionsCreateMock,
    authTokens: {
      create: interactionsAuthTokensCreateMock,
      delete: interactionsAuthTokensDeleteMock,
    },
  },
}));

vi.mock("@/lib/core/genaiClient", () => ({
  GEMINI_API_VERSION: "v1beta",
  createGenAIClient: (key: string) => createGenAIClientMock(key),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      warn: (...args: unknown[]) => loggerWarnMock(...args),
      error: vi.fn(),
      info: vi.fn(),
    }),
  },
}));

describe("liveTokenService.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "AIzaServerMasterKeyShouldNeverLeak";
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("TC-TOK-01: provisions classic Bidi WS token for Smart Dictation using gemini-transcribe-live-1 and languageCodes", async () => {
    authTokensCreateMock.mockResolvedValue({ name: "auth_tokens/ephemeral-dictation-1" });

    const viRes = await provisionLiveToken({
      sessionId: "sess-1",
      mode: "dictation",
      languageCode: "vi-VN",
      isByok: false,
      expiresAt: "2026-12-17T12:10:00Z",
      maxDurationSeconds: 600,
      remainingSecondsToday: 600,
      systemInstruction: "",
      videoAllowed: false,
      webSearchEnabled: false,
      ragToolEnabled: false,
      projectId: null,
    });

    expect(createGenAIClientMock).toHaveBeenCalledWith("AIzaServerMasterKeyShouldNeverLeak");
    expect(authTokensCreateMock).toHaveBeenCalledWith({
      config: expect.objectContaining({
        uses: 1,
        expireTime: "2026-12-17T12:10:00Z",
        liveConnectConstraints: {
          model: "gemini-transcribe-live-1",
          config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: {
              mode: AudioTranscriptionConfigMode.SMART,
              languageCodes: ["vi-VN", "en-US"],
            },
          },
        },
      }),
    });
    expect(viRes.transportProtocol).toBe("bidi_websocket");
    expect(viRes.authToken).toBe("auth_tokens/ephemeral-dictation-1");
    expect(viRes.languageCodes).toEqual(["vi-VN", "en-US"]);

    authTokensCreateMock.mockClear();
    const enRes = await provisionLiveToken({
      sessionId: "sess-1-en",
      mode: "dictation",
      languageCode: "en-US",
      isByok: false,
      expiresAt: "2026-12-17T12:10:00Z",
      maxDurationSeconds: 600,
      remainingSecondsToday: 600,
      systemInstruction: "",
      videoAllowed: false,
      webSearchEnabled: false,
      ragToolEnabled: false,
      projectId: null,
    });
    expect(authTokensCreateMock).toHaveBeenCalledWith({
      config: expect.objectContaining({
        liveConnectConstraints: {
          model: "gemini-transcribe-live-1",
          config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: {
              mode: AudioTranscriptionConfigMode.SMART,
            },
          },
        },
      }),
    });
    expect(enRes.languageCodes).toBeUndefined();
  });

  it("TC-TOK-02: provisions Live Interactions API token for gemini-live-duplex-1 without proactivity", async () => {
    interactionsCreateMock.mockResolvedValue({ id: "int-123" });
    interactionsAuthTokensCreateMock.mockResolvedValue({
      auth_token: "ephemeral-int-tok",
      expires_at: "2026-12-17T12:05:00Z",
    });

    const res = await provisionLiveToken({
      sessionId: "sess-2",
      mode: "live_duplex",
      byokKey: "AIzaUserByokKey1234567890",
      isByok: true,
      expiresAt: "2026-12-17T12:05:00Z",
      maxDurationSeconds: 1800,
      remainingSecondsToday: null,
      voiceName: "Kore",
      languageCode: "en-US",
      thinkingLevel: "low",
      systemInstruction: "Speak concisely",
      videoAllowed: true,
      webSearchEnabled: true,
      ragToolEnabled: true,
      projectId: "proj-1",
    });

    expect(createGenAIClientMock).toHaveBeenCalledWith("AIzaUserByokKey1234567890");
    const createArgs = interactionsCreateMock.mock.calls[0][0] as Record<string, unknown>;
    expect(createArgs.model).toBe("gemini-live-duplex-1");
    expect(createArgs.store).toBe(false);
    expect("proactivity" in createArgs).toBe(false);
    expect(createArgs.generation_config).toEqual({
      thinking_level: "low",
      speech_config: [{ voice: "Kore", language: "en-US" }],
    });
    expect(res.interactionId).toBe("int-123");
    expect(res.transportProtocol).toBe("interactions_webrtc");
  });

  it("NP-08: redacts API keys and ephemeral tokens from SDK errors", async () => {
    expect(
      redactLiveSecrets("Error with key=AIzaSyFakeByokKey123456 and auth_tokens/secret-tok-999")
    ).toBe("Error with key=[REDACTED_API_KEY] and auth_tokens/[REDACTED]");

    interactionsCreateMock.mockRejectedValue(
      new Error("Upstream failure for AIzaSyFakeByokKey123456 token auth_tokens/secret-tok-999")
    );

    try {
      await provisionLiveToken({
        sessionId: "sess-3",
        mode: "live_1",
        byokKey: "AIzaSyFakeByokKey123456",
        isByok: true,
        expiresAt: "2026-12-17T12:05:00Z",
        maxDurationSeconds: 1800,
        remainingSecondsToday: null,
        systemInstruction: "hi",
        videoAllowed: true,
        webSearchEnabled: false,
        ragToolEnabled: false,
        projectId: null,
      });
      expect.unreachable("Should throw ServiceUnavailableError");
    } catch (err) {
      expect(err).toBeInstanceOf(ServiceUnavailableError);
      expect((err as Error).message).not.toContain("AIzaSyFakeByokKey123456");
      expect((err as Error).message).not.toContain("secret-tok-999");
    }
  });

  it("TC-REM-M04 & NP-M04-1: seals/unseals auth tokens safely, skips empty revoke, and redacts raw token errors", async () => {
    delete process.env.DATA_ENCRYPTION_KEY;
    expect(sealLiveAuthToken("tok-secret-123")).toBeUndefined();
    expect(unsealLiveAuthToken("a:b:c")).toBeUndefined();

    process.env.DATA_ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const sealed = sealLiveAuthToken("tok-secret-123");
    expect(sealed).toBeDefined();
    expect(sealed).not.toContain("tok-secret-123");
    expect(sealed?.split(":")).toHaveLength(3);
    expect(unsealLiveAuthToken(sealed)).toBe("tok-secret-123");

    await revokeInteractionAuthTokenBestEffort("int-1", "");
    await revokeInteractionAuthTokenBestEffort("   ", "tok-secret-123");
    expect(interactionsAuthTokensDeleteMock).not.toHaveBeenCalled();

    interactionsAuthTokensDeleteMock.mockRejectedValueOnce(
      new Error("Delete rejected for tok-secret-123 with key AIzaSyFakeKey999999")
    );
    await revokeInteractionAuthTokenBestEffort("int-1", "tok-secret-123", null);
    expect(interactionsAuthTokensDeleteMock).toHaveBeenCalledWith("int-1", "tok-secret-123", {
      api_version: "v1beta",
    });
    expect(loggerWarnMock).toHaveBeenCalledTimes(1);
    const loggedMsg = String(loggerWarnMock.mock.calls[0][1]);
    expect(loggedMsg).not.toContain("tok-secret-123");
    expect(loggedMsg).not.toContain("AIzaSyFakeKey999999");
  });

  it("NP-M04-2: rejects truncated/tampered GCM auth tags, tampered IV/ciphertext, non-hex suffixes, malformed segments, and wrong keys", () => {
    const keyA = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const keyB = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
    process.env.DATA_ENCRYPTION_KEY = keyA;

    const sealed = sealLiveAuthToken("tok-gcm-strict-123");
    expect(sealed).toBeDefined();
    const [ivHex, tagHex, ctHex] = (sealed ?? "").split(":");
    expect(ivHex.length).toBe(24);
    expect(tagHex.length).toBe(32);
    expect(ctHex.length % 2).toBe(0);
    expect(unsealLiveAuthToken(sealed)).toBe("tok-gcm-strict-123");

    const flipFirstHex = (hex: string): string =>
      (hex[0]?.toLowerCase() === "a" ? "b" : "a") + hex.slice(1);

    // Truncated auth tags (8 bytes / 12 bytes)
    expect(unsealLiveAuthToken(`${ivHex}:${tagHex.slice(0, 16)}:${ctHex}`)).toBeUndefined();
    expect(unsealLiveAuthToken(`${ivHex}:${tagHex.slice(0, 24)}:${ctHex}`)).toBeUndefined();

    // Deterministically tampered tag, IV, and ciphertext (0% collision flake)
    expect(unsealLiveAuthToken(`${ivHex}:${flipFirstHex(tagHex)}:${ctHex}`)).toBeUndefined();
    expect(unsealLiveAuthToken(`${flipFirstHex(ivHex)}:${tagHex}:${ctHex}`)).toBeUndefined();
    expect(unsealLiveAuthToken(`${ivHex}:${tagHex}:${flipFirstHex(ctHex)}`)).toBeUndefined();

    // Trailing non-hex malleability & empty / odd-length ciphertext
    expect(unsealLiveAuthToken(`${ivHex}zzzz:${tagHex}:${ctHex}`)).toBeUndefined();
    expect(unsealLiveAuthToken(`${ivHex}:${tagHex}zzzz:${ctHex}`)).toBeUndefined();
    expect(unsealLiveAuthToken(`${ivHex}:${tagHex}:${ctHex}zzzz`)).toBeUndefined();
    expect(unsealLiveAuthToken(`${ivHex}:${tagHex}:`)).toBeUndefined();
    expect(unsealLiveAuthToken(`${ivHex}:${tagHex}:abc`)).toBeUndefined();

    // Wrong segment count
    expect(unsealLiveAuthToken(`${ivHex}:${tagHex}`)).toBeUndefined();
    expect(unsealLiveAuthToken(`${ivHex}:${tagHex}:${ctHex}:extra`)).toBeUndefined();

    // Wrong decryption key
    process.env.DATA_ENCRYPTION_KEY = keyB;
    expect(unsealLiveAuthToken(sealed)).toBeUndefined();
  });
});
