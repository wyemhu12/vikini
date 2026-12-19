import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import {
  AccessPendingError,
  AppError,
  ForbiddenError,
  UnauthorizedError,
} from "@/lib/utils/errors";

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: vi.fn(),
}));

vi.mock("@/lib/core/limits", async () => {
  const actual = await vi.importActual<typeof import("@/lib/core/limits")>("@/lib/core/limits");
  return {
    ...actual,
    getUserLimits: vi.fn(),
  };
});

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: vi.fn(),
  rateLimitHeaders: vi.fn(() => ({})),
}));

vi.mock("@/lib/features/byok/byokVault.server", () => ({
  resolveUserByokKey: vi.fn(),
}));

vi.mock("@/lib/features/live/liveSessionLock.server", () => ({
  getActiveLiveSession: vi.fn(),
  reconcilePendingLiveSession: vi.fn(),
  acquireLiveSession: vi.fn(),
  updateLiveSessionMetadata: vi.fn(),
  releaseLiveSessionIfMatches: vi.fn(),
}));

vi.mock("@/lib/features/live/liveQuota.server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/features/live/liveQuota.server")>(
    "@/lib/features/live/liveQuota.server"
  );
  return {
    ...actual,
    getDailyLiveUsage: vi.fn(),
  };
});

vi.mock("@/lib/features/live/livePromptBuilder.server", () => ({
  buildLiveSystemInstruction: vi.fn(),
}));

vi.mock("@/lib/features/live/liveTokenService.server", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/features/live/liveTokenService.server")
  >("@/lib/features/live/liveTokenService.server");
  return {
    ...actual,
    provisionLiveToken: vi.fn(),
    revokeInteractionAuthTokenBestEffort: vi.fn(),
    sealLiveAuthToken: vi.fn((tok: string) => `sealed:${tok}`),
    unsealLiveAuthToken: vi.fn((sealed?: string) =>
      sealed?.startsWith("sealed:") ? sealed.slice(7) : undefined
    ),
  };
});

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }),
  },
}));

import { requireApprovedUser } from "@/lib/features/auth/requireApprovedUser";
import { getUserLimits } from "@/lib/core/limits";
import { consumeRateLimit } from "@/lib/core/rateLimit";
import {
  acquireLiveSession,
  getActiveLiveSession,
  reconcilePendingLiveSession,
  releaseLiveSessionIfMatches,
  updateLiveSessionMetadata,
} from "@/lib/features/live/liveSessionLock.server";
import { getDailyLiveUsage } from "@/lib/features/live/liveQuota.server";
import { buildLiveSystemInstruction } from "@/lib/features/live/livePromptBuilder.server";
import { resolveUserByokKey } from "@/lib/features/byok/byokVault.server";
import {
  provisionLiveToken,
  revokeInteractionAuthTokenBestEffort,
} from "@/lib/features/live/liveTokenService.server";

