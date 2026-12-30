// Test file for conversations.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  mapConversationRow,
  DEFAULT_MODEL,
  assertConversationOwner,
  updateConversation,
  branchConversation,
  setConversationModel,
  setConversationGem,
  setConversationPersona,
  setConversationProject,
  saveConversation,
  deleteConversation,
  touchConversationAfterCompareCommit,
} from "./conversations";
import { invalidateConversationsCache } from "@/lib/core/cache";
import { NotFoundError, ForbiddenError, DatabaseError } from "@/lib/utils/errors";

const mockSingle = vi.fn();
const mockEq = vi.fn();
const mockSelect = vi.fn();
const mockUpdate = vi.fn();
const mockInsert = vi.fn();
const mockDelete = vi.fn();
const mockStorageFrom = vi.fn();
const mockStorageRemove = vi.fn().mockResolvedValue({ data: [], error: null });
const mockFrom = vi.fn();
const mockAssertModelAllowedForUser = vi.fn();

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: mockFrom,
    storage: {
      from: (bucket: string) => {
        mockStorageFrom(bucket);
        return { remove: mockStorageRemove };
      },
    },
  }),
}));

vi.mock("@/lib/features/files/fileService.server", () => ({
  deleteFilesByConversation: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/core/limits", () => ({
  assertModelAllowedForUser: (...args: unknown[]) => mockAssertModelAllowedForUser(...args),
}));

vi.mock("@/lib/core/cache", () => ({
  getCachedConversations: vi.fn(),
  setCachedConversations: vi.fn(),
  invalidateConversationsCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/core/encryption", () => ({
  decryptText: (s: string) => s,
}));

