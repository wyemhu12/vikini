import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { saveChatLiveTranscript } from "./chatLiveTranscript";

const toastErrorMock = vi.fn();
const loggerErrorMock = vi.fn();

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: (...args: unknown[]) => toastErrorMock(...args),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    withContext: () => ({
      warn: vi.fn(),
      error: (...args: unknown[]) => loggerErrorMock(...args),
      info: vi.fn(),
    }),
  },
}));

const basePayload = {
  sessionId: "sess-chat-1",
  model: "gemini-live-1" as const,
  durationSec: 18,
  isByok: false,
  gemId: "gem-1",
  personaId: null,
  turns: [{ role: "user" as const, content: "Hello", timestampMs: 100 }],
};

describe("chatLiveTranscript (m-04)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves transcript cleanly and returns true when PATCH /api/conversations succeeds", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const refreshConversations = vi.fn(async () => undefined);
    const onSelectConversation = vi.fn(async () => undefined);

    const saved = await saveChatLiveTranscript({
      payload: basePayload,
      selectedConversationId: "conv-1",
      ensureConversationId: async () => "conv-1",
      refreshConversations,
      onSelectConversation,
      patchErrorMessage: "Failed to save config",
    });

    expect(saved).toBe(true);
    expect(toastErrorMock).not.toHaveBeenCalled();
    expect(loggerErrorMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/conversations",
      expect.objectContaining({ method: "PATCH" })
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/live/transcript",
      expect.objectContaining({ method: "POST" })
    );
    expect(refreshConversations).toHaveBeenCalledTimes(1);
    expect(onSelectConversation).toHaveBeenCalledWith("conv-1");
  });

  it("logs + toasts error and returns false when PATCH /api/conversations fails 500, while still saving transcript", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/conversations") return { ok: false, status: 500 };
      return { ok: true, status: 200 };
    });
    vi.stubGlobal("fetch", fetchMock);

    const saved = await saveChatLiveTranscript({
      payload: basePayload,
      selectedConversationId: null,
      ensureConversationId: async () => "conv-new",
      refreshConversations: async () => undefined,
      onSelectConversation: async () => undefined,
      patchErrorMessage: "Failed to save config",
    });

    expect(saved).toBe(false);
    expect(loggerErrorMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith("Failed to save config");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/live/transcript",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("throws when POST /api/live/transcript fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/live/transcript") return { ok: false, status: 500 };
        return { ok: true, status: 200 };
      })
    );

    await expect(
      saveChatLiveTranscript({
        payload: { ...basePayload, gemId: null },
        selectedConversationId: "conv-1",
        ensureConversationId: async () => "conv-1",
        refreshConversations: async () => undefined,
        onSelectConversation: async () => undefined,
        patchErrorMessage: "Failed to save config",
      })
    ).rejects.toThrow("Failed to save transcript");
  });
});
