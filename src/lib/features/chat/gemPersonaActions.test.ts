import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { clearConversationGem, clearConversationPersona } from "./gemPersonaActions";

describe("gemPersonaActions", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("clearConversationGem sends PATCH with explicit null gemId", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock as unknown as typeof fetch;

    await clearConversationGem("conv-1");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/conversations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "conv-1", gemId: null }),
    });
  });

  it("clearConversationPersona sends PATCH with explicit null personaId", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock as unknown as typeof fetch;

    await clearConversationPersona("conv-2");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/conversations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "conv-2", personaId: null }),
    });
  });

  it("throws immediately without calling fetch when conversationId is empty", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(clearConversationGem("")).rejects.toThrow("Missing conversationId");
    await expect(clearConversationPersona("   ")).rejects.toThrow("Missing conversationId");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws HTTP status error when response is not ok", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(clearConversationGem("conv-1")).rejects.toThrow("HTTP 500");
    await expect(clearConversationPersona("conv-1")).rejects.toThrow("HTTP 500");
  });

  it("propagates network rejection errors", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("Network offline"));
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(clearConversationGem("conv-1")).rejects.toThrow("Network offline");
  });
});
