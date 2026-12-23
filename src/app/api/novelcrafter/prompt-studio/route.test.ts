import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  requireApprovedUserMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
  getSettingsMock: vi.fn(),
  saveSettingsMock: vi.fn(),
}));

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: hoisted.requireApprovedUserMock,
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: hoisted.consumeRateLimitMock,
}));

vi.mock("@/lib/features/novelcrafter/promptStudioPersistence.server", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/lib/features/novelcrafter/promptStudioPersistence.server")
    >();
  return {
    ...actual,
    getPromptStudioSettings: hoisted.getSettingsMock,
    savePromptStudioSettings: hoisted.saveSettingsMock,
  };
});

import { StalePromptStudioConflictError } from "@/lib/features/novelcrafter/promptStudioPersistence.server";
import { createDefaultPromptStudioSettings } from "@/lib/features/novelcrafter/promptStudioSettings";
import { AccessPendingError, UnauthorizedError } from "@/lib/utils/errors";
import { GET, maxDuration, PUT } from "./route";

describe("/api/novelcrafter/prompt-studio (Phase 8B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.requireApprovedUserMock.mockResolvedValue({ userId: "writer@vikini.net" });
    hoisted.consumeRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    hoisted.getSettingsMock.mockResolvedValue({
      exists: false,
      ownerHash: "0123456789abcdef",
      settings: createDefaultPromptStudioSettings(),
      version: 0,
      updatedAt: null,
    });
    hoisted.saveSettingsMock.mockResolvedValue({
      ownerHash: "0123456789abcdef",
      settings: createDefaultPromptStudioSettings(),
      version: 1,
      updatedAt: "2026-12-23T00:00:00Z",
    });
  });

  it("GET enforces auth, rate limit, maxDuration=30, and Cache-Control: no-store", async () => {
    expect(maxDuration).toBe(30);

    const okRes = await GET();
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    const okJson = await okRes.json();
    expect(okJson.data.ownerHash).toBe("0123456789abcdef");

    hoisted.requireApprovedUserMock.mockRejectedValueOnce(new UnauthorizedError());
    const res401 = await GET();
    expect(res401.status).toBe(401);
    expect(res401.headers.get("Cache-Control")).toBe("no-store");

    hoisted.requireApprovedUserMock.mockRejectedValueOnce(new AccessPendingError());
    const res403 = await GET();
    expect(res403.status).toBe(403);
    expect(res403.headers.get("Cache-Control")).toBe("no-store");

    hoisted.consumeRateLimitMock.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 10 });
    const res429 = await GET();
    expect(res429.status).toBe(429);
    expect(res429.headers.get("Cache-Control")).toBe("no-store");
  });

  it("PUT requires expectedVersion, enforces 512 KiB cap, and returns 409 metadata inside error object", async () => {
    // Missing expectedVersion -> 400
    const missingVerReq = new NextRequest("http://localhost/api/novelcrafter/prompt-studio", {
      method: "PUT",
      body: JSON.stringify({ settings: createDefaultPromptStudioSettings() }),
    });
    const res400 = await PUT(missingVerReq);
    expect(res400.status).toBe(400);
    expect(res400.headers.get("Cache-Control")).toBe("no-store");

    // > 512 KiB -> 413
    const hugeReq = new NextRequest("http://localhost/api/novelcrafter/prompt-studio", {
      method: "PUT",
      body: JSON.stringify({
        expectedVersion: 0,
        settings: { pad: "X".repeat(520 * 1024) },
      }),
    });
    const res413 = await PUT(hugeReq);
    expect(res413.status).toBe(413);
    expect(res413.headers.get("Cache-Control")).toBe("no-store");

    // 409 conflict puts serverSettings/serverVersion/updatedAt inside json.error
    const serverSettings = {
      ...createDefaultPromptStudioSettings(),
      showPromptInspector: true,
    };
    hoisted.saveSettingsMock.mockRejectedValueOnce(
      new StalePromptStudioConflictError(serverSettings, 5, "2026-12-23T05:00:00Z")
    );
    const conflictReq = new NextRequest("http://localhost/api/novelcrafter/prompt-studio", {
      method: "PUT",
      body: JSON.stringify({
        expectedVersion: 2,
        settings: createDefaultPromptStudioSettings(),
      }),
    });
    const res409 = await PUT(conflictReq);
    expect(res409.status).toBe(409);
    expect(res409.headers.get("Cache-Control")).toBe("no-store");
    const json = await res409.json();
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("STALE_PROMPT_STUDIO_SETTINGS");
    expect(json.error.serverVersion).toBe(5);
    expect(json.error.serverSettings.showPromptInspector).toBe(true);
    expect(json.error.updatedAt).toBe("2026-12-23T05:00:00Z");

    // 200 happy PUT
    const okReq = new NextRequest("http://localhost/api/novelcrafter/prompt-studio", {
      method: "PUT",
      body: JSON.stringify({
        expectedVersion: 0,
        settings: createDefaultPromptStudioSettings(),
      }),
    });
    const res200 = await PUT(okReq);
    expect(res200.status).toBe(200);
    expect(res200.headers.get("Cache-Control")).toBe("no-store");
  });
});
