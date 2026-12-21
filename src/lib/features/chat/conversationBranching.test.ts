import { beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseError, ForbiddenError, NotFoundError } from "@/lib/utils/errors";

const { fromMock, invalidateMock, decryptTextMock, getConversationSafeMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  invalidateMock: vi.fn(),
  decryptTextMock: vi.fn((v: string) => v),
  getConversationSafeMock: vi.fn(),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({ from: fromMock }),
}));
vi.mock("@/lib/core/cache", () => ({
  invalidateConversationsCache: invalidateMock,
}));
vi.mock("@/lib/core/encryption", () => ({
  decryptText: decryptTextMock,
}));
vi.mock("./conversationQueries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./conversationQueries")>();
  return {
    ...actual,
    getConversationSafe: getConversationSafeMock,
  };
});

import { branchConversation } from "./conversationBranching";

const SOURCE_CONVO = {
  id: "conv-src",
  userId: "u1",
  title: "Source",
  createdAt: null,
  updatedAt: null,
  lastMessagePreview: "prev",
  gemId: "g-1",
  personaId: "p-1",
  model: "openai/gpt-oss-120b",
  projectId: "pr-1",
  gem: null,
  persona: null,
};

describe("conversationBranching (TC-W3-03)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateMock.mockResolvedValue(undefined);
    decryptTextMock.mockImplementation((v: string) => v);
  });

  it("throws NotFoundError and ForbiddenError before branching invalid conversations or messages", async () => {
    getConversationSafeMock.mockResolvedValueOnce(null);
    await expect(branchConversation("u1", "missing", "m-1")).rejects.toBeInstanceOf(NotFoundError);

    getConversationSafeMock.mockResolvedValueOnce({ ...SOURCE_CONVO, userId: "other" });
    await expect(branchConversation("u1", "conv-src", "m-1")).rejects.toBeInstanceOf(
      ForbiddenError
    );

    getConversationSafeMock.mockResolvedValueOnce(SOURCE_CONVO);
    fromMock.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      }),
    });
    await expect(branchConversation("u1", "conv-src", "missing-msg")).rejects.toBeInstanceOf(
      NotFoundError
    );
  });

  it("branches from an assistant message, marks older messages isContextOnly, and survives decrypt/cache errors", async () => {
    getConversationSafeMock.mockResolvedValueOnce(SOURCE_CONVO);
    decryptTextMock.mockImplementation(() => {
      throw new Error("decrypt fail");
    });
    invalidateMock.mockRejectedValueOnce(new Error("redis down"));

    const insertedBatches: Array<Array<Record<string, unknown>>> = [];
    fromMock
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: "m-a2",
                  role: "assistant",
                  content: "ans2",
                  meta: null,
                  created_at: "2026-12-01T00:02:00Z",
                },
                error: null,
              }),
            }),
          }),
        }),
      })
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            eq: () => ({
              lte: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: "m-u2", role: "user", created_at: "2026-12-01T00:01:30Z" },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }),
        }),
      })
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            lte: () => ({
              order: () => ({
                limit: vi.fn().mockResolvedValue({
                  data: [
                    {
                      role: "assistant",
                      content: "ans2",
                      meta: null,
                      created_at: "2026-12-01T00:02:00Z",
                    },
                    {
                      role: "user",
                      content: "q2",
                      meta: null,
                      created_at: "2026-12-01T00:01:30Z",
                    },
                    {
                      role: "user",
                      content: "q1",
                      meta: { note: "old" },
                      created_at: "2026-12-01T00:01:00Z",
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        }),
      })
      .mockReturnValueOnce({
        insert: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({
              data: { id: "conv-new", user_id: "u1", title: "[Nhánh] Source" },
              error: null,
            }),
          }),
        }),
      })
      .mockReturnValueOnce({
        insert: vi.fn((batch: Array<Record<string, unknown>>) => {
          insertedBatches.push(batch);
          return Promise.resolve({ error: null });
        }),
      });

    const branched = await branchConversation("u1", "conv-src", "m-a2");
    expect(branched.id).toBe("conv-new");
    expect(branched.title).toBe("[Nhánh] Source");
    expect(insertedBatches).toHaveLength(1);
    expect(insertedBatches[0][0]?.meta).toEqual({ note: "old", isContextOnly: true });
    expect(insertedBatches[0][1]?.meta).toEqual({});
    expect(insertedBatches[0][2]?.meta).toEqual({});
  });

  it("throws DatabaseError when message fetch fails", async () => {
    getConversationSafeMock.mockResolvedValueOnce(SOURCE_CONVO);
    fromMock
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: "m-u1",
                  role: "user",
                  content: "hi",
                  meta: null,
                  created_at: "2026-12-01T00:01:00Z",
                },
                error: null,
              }),
            }),
          }),
        }),
      })
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            gt: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
          }),
        }),
      })
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            lte: () => ({
              order: () => ({
                limit: vi.fn().mockResolvedValue({ data: null, error: { message: "db fail" } }),
              }),
            }),
          }),
        }),
      });

    await expect(branchConversation("u1", "conv-src", "m-u1")).rejects.toBeInstanceOf(
      DatabaseError
    );
  });
});
