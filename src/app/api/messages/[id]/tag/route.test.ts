import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { error } from "@/lib/utils/apiResponse";

const mockRequireUser = vi.fn();
const mockConsumeRateLimit = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/app/api/conversations/auth", () => ({
  requireUser: (req: NextRequest) => mockRequireUser(req),
}));

vi.mock("@/lib/core/rateLimit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({ from: mockFrom }),
}));

import { PATCH } from "./route";

const MSG_ID = "msg-1";
const OWNER = "owner@example.com";

function makeReq(rawBody: string) {
  return new NextRequest(`http://localhost/api/messages/${MSG_ID}/tag`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: rawBody,
  });
}

describe("PATCH /api/messages/[id]/tag (D1-F01 / D1-F03 / D1-F04)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireUser.mockResolvedValue({ ok: true, userId: OWNER, session: {} });
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 60 });
  });

  it("returns 403 from requireUser without touching DB", async () => {
    mockRequireUser.mockResolvedValueOnce({
      ok: false,
      response: error("Access pending", 403, "ACCESS_PENDING"),
    });
    const res = await PATCH(makeReq('{"tags":["a"]}'), {
      params: Promise.resolve({ id: MSG_ID }),
    });
    expect(res.status).toBe(403);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("returns 429 with Retry-After when rate limited without touching DB", async () => {
    mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });
    const res = await PATCH(makeReq('{"tags":["a"]}'), {
      params: Promise.resolve({ id: MSG_ID }),
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("42");
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("returns 400 VALIDATION_ERROR on malformed JSON and 413 PAYLOAD_TOO_LARGE on oversized body", async () => {
    const res400 = await PATCH(makeReq("{bad"), { params: Promise.resolve({ id: MSG_ID }) });
    expect(res400.status).toBe(400);

    const oversized = JSON.stringify({ tags: ["x".repeat(20 * 1024)] });
    const res413 = await PATCH(makeReq(oversized), { params: Promise.resolve({ id: MSG_ID }) });
    expect(res413.status).toBe(413);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("updates cleaned tags for owned message", async () => {
    mockFrom
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            single: vi.fn().mockResolvedValue({
              data: { id: MSG_ID, conversation_id: "c1", meta: {} },
              error: null,
            }),
          }),
        }),
      })
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            single: vi.fn().mockResolvedValue({ data: { user_id: OWNER }, error: null }),
          }),
        }),
      })
      .mockReturnValueOnce({
        update: () => ({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      });

    const res = await PATCH(makeReq(JSON.stringify({ tags: [" Work ", "Important"] })), {
      params: Promise.resolve({ id: MSG_ID }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data?: { tags?: string[] } };
    expect(json.data?.tags).toEqual(["work", "important"]);
  });
});
