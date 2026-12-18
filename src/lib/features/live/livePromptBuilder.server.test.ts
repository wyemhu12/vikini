import { describe, it, expect, vi, beforeEach } from "vitest";
import { buildLiveSystemInstruction } from "./livePromptBuilder.server";
import { ForbiddenError } from "@/lib/utils/errors";

const assertConversationOwnerMock = vi.fn();
const getConversationMock = vi.fn();
const verifyNovelcrafterMock = vi.fn();

vi.mock("@/lib/features/chat/conversations", () => ({
  assertConversationOwner: (...args: unknown[]) => assertConversationOwnerMock(...args),
  getConversation: (...args: unknown[]) => getConversationMock(...args),
}));

vi.mock("@/lib/features/novelcrafter/storyPersistence.server", () => ({
  verifyNovelcrafterConversationOwnership: (...args: unknown[]) => verifyNovelcrafterMock(...args),
}));

let gemRow: Record<string, unknown> | null = null;
let gemVersionRow: Record<string, unknown> | null = null;
let personaRow: Record<string, unknown> | null = null;

vi.mock("@/lib/core/supabase.server", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      if (table === "gems") {
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                maybeSingle: async () => ({ data: gemRow, error: null }),
              }),
            }),
          }),
        };
      }
      if (table === "gem_versions") {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: gemVersionRow, error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "personas") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: personaRow, error: null }),
            }),
          }),
        };
      }
      return {};
    },
  }),
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }),
  },
}));

describe("livePromptBuilder.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gemRow = null;
    gemVersionRow = null;
    personaRow = null;
  });

  it("TC-TOK-06: loads authorized Premade Voice Gem & Persona even when conversationId is null (New Chat)", async () => {
    gemRow = { id: "gem-voice-1", is_premade: true, user_id: null };
    gemVersionRow = { instructions: "Speak concisely in 2 sentences." };
    personaRow = {
      id: "pers-1",
      is_premade: false,
      user_id: "u@test.com",
      tone: "friendly",
      use_emojis: false,
      use_headers_lists: false,
      user_context: "Learner",
      custom_instructions: "",
    };

    const res = await buildLiveSystemInstruction({
      userId: "u@test.com",
      contextType: "chat",
      conversationId: null,
      gemId: "gem-voice-1",
      personaId: "pers-1",
      languageCode: "vi-VN",
    });

    expect(res.systemInstruction).toContain("Speak concisely in 2 sentences.");
    expect(res.systemInstruction).toContain("Learner");
    expect(res.projectId).toBeNull();
    expect(assertConversationOwnerMock).not.toHaveBeenCalled();
  });

  it("TC-TOK-06: blocks private Gem owned by another user and enforces exact arg order for Novelcrafter ownership", async () => {
    gemRow = { id: "gem-priv", is_premade: false, user_id: "other@test.com" };

    await expect(
      buildLiveSystemInstruction({
        userId: "u@test.com",
        contextType: "chat",
        conversationId: null,
        gemId: "gem-priv",
      })
    ).rejects.toBeInstanceOf(ForbiddenError);

    gemRow = null;
    verifyNovelcrafterMock.mockResolvedValueOnce(undefined);
    await buildLiveSystemInstruction({
      userId: "u@test.com",
      contextType: "novelcrafter_workshop",
      conversationId: "conv-nc-1",
      workshopContext: {
        storyId: "story-1",
        storyTitle: "Skyline",
        chapterTitle: "Ch 1",
        chapterProse: "Prose <secret>",
      },
    });
    expect(verifyNovelcrafterMock).toHaveBeenCalledWith("u@test.com", "conv-nc-1");
  });
});
