import { beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseError, ForbiddenError, NotFoundError } from "@/lib/utils/errors";
import { CONVERSATION_DEFAULTS } from "@/lib/utils/constants";
import { DEFAULT_MODEL } from "@/lib/core/modelRegistry";

const { fromMock, getCachedMock, setCachedMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  getCachedMock: vi.fn(),
  setCachedMock: vi.fn(),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({ from: fromMock }),
}));

vi.mock("@/lib/core/cache", () => ({
  getCachedConversations: getCachedMock,
  setCachedConversations: setCachedMock,
}));

import {
  assertConversationOwner,
  assertGemAccessible,
  assertPersonaAccessible,
  assertProjectOwned,
  getConversation,
  getConversationSafe,
  getUserConversations,
  getUserConversationsPaginated,
  mapConversationRow,
} from "./conversationQueries";

describe("conversationQueries (TC-W3-01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCachedMock.mockResolvedValue(null);
    setCachedMock.mockResolvedValue(undefined);
  });

  it("maps snake_case and camelCase rows and returns null for null input", () => {
    expect(mapConversationRow(null)).toBeNull();
    const mapped = mapConversationRow({
      id: "c-1",
      userId: "u@example.com",
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-02T00:00:00Z",
      lastMessagePreview: "Hi",
      gemId: "g-1",
      personaId: "p-1",
      projectId: "pr-1",
      gems: { name: "G", icon: "sparkles", color: "#fff" },
      personas: { name: "P", icon: null, color: null },
    });
    expect(mapped).toMatchObject({
      id: "c-1",
      userId: "u@example.com",
      title: CONVERSATION_DEFAULTS.TITLE,
      model: DEFAULT_MODEL,
      lastMessagePreview: "Hi",
      gemId: "g-1",
      personaId: "p-1",
      projectId: "pr-1",
    });
  });

  it("falls back to non-join query in getConversationSafe and throws DatabaseError when both fail", async () => {
    const maybeSingleJoin = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: "join err" } });
    const maybeSinglePlain = vi.fn().mockResolvedValue({
      data: { id: "c-1", user_id: "u@example.com", title: "Saved" },
      error: null,
    });

    fromMock
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ maybeSingle: maybeSingleJoin }) }) })
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ maybeSingle: maybeSinglePlain }) }) });

    const conv = await getConversation("c-1");
    expect(conv?.title).toBe("Saved");

    fromMock
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: "e1" } }),
          }),
        }),
      })
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: "e2" } }),
          }),
        }),
      });

    await expect(getConversationSafe("c-2")).rejects.toBeInstanceOf(DatabaseError);
  });

  it("serves cached conversations on hit and clamps pagination on miss", async () => {
    const cached = [{ id: "cached-1" }];
    getCachedMock.mockResolvedValueOnce(cached);
    await expect(getUserConversations("u@example.com")).resolves.toBe(cached);
    expect(fromMock).not.toHaveBeenCalled();

    const rangeMock = vi.fn().mockResolvedValue({
      data: [{ id: "c-1", user_id: "u@example.com", title: "T" }],
      count: 10,
      error: null,
    });
    fromMock.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          order: () => ({ range: rangeMock }),
        }),
      }),
    });

    const page = await getUserConversationsPaginated("u@example.com", { limit: 999, offset: -5 });
    expect(rangeMock).toHaveBeenCalledWith(0, 199);
    expect(page.limit).toBe(200);
    expect(page.offset).toBe(0);
    expect(page.hasMore).toBe(true);
  });

  it("enforces ownership and premade access guards across conversation, gem, persona, and project", async () => {
    const fakeSupabase = {
      from: fromMock,
    } as unknown as Parameters<typeof assertGemAccessible>[0];

    fromMock.mockReturnValueOnce({
      select: () => ({
        eq: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: { message: "nf" } }) }),
      }),
    });
    await expect(assertConversationOwner("c-1", "u1")).rejects.toBeInstanceOf(NotFoundError);

    fromMock.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          single: vi.fn().mockResolvedValue({ data: { id: "c-1", user_id: "other" }, error: null }),
        }),
      }),
    });
    await expect(assertConversationOwner("c-1", "u1")).rejects.toBeInstanceOf(ForbiddenError);

    fromMock.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data: { id: "g-1", user_id: "other", is_premade: true },
            error: null,
          }),
        }),
      }),
    });
    await expect(assertGemAccessible(fakeSupabase, "u1", "g-1")).resolves.toBeUndefined();

    fromMock.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data: { id: "p-1", user_id: "other", is_premade: false },
            error: null,
          }),
        }),
      }),
    });
    await expect(assertPersonaAccessible(fakeSupabase, "u1", "p-1")).rejects.toBeInstanceOf(
      ForbiddenError
    );

    fromMock.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: { id: "pr-1", user_id: "other" }, error: null }),
        }),
      }),
    });
    await expect(assertProjectOwned(fakeSupabase, "u1", "pr-1")).rejects.toBeInstanceOf(
      ForbiddenError
    );
  });
});