function makeReq(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(new URL("/api/live/token", "http://localhost:3000"), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/live/token", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireApprovedUser).mockResolvedValue({ userId: "u@test.com", rank: "basic" });
    vi.mocked(resolveUserByokKey).mockResolvedValue(null);
    vi.mocked(consumeRateLimit).mockResolvedValue({
      allowed: true,
      limit: 10,
      remaining: 9,
      resetInMs: 60000,
      retryAfterSeconds: 1,
      backend: "memory",
    });
    vi.mocked(getActiveLiveSession).mockResolvedValue(null);
    vi.mocked(acquireLiveSession).mockResolvedValue(true);
    vi.mocked(updateLiveSessionMetadata).mockResolvedValue(true);
    vi.mocked(releaseLiveSessionIfMatches).mockResolvedValue(true);
    vi.mocked(reconcilePendingLiveSession).mockResolvedValue({
      status: "missing",
      claimedSeconds: 0,
      mode: null,
      utcDate: null,
      isByok: false,
    });
    vi.mocked(getUserLimits).mockResolvedValue({
      userId: "u@test.com",
      email: "u@test.com",
      rank: "basic",
      daily_message_limit: 100,
      max_file_size_mb: 10,
      daily_dictation_minutes: 10,
      daily_live_1_minutes: 5,
      daily_live_duplex_minutes: 0,
      features: { web_search: true, unlimited_gems: true, live_voice: true, live_video: false },
      allowed_models: [],
    });
    vi.mocked(getDailyLiveUsage).mockResolvedValue({
      utcDate: "2026-12-17",
      dictationSeconds: 0,
      live1Seconds: 0,
      liveDuplexSeconds: 0,
    });
    vi.mocked(buildLiveSystemInstruction).mockResolvedValue({
      systemInstruction: "Voice prompt",
      projectId: null,
      effectiveGemId: null,
      effectivePersonaId: null,
    });
  });

  it("NP-02: blocks unauthenticated (401) and not_whitelisted (403) even with BYOK header", async () => {
    vi.mocked(requireApprovedUser).mockRejectedValueOnce(new UnauthorizedError());
    expect((await POST(makeReq({ mode: "dictation" }))).status).toBe(401);

    vi.mocked(requireApprovedUser).mockRejectedValueOnce(new AccessPendingError());
    expect(
      (await POST(makeReq({ mode: "live_1" }, { "x-api-key": "AIzaBypassAttempt123456" }))).status
    ).toBe(403);
  });

  it("TC-TOK-05: checks active lock FIRST and returns 409 without calling reconcilePendingLiveSession", async () => {
    vi.mocked(getActiveLiveSession).mockResolvedValueOnce({
      sessionId: "existing-1",
      mode: "live_1",
      startedAtMs: Date.now(),
    });

    const res = await POST(makeReq({ mode: "live_1", forceTakeover: false }));
    expect(res.status).toBe(409);
    expect(reconcilePendingLiveSession).not.toHaveBeenCalled();
  });

  it("NP-01 & TC-TOK-03: blocks basic non-BYOK from live_duplex/video even when forged x-api-key header is sent", async () => {
    const res = await POST(
      makeReq({ mode: "live_duplex" }, { "x-api-key": "AIzaSyForgedClientHeaderKey123456" })
    );
    expect(res.status).toBe(403);
    expect(acquireLiveSession).not.toHaveBeenCalled();
    expect(provisionLiveToken).not.toHaveBeenCalled();
  });

  it("TC-TOK-04 & NP-08: unlocks via server vault BYOK, rolls back lock on SDK failure, and redacts leaked secrets", async () => {
    vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaSyFakeByokKey123456");
    vi.mocked(provisionLiveToken).mockRejectedValueOnce(
      new AppError("Failed with AIzaSyFakeByokKey123456 and auth_tokens/secret-tok-999", 503)
    );

    const res = await POST(makeReq({ mode: "live_duplex", enableVideo: true }));
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error.message).not.toContain("AIzaSyFakeByokKey123456");
    expect(json.error.message).not.toContain("secret-tok-999");
    expect(consumeRateLimit).toHaveBeenCalledWith("live-token:u@test.com", {
      limit: 10,
      windowSeconds: 60,
    });
    expect(reconcilePendingLiveSession).toHaveBeenCalledTimes(1);
    expect(releaseLiveSessionIfMatches).toHaveBeenCalledWith("u@test.com", expect.any(String));
  });

  it("NP-B02-2 & NP-B02-4: blocks unauthorized takeover upfront and handles active_conflict on orphan reconcile", async () => {
    const resLocked = await POST(makeReq({ mode: "live_duplex", forceTakeover: true }));
    expect(resLocked.status).toBe(403);
    expect(reconcilePendingLiveSession).not.toHaveBeenCalled();

    vi.mocked(reconcilePendingLiveSession).mockResolvedValueOnce({
      status: "active_conflict",
      claimedSeconds: 0,
      mode: null,
      utcDate: null,
      isByok: false,
    });
    const conflictRes = await POST(makeReq({ mode: "live_1", forceTakeover: false }));
    expect(conflictRes.status).toBe(409);
    expect(acquireLiveSession).not.toHaveBeenCalled();
  });

  it("TC-REM-M04 & NP-M04-1: revokes previous session using previousClaim.isByok and cleans orphan token on metadata loss", async () => {
    vi.mocked(reconcilePendingLiveSession).mockResolvedValueOnce({
      status: "ok",
      claimedSeconds: 10,
      mode: "live_1",
      utcDate: "2026-12-18",
      isByok: false,
      interactionId: "int-prev",
      encryptedAuthToken: "sealed:prev-raw-token",
    });
    vi.mocked(provisionLiveToken).mockResolvedValueOnce({
      sessionId: "s-new",
      mode: "live_duplex",
      model: "gemini-live-duplex-1",
      transportProtocol: "interactions_webrtc",
      authToken: "new-raw-token",
      interactionId: "int-new",
      expiresAt: "2026-12-18T12:05:00Z",
      maxDurationSeconds: 1800,
      remainingSecondsToday: null,
      isByok: true,
      capabilities: {
        videoAllowed: true,
        webSearchEnabled: true,
        ragToolEnabled: false,
        projectId: null,
      },
    });
    vi.mocked(updateLiveSessionMetadata).mockResolvedValueOnce(false);
    vi.mocked(resolveUserByokKey).mockResolvedValueOnce("AIzaNewByokKey123456");

    const res = await POST(makeReq({ mode: "live_duplex", forceTakeover: true }));
    expect(res.status).toBe(409);
    // Revoke previous server-key session with null (not new BYOK key), even when existingActive was null
    expect(revokeInteractionAuthTokenBestEffort).toHaveBeenCalledWith(
      "int-prev",
      "prev-raw-token",
      null
    );
    // Revoke orphan newly-minted token when updateLiveSessionMetadata lost race
    expect(revokeInteractionAuthTokenBestEffort).toHaveBeenCalledWith(
      "int-new",
      "new-raw-token",
      "AIzaNewByokKey123456"
    );

    // NP-M04-1: previous BYOK session taken over by non-BYOK request skips revoke safely
    vi.mocked(revokeInteractionAuthTokenBestEffort).mockClear();
    vi.mocked(reconcilePendingLiveSession).mockResolvedValueOnce({
      status: "ok",
      claimedSeconds: 10,
      mode: "live_1",
      utcDate: "2026-12-18",
      isByok: true,
      interactionId: "int-prev-byok",
      encryptedAuthToken: "sealed:prev-byok-token",
    });
    vi.mocked(provisionLiveToken).mockResolvedValueOnce({
      sessionId: "s-ok",
      mode: "live_1",
      model: "gemini-live-1",
      transportProtocol: "interactions_webrtc",
      authToken: "tok-ok",
      interactionId: "int-ok",
      expiresAt: "2026-12-18T12:05:00Z",
      maxDurationSeconds: 300,
      remainingSecondsToday: 300,
      isByok: false,
      capabilities: {
        videoAllowed: false,
        webSearchEnabled: true,
        ragToolEnabled: false,
        projectId: null,
      },
    });
    const okTakeover = await POST(makeReq({ mode: "live_1", forceTakeover: true }));
    expect(okTakeover.status).toBe(200);
    expect(revokeInteractionAuthTokenBestEffort).not.toHaveBeenCalled();
  });

  it("TC-TOK-06: passes gemId & personaId when conversationId is null and rejects forbidden IDOR", async () => {
    vi.mocked(provisionLiveToken).mockResolvedValueOnce({
      sessionId: "s-1",
      mode: "live_1",
      model: "gemini-live-1",
      transportProtocol: "interactions_webrtc",
      authToken: "tok-1",
      interactionId: "int-1",
      expiresAt: "2026-12-17T12:05:00Z",
      maxDurationSeconds: 300,
      remainingSecondsToday: 300,
      isByok: false,
      capabilities: {
        videoAllowed: false,
        webSearchEnabled: true,
        ragToolEnabled: false,
        projectId: null,
      },
    });

    const gemId = "11111111-1111-4111-8111-111111111111";
    const res = await POST(makeReq({ mode: "live_1", conversationId: null, gemId }));
    expect(res.status).toBe(200);
    expect(buildLiveSystemInstruction).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: null, gemId })
    );

    vi.mocked(buildLiveSystemInstruction).mockRejectedValueOnce(new ForbiddenError("Forbidden"));
    const idorRes = await POST(makeReq({ mode: "live_1", gemId }));
    expect(idorRes.status).toBe(403);
  });
});
