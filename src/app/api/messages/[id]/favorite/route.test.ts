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

function makeReq() {
  return new NextRequest(`http://localhost/api/messages/${MSG_ID}/favorite`, { method: "PATCH" });
}

describe("PATCH /api/messages/[id]/favorite (D1-F01 / D1-F03)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireUser.mockResolvedValue({ ok: true, userId: OWNER, session: {} });
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 60 });
  });

  it("returns 401/403 from requireUser without touching DB", async () => {
    mockRequireUser.mockResolvedValueOnce({
      ok: false,
      response: error("Access pending", 403, "ACCESS_PENDING"),
    });
    const res = await PATCH(makeReq(), { params: Promise.resolve({ id: MSG_ID }) });
    expect(res.status).toBe(403);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("returns 429 with Retry-After when rate limited without touching DB", async () => {
    mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });
    const res = await PATCH(makeReq(), { params: Promise.resolve({ id: MSG_ID }) });
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("42");
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("toggles is_favorite for owned message", async () => {
    mockFrom
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            single: vi.fn().mockResolvedValue({
              data: { id: MSG_ID, conversation_id: "c1", meta: { is_favorite: false } },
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

    const res = await PATCH(makeReq(), { params: Promise.resolve({ id: MSG_ID }) });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data?: { isFavorite?: boolean } };
    expect(json.data?.isFavorite).toBe(true);
    expect(mockConsumeRateLimit).toHaveBeenCalledWith(`messages-meta:${OWNER}`, {
      limit: 60,
      windowSeconds: 60,
    });
  });
});
