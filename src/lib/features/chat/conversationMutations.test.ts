import { beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseError, ForbiddenError } from "@/lib/utils/errors";
import { CONVERSATION_DEFAULTS } from "@/lib/utils/constants";

const {
  fromMock,
  invalidateMock,
  assertModelAllowedMock,
  decryptTextMock,
  getConversationSafeMock,
  assertGemAccessibleMock,
  assertPersonaAccessibleMock,
  assertProjectOwnedMock,
} = vi.hoisted(() => ({
  fromMock: vi.fn(),
  invalidateMock: vi.fn(),
  assertModelAllowedMock: vi.fn(),
  decryptTextMock: vi.fn((v: string) => v),
  getConversationSafeMock: vi.fn(),
  assertGemAccessibleMock: vi.fn(),
  assertPersonaAccessibleMock: vi.fn(),
  assertProjectOwnedMock: vi.fn(),
}));

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({ from: fromMock }),
}));
vi.mock("@/lib/core/cache", () => ({
  invalidateConversationsCache: invalidateMock,
}));
vi.mock("@/lib/core/limits", () => ({
  assertModelAllowedForUser: assertModelAllowedMock,
}));
vi.mock("@/lib/core/encryption", () => ({
  decryptText: decryptTextMock,
}));
vi.mock("./conversationQueries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./conversationQueries")>();
  return {
    ...actual,
    getConversationSafe: getConversationSafeMock,
    assertGemAccessible: assertGemAccessibleMock,
    assertPersonaAccessible: assertPersonaAccessibleMock,
    assertProjectOwned: assertProjectOwnedMock,
  };
});

import {
  renameConversation,
  saveConversation,
  setConversationAutoTitle,
  touchConversationAfterCompareCommit,
  updateConversation,
  updateConversationTitle,
} from "./conversationMutations";

describe("conversationMutations (TC-W3-02)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateMock.mockResolvedValue(undefined);
    assertModelAllowedMock.mockResolvedValue(undefined);
    assertGemAccessibleMock.mockResolvedValue(undefined);
    assertPersonaAccessibleMock.mockResolvedValue(undefined);
    assertProjectOwnedMock.mockResolvedValue(undefined);
  });

  it("deduplicates concurrent default-titled saves and clears pendingCreates in finally on error", async () => {
    let rejectFirst!: (err: Error) => void;
    const insertSingle1 = vi.fn(
      () =>
        new Promise<{ data: unknown; error: { message: string } | null }>((_, reject) => {
          rejectFirst = reject;
        })
    );
    const insertSingle2 = vi.fn().mockResolvedValue({
      data: { id: "c-2", user_id: "u1", title: CONVERSATION_DEFAULTS.TITLE },
      error: null,
    });

    fromMock
      .mockReturnValueOnce({ insert: () => ({ select: () => ({ single: insertSingle1 }) }) })
      .mockReturnValueOnce({ insert: () => ({ select: () => ({ single: insertSingle2 }) }) });

    const p1 = saveConversation("u1", {});
    const p2 = saveConversation("u1", {});
    expect(insertSingle1).toHaveBeenCalledTimes(1);

    rejectFirst(new Error("boom"));
    await expect(p1).rejects.toThrow("boom");
    await expect(p2).rejects.toThrow("boom");

    const after = await saveConversation("u1", {});
    expect(after?.id).toBe("c-2");
    expect(invalidateMock).toHaveBeenCalledWith("u1");
  });

  it("falls back to camelCase insert and throws DatabaseError when both insert attempts fail", async () => {
    fromMock
      .mockReturnValueOnce({
        insert: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({ data: null, error: { message: "s1" } }),
          }),
        }),
      })
      .mockReturnValueOnce({
        insert: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({
              data: { id: "c-camel", userId: "u1", title: "Custom" },
              error: null,
            }),
          }),
        }),
      });

    const created = await saveConversation("u1", { title: "Custom" });
    expect(created?.id).toBe("c-camel");

    fromMock
      .mockReturnValueOnce({
        insert: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({ data: null, error: { message: "s1" } }),
          }),
        }),
      })
      .mockReturnValueOnce({
        insert: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({ data: null, error: { message: "s2" } }),
          }),
        }),
      });

    await expect(saveConversation("u1", { title: "Custom 2" })).rejects.toBeInstanceOf(
      DatabaseError
    );
  });

  it("short-circuits empty updateConversation patches and blocks forbidden users before DB write", async () => {
    const current = {
      id: "c-1",
      userId: "u1",
      title: "Old",
      createdAt: null,
      updatedAt: null,
      lastMessagePreview: null,
      gemId: null,
      model: "openai/gpt-oss-120b",
      projectId: null,
      gem: null,
      persona: null,
    };
    getConversationSafeMock.mockResolvedValueOnce(current);
    const same = await updateConversation("u1", "c-1", {});
    expect(same).toBe(current);
    expect(fromMock).not.toHaveBeenCalled();
    expect(invalidateMock).not.toHaveBeenCalled();

    getConversationSafeMock.mockResolvedValueOnce({ ...current, userId: "other" });
    await expect(updateConversation("u1", "c-1", { title: "Hack" })).rejects.toBeInstanceOf(
      ForbiddenError
    );
  });

  it("routes renameConversation aliases and tolerates errors in touchConversationAfterCompareCommit", async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: { id: "c-1", user_id: "u1", title: "Renamed" },
      error: null,
    });
    getConversationSafeMock.mockResolvedValue({
      id: "c-1",
      userId: "u1",
      title: "Old",
    });
    fromMock.mockReturnValue({
      update: () => ({ eq: () => ({ select: () => ({ single: singleMock }) }) }),
    });

    expect((await renameConversation("u1", "c-1", "Renamed"))?.title).toBe("Renamed");
    expect((await updateConversationTitle("u1", "c-1", "Renamed"))?.title).toBe("Renamed");
    expect((await setConversationAutoTitle("u1", "c-1", "Renamed"))?.title).toBe("Renamed");

    fromMock
      .mockReturnValueOnce({
        update: () => ({
          eq: () => ({ eq: vi.fn().mockResolvedValue({ error: { message: "warn" } }) }),
        }),
      })
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({ maybeSingle: vi.fn().mockRejectedValue(new Error("r")) }),
              }),
            }),
          }),
        }),
      });

    await expect(
      touchConversationAfterCompareCommit("u1", "c-1", "Winner output")
    ).resolves.toBeUndefined();
    expect(invalidateMock).toHaveBeenCalledWith("u1");
  });
});
