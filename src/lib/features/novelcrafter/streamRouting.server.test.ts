// @vitest-environment node
// /lib/features/novelcrafter/streamRouting.server.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  getGemsForUserMock: vi.fn(),
  getPersonasForUserMock: vi.fn(),
}));

vi.mock("@/lib/features/gems/gems", () => ({
  getGemsForUser: hoisted.getGemsForUserMock,
}));

vi.mock("@/lib/features/personas/personas", () => ({
  getPersonasForUser: hoisted.getPersonasForUserMock,
}));

import {
  formatSseEvent,
  normalizeFinishReason,
  resolveNovelcrafterRouting,
} from "./streamRouting.server";
import { NovelcrafterRoutingConfigSchema } from "./types";

describe("streamRouting.server (A3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("formats SSE frames and normalizes finish reasons across providers", () => {
    const encoded = formatSseEvent("token", { t: "Xin chào" });
    const text = new TextDecoder().decode(encoded);
    expect(text).toBe('event: token\ndata: {"t":"Xin chào"}\n\n');

    expect(normalizeFinishReason("MAX_TOKENS")).toBe("length");
    expect(normalizeFinishReason("length")).toBe("length");
    expect(normalizeFinishReason("SAFETY")).toBe("safety");
    expect(normalizeFinishReason("PROHIBITED_CONTENT")).toBe("safety");
    expect(normalizeFinishReason("STOP")).toBe("stop");
    expect(normalizeFinishReason(undefined)).toBe("stop");
  });

  it("resolves Master GEM and effective Persona and degrades safely on loader failure", async () => {
    hoisted.getGemsForUserMock.mockResolvedValueOnce([
      { id: "gem-1", name: "Văn học", instructions: "Giàu nhịp điệu." },
    ]);
    hoisted.getPersonasForUserMock.mockResolvedValueOnce([
      { id: "per-1", name: "Tác giả", tone: "candid", use_emojis: false, use_headers_lists: true },
    ]);

    const routing = NovelcrafterRoutingConfigSchema.parse({
      masterGemId: "gem-1",
      masterPersonaId: "per-1",
    });

    const okRes = await resolveNovelcrafterRouting("u1", "write", routing);
    expect(okRes.gemName).toBe("Văn học");
    expect(okRes.personaName).toBe("Tác giả");
    expect(okRes.systemInstruction).toContain("Giàu nhịp điệu.");

    hoisted.getGemsForUserMock.mockRejectedValueOnce(new Error("DB timeout"));
    hoisted.getPersonasForUserMock.mockRejectedValueOnce(new Error("DB timeout"));
    const fallbackRes = await resolveNovelcrafterRouting("u1", "write", routing);
    expect(fallbackRes.gemName).toBeNull();
    expect(fallbackRes.personaName).toBeNull();
    expect(fallbackRes.systemInstruction.length).toBeGreaterThan(0);
  });
});
