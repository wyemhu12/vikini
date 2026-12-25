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
  createStreamTimeoutGuard,
  formatNovelcrafterStreamErrorPayload,
  formatSseEvent,
  normalizeFinishReason,
  NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS,
  NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS,
  NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS,
  NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS,
  NovelcrafterStreamTimeoutError,
  raceWithAbortSignal,
  resolveNovelcrafterRouting,
  resolveNovelcrafterStreamTimeouts,
} from "./streamRouting.server";
import { AppError, DatabaseError, ExternalServiceError } from "@/lib/utils/errors";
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

  it("TC-07 (AF-07 fake timers): triggers idle/total timeouts, resets idle on touch, avoids overwriting client abort, and cleans race listener", async () => {
    vi.useFakeTimers();
    try {
      const ac = new AbortController();
      const guard = createStreamTimeoutGuard({
        controller: ac,
        totalTimeoutMs: 500,
        idleTimeoutMs: 200,
      });

      vi.advanceTimersByTime(150);
      guard.touch();
      vi.advanceTimersByTime(150);
      expect(guard.getTimeoutError()).toBeNull();
      expect(ac.signal.aborted).toBe(false);

      vi.advanceTimersByTime(60);
      expect(guard.getTimeoutError()).toBeInstanceOf(NovelcrafterStreamTimeoutError);
      expect(guard.getTimeoutError()?.reason).toBe("idle");
      expect(ac.signal.aborted).toBe(true);
      guard.dispose();

      // Client abort racing before timer must never be overwritten with timeoutError
      const clientAc = new AbortController();
      const clientGuard = createStreamTimeoutGuard({
        controller: clientAc,
        totalTimeoutMs: 500,
        idleTimeoutMs: 200,
      });
      clientAc.abort();
      vi.advanceTimersByTime(600);
      expect(clientGuard.getTimeoutError()).toBeNull();
      clientGuard.dispose();

      // raceWithAbortSignal cleans up listener on settle and rejects on abort
      const okVal = await raceWithAbortSignal(Promise.resolve("ok"), new AbortController().signal);
      expect(okVal).toBe("ok");

      const raceAc = new AbortController();
      const never = new Promise<string>(() => undefined);
      const racePromise = raceWithAbortSignal(never, raceAc.signal);
      raceAc.abort(new NovelcrafterStreamTimeoutError("idle", 200));
      await expect(racePromise).rejects.toThrow(/No response received/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("TC-08: prioritizes STREAM_TIMEOUT before openuncensored, allowlists client-safe codes, redacts ou-/sk-/AIza, and fails closed on 5xx", () => {
    const timeoutPayload = formatNovelcrafterStreamErrorPayload(
      new NovelcrafterStreamTimeoutError("idle", 180_000),
      "openuncensored"
    );
    expect(timeoutPayload.code).toBe("STREAM_TIMEOUT");

    const safeLocal = formatNovelcrafterStreamErrorPayload(
      new AppError("Local model busy", 503, "LOCAL_LLM_BUSY"),
      "local"
    );
    expect(safeLocal.code).toBe("LOCAL_LLM_BUSY");

    const ext5xx = formatNovelcrafterStreamErrorPayload(
      new ExternalServiceError("upstream", "Internal secret"),
      "gemini"
    );
    expect(ext5xx.code).toBe("STREAM_ERROR");

    const ouLeak = formatNovelcrafterStreamErrorPayload(
      new Error("Upstream rejected ou-secret-token-123456 and sk-proj-9999999999999"),
      "openuncensored"
    );
    expect(ouLeak.message).not.toContain("ou-secret-token-123456");
    expect(ouLeak.message).not.toContain("sk-proj-9999999999999");

    const db5xx = formatNovelcrafterStreamErrorPayload(
      new DatabaseError("SELECT password FROM users"),
      "gemini"
    );
    expect(db5xx.code).toBe("STREAM_ERROR");
    expect(db5xx.message).not.toContain("SELECT password");

    const veniceTimeout = formatNovelcrafterStreamErrorPayload(
      new NovelcrafterStreamTimeoutError("idle", 180_000),
      "venice"
    );
    expect(veniceTimeout.code).toBe("STREAM_TIMEOUT");

    expect(
      formatNovelcrafterStreamErrorPayload({ status: 402, message: "No credits" }, "venice").code
    ).toBe("VENICE_INSUFFICIENT_CREDITS");
    expect(
      formatNovelcrafterStreamErrorPayload({ status: 429, message: "Rate limit" }, "venice").code
    ).toBe("VENICE_RATE_LIMIT");
    expect(
      formatNovelcrafterStreamErrorPayload({ status: 503, message: "Offline" }, "venice").code
    ).toBe("VENICE_UNAVAILABLE");

    const veniceLeak = formatNovelcrafterStreamErrorPayload(
      new Error("Rejected VENICE_API_KEY=VENICE-secret-token-123456"),
      "venice"
    );
    expect(veniceLeak.message).not.toContain("VENICE_API_KEY");
    expect(veniceLeak.message).not.toContain("VENICE-secret-token-123456");
  });

  it("TC-D3-01: selects extended timeouts for blueprint and bible outline, standard tier otherwise", () => {
    expect(
      resolveNovelcrafterStreamTimeouts({ feature: "bible", wizardTask: "blueprint" })
    ).toEqual({
      totalTimeoutMs: NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS,
      idleTimeoutMs: NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS,
    });
    expect(resolveNovelcrafterStreamTimeouts({ feature: "bible", bibleTarget: "outline" })).toEqual(
      {
        totalTimeoutMs: NOVELCRAFTER_LONG_STREAM_TOTAL_TIMEOUT_MS,
        idleTimeoutMs: NOVELCRAFTER_LONG_STREAM_IDLE_TIMEOUT_MS,
      }
    );
    expect(resolveNovelcrafterStreamTimeouts({ feature: "write" })).toEqual({
      totalTimeoutMs: NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS,
      idleTimeoutMs: NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS,
    });
    expect(
      resolveNovelcrafterStreamTimeouts({ feature: "bible", bibleTarget: "synopsis" })
    ).toEqual({
      totalTimeoutMs: NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS,
      idleTimeoutMs: NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS,
    });
    expect(
      resolveNovelcrafterStreamTimeouts({ feature: "bible", wizardTask: "interview" })
    ).toEqual({
      totalTimeoutMs: NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS,
      idleTimeoutMs: NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS,
    });
  });
});