describe("Conversations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStorageRemove.mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue({
      select: mockSelect,
      update: mockUpdate,
      insert: mockInsert,
      delete: mockDelete,
    });
    mockSelect.mockReturnValue({ eq: mockEq, single: mockSingle, maybeSingle: mockSingle });
    mockEq.mockReturnValue({ single: mockSingle, maybeSingle: mockSingle, select: mockSelect });
    mockUpdate.mockReturnValue({ eq: mockEq });
    mockInsert.mockReturnValue({ select: mockSelect });
    mockDelete.mockReturnValue({ eq: mockEq });
    mockAssertModelAllowedForUser.mockResolvedValue(undefined);
  });

  describe("mapConversationRow", () => {
    it("should map snake_case row correctly", () => {
      const row = {
        id: "123",
        user_id: "user@example.com",
        title: "Test Conversation",
        created_at: "2024-01-01T00:00:00Z",
        updated_at: "2024-01-02T00:00:00Z",
        last_message_preview: "Hello world",
        gem_id: "gem-123",
        model: "gemini-pro",
      };

      const result = mapConversationRow(row);

      expect(result).not.toBeNull();
      expect(result?.id).toBe("123");
      expect(result?.userId).toBe("user@example.com");
      expect(result?.title).toBe("Test Conversation");
      expect(result?.createdAt).toBe("2024-01-01T00:00:00Z");
      expect(result?.updatedAt).toBe("2024-01-02T00:00:00Z");
      expect(result?.lastMessagePreview).toBe("Hello world");
      expect(result?.gemId).toBe("gem-123");
      // Model should be coerced to a valid model (gemini-pro -> DEFAULT_MODEL via fallback)
      expect(result?.model).toBe(DEFAULT_MODEL);
    });

    it("should map camelCase row correctly", () => {
      const row = {
        id: "456",
        userId: "user2@example.com",
        title: "Another Test",
        createdAt: "2024-01-01T00:00:00Z",
        updatedAt: "2024-01-02T00:00:00Z",
        lastMessagePreview: "Test message",
        gemId: null,
        model: "gemini-1.5-pro",
      };

      const result = mapConversationRow(row);

      expect(result).not.toBeNull();
      expect(result?.userId).toBe("user2@example.com");
      expect(result?.title).toBe("Another Test");
      expect(result?.gemId).toBeNull();
      // Model should be coerced to a valid model (gemini-1.5-pro -> DEFAULT_MODEL via alias)
      expect(result?.model).toBe(DEFAULT_MODEL);
    });

    it("should return null for null input", () => {
      expect(mapConversationRow(null)).toBeNull();
    });

    it("should use default title when title is missing", () => {
      const row = {
        id: "789",
        user_id: "user@example.com",
      };

      const result = mapConversationRow(row);

      expect(result).not.toBeNull();
      expect(result?.title).toBe("New Chat"); // CONVERSATION_DEFAULTS.TITLE
    });

    it("should use default model when model is missing", () => {
      const row = {
        id: "999",
        user_id: "user@example.com",
        title: "Test",
      };

      const result = mapConversationRow(row);

      expect(result).not.toBeNull();
      expect(result?.model).toBe(DEFAULT_MODEL);
    });

    it("should handle gem relationship correctly", () => {
      const row = {
        id: "111",
        user_id: "user@example.com",
        title: "Test",
        gems: {
          name: "Test Gem",
          icon: "",
          color: "#FF0000",
        },
      };

      const result = mapConversationRow(row);

      expect(result).not.toBeNull();
      expect(result?.gem).toEqual({
        name: "Test Gem",
        icon: "",
        color: "#FF0000",
      });
    });

    it("should handle missing gem relationship", () => {
      const row = {
        id: "222",
        user_id: "user@example.com",
        title: "Test",
      };

      const result = mapConversationRow(row);

      expect(result).not.toBeNull();
      expect(result?.gem).toBeNull();
    });

    it("should map parent_conversation_id and forked_from_message_id correctly", () => {
      const row = {
        id: "branch-1",
        user_id: "user@example.com",
        title: "[Nhánh] Test",
        parent_conversation_id: "parent-convo-123",
        forked_from_message_id: "msg-456",
      };

      const result = mapConversationRow(row);

      expect(result).not.toBeNull();
      expect(result?.parentConversationId).toBe("parent-convo-123");
      expect(result?.forkedFromMessageId).toBe("msg-456");
    });
  });

  describe("assertConversationOwner (SEC-01 / M-15, m-24, m-30)", () => {
    it("resolves successfully when conversation belongs to user", async () => {
      mockSingle.mockResolvedValue({
        data: { id: "conv-1", user_id: "user-123" },
        error: null,
      });

      await expect(assertConversationOwner("conv-1", "user-123")).resolves.toBeUndefined();
      expect(mockFrom).toHaveBeenCalledWith("conversations");
      expect(mockSelect).toHaveBeenCalledWith("id, user_id");
      expect(mockEq).toHaveBeenCalledWith("id", "conv-1");
    });

    it("throws NotFoundError when conversation does not exist", async () => {
      mockSingle.mockResolvedValue({
        data: null,
        error: { message: "Row not found" },
      });

      await expect(assertConversationOwner("non-existent", "user-123")).rejects.toThrow(
        NotFoundError
      );
    });

    it("throws ForbiddenError when conversation belongs to someone else (TC-MSG-01A)", async () => {
      mockSingle.mockResolvedValue({
        data: { id: "conv-1", user_id: "other-user" },
        error: null,
      });

      await expect(assertConversationOwner("conv-1", "user-123")).rejects.toThrow(ForbiddenError);
    });
  });

  describe("setConversationModel", () => {
    it("allows updating model to gemini-4-argon when assertModelAllowedForUser resolves", async () => {
      mockSingle
        .mockResolvedValueOnce({
          data: { id: "conv-1", user_id: "user-123", title: "Chat", model: "gemini-2.5-flash" },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: "conv-1", user_id: "user-123", title: "Chat", model: "gemini-4-neon" },
          error: null,
        });

      const updated = await setConversationModel("user-123", "conv-1", "gemini-4-neon");
      expect(mockAssertModelAllowedForUser).toHaveBeenCalledWith("user-123", "gemini-4-neon");
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ model: "gemini-4-neon" }));
      expect(updated?.model).toBe("gemini-4-neon");
    });

    it("throws ForbiddenError and does not update DB when assertModelAllowedForUser rejects", async () => {
      mockSingle.mockResolvedValueOnce({
        data: { id: "conv-1", user_id: "user-123", title: "Chat", model: "gemini-2.5-flash" },
        error: null,
      });
      mockAssertModelAllowedForUser.mockRejectedValueOnce(
        new ForbiddenError('Model "gemini-4-neon" is not allowed for rank "basic"')
      );

      await expect(setConversationModel("user-123", "conv-1", "gemini-4-neon")).rejects.toThrow(
        ForbiddenError
      );
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  describe("Cross-tenant IDOR guards (TC-W1-01)", () => {
    it("setConversationGem rejects foreign private gem with ForbiddenError and does not update", async () => {
      mockSingle
        .mockResolvedValueOnce({
          data: { id: "conv-1", user_id: "attacker@example.com", title: "Chat" },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: "gem-victim", user_id: "victim@example.com", is_premade: false },
          error: null,
        });

      await expect(
        setConversationGem("attacker@example.com", "conv-1", "gem-victim")
      ).rejects.toThrow(ForbiddenError);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it("setConversationGem rejects non-existent gem with NotFoundError", async () => {
      mockSingle
        .mockResolvedValueOnce({
          data: { id: "conv-1", user_id: "attacker@example.com", title: "Chat" },
          error: null,
        })
        .mockResolvedValueOnce({ data: null, error: null });

      await expect(
        setConversationGem("attacker@example.com", "conv-1", "gem-missing")
      ).rejects.toThrow(NotFoundError);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it("setConversationGem allows premade gem", async () => {
      mockSingle
        .mockResolvedValueOnce({
          data: { id: "conv-1", user_id: "user@example.com", title: "Chat" },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: "gem-premade", user_id: "admin@example.com", is_premade: true },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: "conv-1", user_id: "user@example.com", title: "Chat", gem_id: "gem-premade" },
          error: null,
        });

      const updated = await setConversationGem("user@example.com", "conv-1", "gem-premade");
      expect(updated?.gemId).toBe("gem-premade");
      expect(mockUpdate).toHaveBeenCalled();
    });

    it("setConversationPersona rejects foreign private persona with ForbiddenError and does not update", async () => {
      mockSingle
        .mockResolvedValueOnce({
          data: { id: "conv-1", user_id: "attacker@example.com", title: "Chat" },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: "persona-victim", user_id: "victim@example.com", is_premade: false },
          error: null,
        });

      await expect(
        setConversationPersona("attacker@example.com", "conv-1", "persona-victim")
      ).rejects.toThrow(ForbiddenError);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it("setConversationProject rejects foreign project with ForbiddenError and does not update", async () => {
      mockSingle
        .mockResolvedValueOnce({
          data: { id: "conv-1", user_id: "attacker@example.com", title: "Chat" },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: "proj-victim", user_id: "victim@example.com" },
          error: null,
        });

      await expect(
        setConversationProject("attacker@example.com", "conv-1", "proj-victim")
      ).rejects.toThrow(ForbiddenError);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it("saveConversation rejects foreign projectId with ForbiddenError and does not insert", async () => {
      mockSingle.mockResolvedValueOnce({
        data: { id: "proj-victim", user_id: "victim@example.com" },
        error: null,
      });

      await expect(
        saveConversation("attacker@example.com", {
          title: "Custom Title",
          projectId: "proj-victim",
        })
      ).rejects.toThrow(ForbiddenError);
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it("saveConversation rejects foreign private gemId with ForbiddenError and does not insert", async () => {
      mockSingle.mockResolvedValueOnce({
        data: { id: "gem-victim", user_id: "victim@example.com", is_premade: false },
        error: null,
      });

      await expect(
        saveConversation("attacker@example.com", {
          title: "Custom Title",
          gemId: "gem-victim",
        })
      ).rejects.toThrow(ForbiddenError);
      expect(mockInsert).not.toHaveBeenCalled();
    });
  });

  describe("updateConversation & bounded branchConversation (TC-W2A-17)", () => {
    it("batches title, gemId, model, projectId, personaId into 1 UPDATE and 1 cache invalidation", async () => {
      mockSingle
        .mockResolvedValueOnce({
          data: { id: "conv-1", user_id: "user@example.com", title: "Old" },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: "gem-1", user_id: "user@example.com", is_premade: false },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: "persona-1", user_id: "user@example.com", is_premade: false },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: "proj-1", user_id: "user@example.com" },
          error: null,
        })
        .mockResolvedValueOnce({
          data: {
            id: "conv-1",
            user_id: "user@example.com",
            title: "Renamed",
            gem_id: "gem-1",
            persona_id: "persona-1",
            project_id: "proj-1",
            model: "gemini-4-neon",
          },
          error: null,
        });

      const res = await updateConversation("user@example.com", "conv-1", {
        title: "Renamed",
        gemId: "gem-1",
        personaId: "persona-1",
        projectId: "proj-1",
        model: "gemini-4-neon",
      });

      expect(mockUpdate).toHaveBeenCalledTimes(1);
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Renamed",
          gem_id: "gem-1",
          persona_id: "persona-1",
          project_id: "proj-1",
          model: "gemini-4-neon",
        })
      );
      expect(invalidateConversationsCache).toHaveBeenCalledTimes(1);
      expect(res?.personaId).toBe("persona-1");
    });

    it("returns current conversation with 0 DB updates on empty patch and rejects foreign gemId with 0 DB updates", async () => {
      mockSingle.mockResolvedValueOnce({
        data: { id: "conv-1", user_id: "user@example.com", title: "Unchanged" },
        error: null,
      });

      const noop = await updateConversation("user@example.com", "conv-1", {});
      expect(noop?.title).toBe("Unchanged");
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(invalidateConversationsCache).not.toHaveBeenCalled();

      mockSingle
        .mockResolvedValueOnce({
          data: { id: "conv-1", user_id: "attacker@example.com", title: "Mine" },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: "gem-victim", user_id: "victim@example.com", is_premade: false },
          error: null,
        });

      await expect(
        updateConversation("attacker@example.com", "conv-1", {
          title: "ShouldNotWrite",
          gemId: "gem-victim",
        })
      ).rejects.toThrow(ForbiddenError);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it("bounds branchConversation source messages to 500 DESC (reversed) and inserts cloned rows in batches of 100", async () => {
      const limitSpy = vi.fn();
      const orderSpy = vi.fn();
      const insertBatches: unknown[][] = [];

      // 250 source messages returned in descending order
      const descMessages = Array.from({ length: 250 }, (_, i) => ({
        role: i % 2 === 0 ? "assistant" : "user",
        content: `enc-${249 - i}`,
        meta: {},
        created_at: `2026-11-21T00:${String(Math.floor((249 - i) / 60)).padStart(2, "0")}:${String((249 - i) % 60).padStart(2, "0")}Z`,
      }));

      let msgSelectCall = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          const convoResult = {
            data: {
              id: "conv-src",
              user_id: "user@example.com",
              title: "Source",
              model: DEFAULT_MODEL,
              persona_id: "persona-src-1",
            },
            error: null,
          };
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue(convoResult),
                maybeSingle: vi.fn().mockResolvedValue(convoResult),
              }),
            }),
            insert: vi.fn().mockImplementation((payload: Record<string, unknown>) => {
              mockInsert(payload);
              return {
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: "conv-branch",
                      user_id: "user@example.com",
                      title: "[Nhánh] Source",
                      persona_id: payload.persona_id ?? null,
                    },
                    error: null,
                  }),
                }),
              };
            }),
          };
        }
        if (table === "messages") {
          return {
            select: vi.fn().mockImplementation(() => {
              msgSelectCall += 1;
              if (msgSelectCall === 1) {
                // target message lookup
                return {
                  eq: vi.fn().mockReturnValue({
                    eq: vi.fn().mockReturnValue({
                      maybeSingle: vi.fn().mockResolvedValue({
                        data: {
                          id: "msg-target",
                          role: "assistant",
                          content: "ans",
                          meta: {},
                          created_at: descMessages[0].created_at,
                        },
                        error: null,
                      }),
                    }),
                  }),
                };
              }
              if (msgSelectCall === 2) {
                // preceding user message lookup
                return {
                  eq: vi.fn().mockReturnValue({
                    eq: vi.fn().mockReturnValue({
                      lte: vi.fn().mockReturnValue({
                        order: vi.fn().mockReturnValue({
                          limit: vi.fn().mockReturnValue({
                            maybeSingle: vi.fn().mockResolvedValue({
                              data: {
                                id: "msg-user",
                                role: "user",
                                created_at: descMessages[1].created_at,
                              },
                              error: null,
                            }),
                          }),
                        }),
                      }),
                    }),
                  }),
                };
              }
              // source messages bounded fetch
              return {
                eq: vi.fn().mockReturnValue({
                  lte: vi.fn().mockReturnValue({
                    order: (...oArgs: unknown[]) => {
                      orderSpy(...oArgs);
                      return {
                        limit: (n: number) => {
                          limitSpy(n);
                          return Promise.resolve({ data: descMessages, error: null });
                        },
                      };
                    },
                  }),
                }),
              };
            }),
            insert: vi.fn().mockImplementation(async (batch: unknown[]) => {
              insertBatches.push(batch);
              return { error: null };
            }),
          };
        }
        return {};
      });

      const descSnapshot = descMessages.map((m) => m.content);
      const branched = await branchConversation("user@example.com", "conv-src", "msg-target");
      expect(branched.id).toBe("conv-branch");
      expect(branched.personaId).toBe("persona-src-1");
      expect(descMessages.map((m) => m.content)).toEqual(descSnapshot);
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({ persona_id: "persona-src-1" })
      );
      expect(orderSpy).toHaveBeenCalledWith("created_at", { ascending: false });
      expect(limitSpy).toHaveBeenCalledWith(500);
      expect(insertBatches.map((b) => b.length)).toEqual([100, 100, 50]);
    });
  });

  describe("deleteConversation DB-first multi-asset cleanup (TC-NB3-14, TC-A1-12, NP-06)", () => {
    it("cleans multi-asset paths from messages.meta after DB deletion and skips storage when DB delete fails", async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "conv-1", user_id: "user@example.com", title: "Studio" },
                  error: null,
                }),
                single: vi.fn().mockResolvedValue({
                  data: { id: "conv-1", user_id: "user@example.com", title: "Studio" },
                  error: null,
                }),
              }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: { message: "delete failed" } }),
            }),
          };
        }
        if (table === "messages") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [
                  {
                    meta: {
                      attachment: { storagePath: "user@example.com/conv-1/gen-1.png" },
                      svgAsset: { storagePath: "user@example.com/conv-1/svg-1.svg" },
                    },
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        return {};
      });

      await expect(deleteConversation("user@example.com", "conv-1")).rejects.toThrow(DatabaseError);
      expect(mockStorageRemove).not.toHaveBeenCalled();

      // Now succeed DB delete -> scan surviving refs across paginated pages -> remove unreferenced paths
      const rangeSpy = vi.fn();
      let msgSelectCall = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "conv-1", user_id: "user@example.com", title: "Studio" },
                  error: null,
                }),
              }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        if (table === "messages") {
          return {
            select: vi.fn().mockImplementation(() => {
              msgSelectCall += 1;
              if (msgSelectCall === 1) {
                return {
                  eq: vi.fn().mockResolvedValue({
                    data: [
                      {
                        meta: {
                          attachment: { storagePath: "user@example.com/conv-1/gen-1.png" },
                          svgAsset: { storagePath: "user@example.com/conv-1/svg-1.svg" },
                        },
                      },
                    ],
                    error: null,
                  }),
                };
              }
              return {
                eq: vi.fn().mockReturnValue({
                  not: vi.fn().mockReturnValue({
                    or: vi.fn().mockReturnValue({
                      order: vi.fn().mockReturnValue({
                        range: rangeSpy.mockResolvedValue({ data: [], error: null }),
                      }),
                    }),
                  }),
                }),
              };
            }),
          };
        }
        return {};
      });

      await deleteConversation("user@example.com", "conv-1");
      expect(rangeSpy).toHaveBeenCalledWith(0, 999);
      expect(mockStorageFrom).toHaveBeenCalledWith("attachments");
      expect(mockStorageRemove).toHaveBeenCalledWith([
        "user@example.com/conv-1/gen-1.png",
        "user@example.com/conv-1/svg-1.svg",
      ]);
    });

    it("TC-A1-12: paginates page 2 to preserve shared branched image and fails safe on query error or MAX_PAGES cap", async () => {
      const rangeSpy = vi.fn();
      const page1Rows = Array.from({ length: 1000 }, () => ({ meta: {} }));

      const setupMock = (scanRangeImpl: (from: number, to: number) => unknown) => {
        let msgSelectCall = 0;
        mockFrom.mockImplementation((table: string) => {
          if (table === "conversations") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: "conv-1", user_id: "user@example.com", title: "Studio" },
                    error: null,
                  }),
                }),
              }),
              delete: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null }),
              }),
            };
          }
          if (table === "messages") {
            return {
              select: vi.fn().mockImplementation(() => {
                msgSelectCall += 1;
                if (msgSelectCall === 1) {
                  return {
                    eq: vi.fn().mockResolvedValue({
                      data: [
                        {
                          meta: {
                            attachment: { storagePath: "user@example.com/conv-1/unique.png" },
                            svgAsset: { storagePath: "user@example.com/conv-1/shared.svg" },
                          },
                        },
                      ],
                      error: null,
                    }),
                  };
                }
                return {
                  eq: vi.fn().mockReturnValue({
                    not: vi.fn().mockReturnValue({
                      or: vi.fn().mockReturnValue({
                        order: vi.fn().mockReturnValue({
                          range: (from: number, to: number) => {
                            rangeSpy(from, to);
                            return Promise.resolve(scanRangeImpl(from, to));
                          },
                        }),
                      }),
                    }),
                  }),
                };
              }),
            };
          }
          return {};
        });
      };

      // Case 1: shared.svg referenced on page 2 -> only unique.png is removed
      setupMock((from) =>
        from === 0
          ? { data: page1Rows, error: null }
          : {
              data: [{ meta: { svgAsset: { storagePath: "user@example.com/conv-1/shared.svg" } } }],
              error: null,
            }
      );
      await deleteConversation("user@example.com", "conv-1");
      expect(rangeSpy).toHaveBeenCalledWith(1000, 1999);
      expect(mockStorageRemove).toHaveBeenCalledWith(["user@example.com/conv-1/unique.png"]);

      // Case 2: query error on scan -> fail-safe skips storage removal completely
      mockStorageRemove.mockClear();
      setupMock(() => ({ data: null, error: { message: "timeout" } }));
      await deleteConversation("user@example.com", "conv-1");
      expect(mockStorageRemove).not.toHaveBeenCalled();

      // Case 3: MAX_PAGES hit (still 1000 rows on page 19) -> fail-safe skips storage removal
      mockStorageRemove.mockClear();
      setupMock(() => ({ data: page1Rows, error: null }));
      await deleteConversation("user@example.com", "conv-1");
      expect(mockStorageRemove).not.toHaveBeenCalled();
    });

    it("schedules storage cleanup via scheduleStorageCleanup AFTER invalidating cache and returns before storage runs", async () => {
      const order: string[] = [];
      let scheduledTask: (() => Promise<void>) | undefined;
      vi.mocked(invalidateConversationsCache).mockImplementationOnce(async () => {
        order.push("invalidateCache");
      });

      let msgSelectCall = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "conv-1", user_id: "user@example.com", title: "Studio" },
                  error: null,
                }),
              }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockImplementation(async () => {
                order.push("db.delete");
                return { error: null };
              }),
            }),
          };
        }
        if (table === "messages") {
          return {
            select: vi.fn().mockImplementation(() => {
              msgSelectCall += 1;
              if (msgSelectCall === 1) {
                return {
                  eq: vi.fn().mockResolvedValue({
                    data: [
                      { meta: { attachment: { storagePath: "user@example.com/conv-1/a.png" } } },
                    ],
                    error: null,
                  }),
                };
              }
              return {
                eq: vi.fn().mockReturnValue({
                  not: vi.fn().mockReturnValue({
                    or: vi.fn().mockReturnValue({
                      order: vi.fn().mockReturnValue({
                        range: vi.fn().mockResolvedValue({ data: [], error: null }),
                      }),
                    }),
                  }),
                }),
              };
            }),
          };
        }
        return {};
      });

      mockStorageRemove.mockClear();
      const result = await deleteConversation("user@example.com", "conv-1", {
        scheduleStorageCleanup: (task) => {
          order.push("schedule");
          scheduledTask = task;
        },
      });

      expect(result).toEqual({ ok: true });
      expect(order).toEqual(["db.delete", "invalidateCache", "schedule"]);
      expect(mockStorageRemove).not.toHaveBeenCalled();
      expect(scheduledTask).toBeTypeOf("function");

      await scheduledTask?.();
      expect(mockStorageRemove).toHaveBeenCalledWith(["user@example.com/conv-1/a.png"]);
    });

    it("does not schedule cleanup on DB delete failure and survives scheduler throwing after DB delete succeeds", async () => {
      const schedulerSpy = vi.fn(() => {
        throw new Error("after called outside request scope");
      });

      // DB delete fails -> throws DatabaseError, scheduler never called, cache never invalidated
      vi.mocked(invalidateConversationsCache).mockClear();
      mockFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "conv-1", user_id: "user@example.com", title: "Studio" },
                  error: null,
                }),
              }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: { message: "boom" } }),
            }),
          };
        }
        if (table === "messages") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [{ meta: { attachment: { storagePath: "user@example.com/conv-1/a.png" } } }],
                error: null,
              }),
            }),
          };
        }
        return {};
      });

      await expect(
        deleteConversation("user@example.com", "conv-1", { scheduleStorageCleanup: schedulerSpy })
      ).rejects.toThrow(DatabaseError);
      expect(schedulerSpy).not.toHaveBeenCalled();
      expect(invalidateConversationsCache).not.toHaveBeenCalled();

      // DB delete succeeds but scheduler throws -> still returns { ok: true }
      mockFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "conv-1", user_id: "user@example.com", title: "Studio" },
                  error: null,
                }),
              }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        if (table === "messages") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [{ meta: { attachment: { storagePath: "user@example.com/conv-1/a.png" } } }],
                error: null,
              }),
            }),
          };
        }
        return {};
      });

      const res = await deleteConversation("user@example.com", "conv-1", {
        scheduleStorageCleanup: schedulerSpy,
      });
      expect(res).toEqual({ ok: true });
      expect(schedulerSpy).toHaveBeenCalledTimes(1);
    });

    it("logs warning instead of swallowing errors when deleteFilesByConversation fails (D3-F04)", async () => {
      const { logger } = await import("@/lib/utils/logger");
      const warnSpy = vi.spyOn(logger, "warn");
      const { deleteFilesByConversation } = await import("@/lib/features/files/fileService.server");
      vi.mocked(deleteFilesByConversation).mockRejectedValueOnce(new Error("file cleanup boom"));

      mockFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "conv-1", user_id: "user@example.com", title: "Studio" },
                  error: null,
                }),
              }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        };
      });

      const res = await deleteConversation("user@example.com", "conv-1");
      expect(res).toEqual({ ok: true });
      expect(warnSpy).toHaveBeenCalledWith(
        "[conversations]",
        "Best-effort file cleanup failed during deleteConversation:",
        expect.objectContaining({ conversationId: "conv-1" })
      );
      warnSpy.mockRestore();
    });
  });

  describe("touchConversationAfterCompareCommit", () => {
    it("runs 2 separate updates (always touches preview/timestamp, conditionally upgrades default title) and invalidates cache", async () => {
      const updates: Array<{ payload: Record<string, unknown>; usedInFilter: boolean }> = [];
      mockFrom.mockImplementation((table: string) => {
        if (table === "conversations") {
          return {
            update: (payload: Record<string, unknown>) => {
              const chain = {
                eq: vi.fn().mockReturnThis(),
                in: vi.fn().mockImplementation(() => {
                  updates.push({ payload, usedInFilter: true });
                  return Promise.resolve({ error: null });
                }),
                then: (resolve: (val: { error: null }) => void) => {
                  updates.push({ payload, usedInFilter: false });
                  resolve({ error: null });
                },
              };
              return chain;
            },
          };
        }
        if (table === "messages") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    limit: vi.fn().mockReturnValue({
                      maybeSingle: vi.fn().mockResolvedValue({
                        data: { content: "giải thích docker compose đơn giản nhé" },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return {};
      });

      const longWinner = "A".repeat(120);
      await touchConversationAfterCompareCommit("user@example.com", "conv-1", longWinner);

      expect(updates).toHaveLength(2);
      expect(updates[0].usedInFilter).toBe(false);
      expect(updates[0].payload.last_message_preview).toBe("A".repeat(80));
      expect(typeof updates[0].payload.updated_at).toBe("string");
      expect(updates[1].usedInFilter).toBe(true);
      expect(updates[1].payload.title).toBe("Giải Thích Docker Compose Đơn Giản");
      expect(invalidateConversationsCache).toHaveBeenCalledWith("user@example.com");
    });
  });
});
