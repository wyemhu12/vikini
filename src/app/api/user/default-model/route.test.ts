import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { MODEL_IDS } from "@/lib/utils/constants";
import { ForbiddenError, UnauthorizedError } from "@/lib/utils/errors";

const {
  mockRequireApprovedUser,
  mockConsumeRateLimit,
  mockAssertModelAllowedForUser,
  mockUpdate,
  mockEq,
  mockSelect,
  mockMaybeSingle,
} = vi.hoisted(() => ({
  mockRequireApprovedUser: vi.fn(),
  mockConsumeRateLimit: vi.fn(),
  mockAssertModelAllowedForUser: vi.fn(),
  mockUpdate: vi.fn(),
  mockEq: vi.fn(),
  mockSelect: vi.fn(),
  mockMaybeSingle: vi.fn(),
}));

vi.mock("@/lib/features/auth/requireApprovedUser", () => ({
  requireApprovedUser: mockRequireApprovedUser,
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: mockConsumeRateLimit,
}));

vi.mock("@/lib/core/limits", () => ({
  assertModelAllowedForUser: mockAssertModelAllowedForUser,
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: vi.fn(() => ({
      update: mockUpdate,
    })),
  }),
}));

import { PATCH } from "./route";

function makeRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost:3000/api/user/default-model", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("PATCH /api/user/default-model (TC-DM-02, WP-03, NP-02..NP-05)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireApprovedUser.mockResolvedValue({ userId: "pro@example.com" });
    mockConsumeRateLimit.mockResolvedValue({ allowed: true });
    mockAssertModelAllowedForUser.mockResolvedValue(undefined);
    mockMaybeSingle.mockResolvedValue({
      data: { default_model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED },
      error: null,
    });
    mockSelect.mockReturnValue({ maybeSingle: mockMaybeSingle });
    mockEq.mockReturnValue({ select: mockSelect });
    mockUpdate.mockReturnValue({ eq: mockEq });
  });

  it("WP-03: persists an allowed selectable model and returns 200", async () => {
    const res = await PATCH(
      makeRequest({ default_model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { default_model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED },
    });
    expect(mockAssertModelAllowedForUser).toHaveBeenCalledWith(
      "pro@example.com",
      MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED
    );
    expect(mockUpdate).toHaveBeenCalledWith({
      default_model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
    });
    expect(mockEq).toHaveBeenCalledWith("email", "pro@example.com");
  });

  it("allows clearing default_model to null without calling assertModelAllowedForUser", async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { default_model: null }, error: null });

    const res = await PATCH(makeRequest({ default_model: null }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ success: true, data: { default_model: null } });
    expect(mockAssertModelAllowedForUser).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({ default_model: null });
  });

  it("NP-02: rejects virtual studio IDs with 400 and never calls DB update", async () => {
    for (const virtualId of [MODEL_IDS.IMAGE_STUDIO, MODEL_IDS.NOVELCRAFTER]) {
      const res = await PATCH(makeRequest({ default_model: virtualId }));
      expect(res.status).toBe(400);
      expect(mockUpdate).not.toHaveBeenCalled();
    }
  });

  it("NP-03: rejects legacy aliases and unknown models with 400", async () => {
    for (const invalidId of ["deepseek/deepseek-v4-pro", "nonexistent-model", ""]) {
      const res = await PATCH(makeRequest({ default_model: invalidId }));
      expect(res.status).toBe(400);
      expect(mockUpdate).not.toHaveBeenCalled();
    }
  });

  it("NP-04: returns 403 when user rank forbids the requested model", async () => {
    mockAssertModelAllowedForUser.mockRejectedValueOnce(new ForbiddenError("Model not allowed"));

    const res = await PATCH(makeRequest({ default_model: MODEL_IDS.KIMI_K31_PRO_UNCENSORED }));
    expect(res.status).toBe(403);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("NP-05: ignores forged email fields in body and always updates authenticated userId", async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { default_model: MODEL_IDS.GROQ_GPT_OSS_120B },
      error: null,
    });

    const res = await PATCH(
      makeRequest({
        email: "victim@example.com",
        default_model: MODEL_IDS.GROQ_GPT_OSS_120B,
      })
    );

    expect(res.status).toBe(200);
    expect(mockEq).toHaveBeenCalledWith("email", "pro@example.com");
    expect(mockEq).not.toHaveBeenCalledWith("email", "victim@example.com");
  });

  it("returns 401 when unauthenticated, 429 when rate-limited, 400 on invalid JSON, and 503 on DB error", async () => {
    mockRequireApprovedUser.mockRejectedValueOnce(new UnauthorizedError());
    expect((await PATCH(makeRequest({ default_model: null }))).status).toBe(401);

    mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 });
    expect((await PATCH(makeRequest({ default_model: null }))).status).toBe(429);

    expect((await PATCH(makeRequest("{invalid-json"))).status).toBe(400);

    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: { message: "DB down" } });
    expect((await PATCH(makeRequest({ default_model: null }))).status).toBe(503);
  });
});
