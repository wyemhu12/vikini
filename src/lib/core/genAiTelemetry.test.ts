import { describe, it, expect, vi, afterEach } from "vitest";
import { MODEL_IDS } from "@/lib/utils/constants";
import { SELECTABLE_MODELS } from "@/lib/core/modelRegistry";
import {
  buildGenAiSpanAttributes,
  completeGenAiTelemetryTurn,
  estimateGenAiCostUsd,
  resolveChatStreamTelemetryProvider,
  type MinimalOtelTracer,
} from "./genAiTelemetry";

describe("genAiTelemetry (D9-F01)", () => {
  afterEach(() => {
    delete globalThis.__VIKINI_OTEL_TRACER__;
    vi.restoreAllMocks();
  });

  it("applies longContext and cacheRead pricing tiers accurately", () => {
    const cost = estimateGenAiCostUsd({
      model: MODEL_IDS.CLAUDE_HAIKU_55,
      inputTokens: 120_000,
      cachedInputTokens: 40_000,
      outputTokens: 800,
    });
    // > 100k tier: uncached 80k * $0.50 + cached 40k * $0.05 + output 800 * $2.50 per 1M
    const expected = (80_000 * 0.5 + 40_000 * 0.05 + 800 * 2.5) / 1_000_000;
    expect(cost).toBeCloseTo(expected, 8);
    expect(
      estimateGenAiCostUsd({ model: "unknown-model", inputTokens: 1000, outputTokens: 1000 })
    ).toBe(0);
  });

  it("builds gen_ai.* attributes with TTFT/TPOT, anonymized user hash, and zero raw email", () => {
    const attrs = buildGenAiSpanAttributes({
      feature: "chat",
      providerId: "anthropic",
      requestModel: MODEL_IDS.CLAUDE_HAIKU_55,
      responseModel: MODEL_IDS.CLAUDE_HAIKU_55,
      userId: "alice@example.com",
      startedAtMs: 1_000,
      firstOutputAtMs: 1_420,
      settledAtMs: 2_220,
      inputTokens: 120_000,
      cachedInputTokens: 40_000,
      outputTokens: 801,
    });

    expect(attrs["gen_ai.operation.name"]).toBe("chat");
    expect(attrs["gen_ai.provider.name"]).toBe("anthropic");
    expect(attrs["gen_ai.server.time_to_first_token"]).toBe(0.42);
    expect(attrs["gen_ai.server.time_per_output_token"]).toBeCloseTo(0.001, 6);
    expect(attrs.duration_ms).toBe(1_220);
    expect(attrs["vikini.user_hash"]).toMatch(/^usr_[0-9a-f]{16}$/);
    expect(JSON.stringify(attrs)).not.toContain("alice@example.com");
  });

  it("bridges optional OTel tracer and handles tracer + RPC errors non-blockingly", async () => {
    const endSpy = vi.fn();
    const setStatusSpy = vi.fn();
    const startSpanSpy = vi.fn(() => ({ setStatus: setStatusSpy, end: endSpy }));
    globalThis.__VIKINI_OTEL_TRACER__ = { startSpan: startSpanSpy } as MinimalOtelTracer;

    const rpcMock = vi.fn().mockResolvedValue({ error: { code: "50000", message: "db blip" } });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const attrs = completeGenAiTelemetryTurn(
      {
        feature: "chat",
        providerId: "gemini",
        requestModel: "gemini-3.5-flash-lite",
        userId: "bob@example.com",
        startedAtMs: 100,
        firstOutputAtMs: null,
        settledAtMs: 500,
        inputTokens: 200,
        outputTokens: 0,
        isError: true,
        errorType: "STREAM_ERROR",
      },
      { allowInTestEnv: true, supabase: { rpc: rpcMock } }
    );

    expect(attrs["error.type"]).toBe("STREAM_ERROR");
    expect(startSpanSpy).toHaveBeenCalledTimes(1);
    expect(setStatusSpy).toHaveBeenCalledWith({ code: 2, message: "STREAM_ERROR" });
    expect(endSpy).toHaveBeenCalledWith(500);
    expect(rpcMock).toHaveBeenCalledWith(
      "record_ai_telemetry_rollup",
      expect.objectContaining({ p_feature: "chat", p_is_error: true, p_has_ttft: false })
    );

    await Promise.resolve();
    await Promise.resolve();
    expect(warnSpy).toHaveBeenCalled();

    // Throwing tracer never throws out of completeGenAiTelemetryTurn
    globalThis.__VIKINI_OTEL_TRACER__ = {
      startSpan: () => {
        throw new Error("tracer broken");
      },
    };
    expect(() =>
      completeGenAiTelemetryTurn(
        {
          feature: "chat",
          providerId: "gemini",
          requestModel: "gemini-3.5-flash-lite",
          userId: "bob@example.com",
          startedAtMs: 100,
          firstOutputAtMs: 200,
          settledAtMs: 300,
          inputTokens: 10,
          outputTokens: 10,
        },
        { allowInTestEnv: false }
      )
    ).not.toThrow();

    warnSpy.mockRestore();
    logSpy.mockRestore();
  });

  it("TC-QA-M2-01: classifies all 8 chat-stream telemetry providers matching createProviderStream precedence", () => {
    expect(resolveChatStreamTelemetryProvider(MODEL_IDS.STRATA_LOCAL)).toBe("local");
    expect(
      resolveChatStreamTelemetryProvider(MODEL_IDS.CLAUDE_SONNET_55, { hasAnthropicApiKey: true })
    ).toBe("anthropic");
    expect(
      resolveChatStreamTelemetryProvider(MODEL_IDS.CLAUDE_SONNET_55, { hasAnthropicApiKey: false })
    ).toBe("openrouter-pay");
    expect(
      resolveChatStreamTelemetryProvider(MODEL_IDS.CLAUDE_HAIKU_55, { hasAnthropicApiKey: true })
    ).toBe("anthropic");
    expect(
      resolveChatStreamTelemetryProvider(MODEL_IDS.CLAUDE_HAIKU_55, { hasAnthropicApiKey: false })
    ).toBe("openrouter-pay");
    expect(resolveChatStreamTelemetryProvider(MODEL_IDS.GROQ_GPT_OSS_120B)).toBe("groq");
    expect(resolveChatStreamTelemetryProvider(MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2)).toBe(
      "venice"
    );
    expect(resolveChatStreamTelemetryProvider(MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED)).toBe(
      "openuncensored"
    );
    expect(resolveChatStreamTelemetryProvider("x-ai/grok-4.7")).toBe("openrouter");
    expect(resolveChatStreamTelemetryProvider("z-ai/glm-5.2")).toBe("openrouter");
    expect(resolveChatStreamTelemetryProvider("meta-llama/llama-4:free")).toBe("openrouter");
    expect(resolveChatStreamTelemetryProvider(MODEL_IDS.GEMINI_4_NEON)).toBe("gemini");

    // Every selectable model resolves cleanly to a non-empty valid provider ID
    for (const entry of SELECTABLE_MODELS) {
      const resolved = resolveChatStreamTelemetryProvider(entry.id, { hasAnthropicApiKey: true });
      expect([
        "local",
        "anthropic",
        "openrouter-pay",
        "openuncensored",
        "venice",
        "groq",
        "openrouter",
        "gemini",
      ]).toContain(resolved);
    }
  });
});
