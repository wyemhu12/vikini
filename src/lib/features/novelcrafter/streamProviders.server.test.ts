// @vitest-environment node
// /lib/features/novelcrafter/streamProviders.server.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  generateContentStreamMock: vi.fn(),
  createGenAIClientMock: vi.fn(),
  getGenAIClientMock: vi.fn(),
  claudeMessagesCreateMock: vi.fn(),
  openRouterChatCreateMock: vi.fn(),
  openUncensoredChatCreateMock: vi.fn(),
  veniceChatCreateMock: vi.fn(),
  groqChatCreateMock: vi.fn(),
}));

vi.mock("@/lib/core/genaiClient", () => ({
  getGenAIClient: () => {
    hoisted.getGenAIClientMock();
    return { models: { generateContentStream: hoisted.generateContentStreamMock } };
  },
  createGenAIClient: (apiKey?: string) => {
    hoisted.createGenAIClientMock(apiKey);
    return { models: { generateContentStream: hoisted.generateContentStreamMock } };
  },
}));

vi.mock("@/lib/core/claudeClient", () => ({
  getClaudeClient: () => ({
    messages: { create: hoisted.claudeMessagesCreateMock },
  }),
}));

vi.mock("@/lib/core/openRouterClient", () => ({
  getOpenRouterClient: () => ({
    chat: { completions: { create: hoisted.openRouterChatCreateMock } },
  }),
}));

vi.mock("@/lib/core/openUncensoredClient", () => ({
  getOpenUncensoredClient: () => ({
    chat: { completions: { create: hoisted.openUncensoredChatCreateMock } },
  }),
}));

vi.mock("@/lib/core/veniceClient", () => ({
  getVeniceClient: () => ({
    chat: { completions: { create: hoisted.veniceChatCreateMock } },
  }),
}));

vi.mock("@/lib/core/groqClient", () => ({
  getGroqClient: () => ({
    chat: { completions: { create: hoisted.groqChatCreateMock } },
  }),
}));

import {
  consumeOpenAICompatibleChunks,
  resolveNovelcrafterExecutionProfile,
  streamAnthropicProvider,
  streamGeminiProvider,
  streamOpenAICompatibleProvider,
} from "./streamProviders.server";

async function* asAsyncIterable<T>(items: T[]) {
  for (const item of items) yield item;
}

describe("streamProviders.server (A3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("streams Gemini thinking + text chunks and rejects empty responses", async () => {
    hoisted.generateContentStreamMock.mockResolvedValueOnce(
      asAsyncIterable([
        {
          candidates: [
            {
              content: { parts: [{ text: "Suy nghĩ...", thought: true }, { text: "Đoạn văn." }] },
              finishReason: "STOP",
            },
          ],
        },
      ])
    );

    const emitted: Array<[string, string]> = [];
    const reason = await streamGeminiProvider("gemini-4-neon", "sys", "user", (t, c) =>
      emitted.push([t, c])
    );
    expect(reason).toBe("stop");
    expect(emitted).toEqual([
      ["thinking", "Suy nghĩ..."],
      ["token", "Đoạn văn."],
    ]);

    hoisted.generateContentStreamMock.mockResolvedValueOnce(
      asAsyncIterable([{ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] }])
    );
    await expect(streamGeminiProvider("gemini-2.5-flash", "sys", "user", vi.fn())).rejects.toThrow(
      /empty response \(reason: SAFETY\)/
    );
  });

  it("streams Anthropic thinking_delta & text_delta cleanly", async () => {
    hoisted.claudeMessagesCreateMock.mockResolvedValueOnce(
      asAsyncIterable([
        { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "Plan" } },
        {
          type: "content_block_delta",
          delta: { type: "text_delta", text: "Prose", stop_reason: "end_turn" },
        },
      ])
    );

    const emitted: Array<[string, string]> = [];
    const reason = await streamAnthropicProvider("claude-sonnet-4-5", "sys", "user", (t, c) =>
      emitted.push([t, c])
    );
    expect(reason).toBe("stop");
    expect(emitted).toEqual([
      ["thinking", "Plan"],
      ["token", "Prose"],
    ]);
  });

  it("splits <think> tags in consumeOpenAICompatibleChunks and handles OpenRouter provider", async () => {
    const emitted: Array<[string, string]> = [];
    const res = await consumeOpenAICompatibleChunks(
      asAsyncIterable([
        {
          choices: [
            { delta: { content: "<think>Nội tâm</think>Lời thoại" }, finish_reason: "length" },
          ],
        },
      ]),
      (t, c) => emitted.push([t, c]),
      "test-model"
    );
    expect(res).toBe("length");
    expect(emitted).toEqual([
      ["thinking", "Nội tâm"],
      ["token", "Lời thoại"],
    ]);

    hoisted.openRouterChatCreateMock.mockResolvedValueOnce(
      asAsyncIterable([{ choices: [{ delta: { content: "Ok" }, finish_reason: "stop" }] }])
    );
    const orEmitted: Array<[string, string]> = [];
    await streamOpenAICompatibleProvider("openrouter", "deepseek/v3", "sys", "user", (t, c) =>
      orEmitted.push([t, c])
    );
    expect(orEmitted).toEqual([["token", "Ok"]]);
  });

  it("applies minimal thinking, responseMimeType (Gemini only), OpenUncensored thinkingLevel off, and >= 4096 floor", async () => {
    hoisted.generateContentStreamMock.mockResolvedValueOnce(
      asAsyncIterable([
        { candidates: [{ content: { parts: [{ text: "{}" }] }, finishReason: "STOP" }] },
      ])
    );
    await streamGeminiProvider("gemini-4-neon", "sys", "user", vi.fn(), undefined, {
      thinkingMode: "minimal",
      responseMimeType: "application/json",
      maxOutputTokens: 1024,
    });
    const geminiCall = hoisted.generateContentStreamMock.mock.calls[0][0];
    expect(geminiCall.config.responseMimeType).toBe("application/json");
    expect(geminiCall.config.maxOutputTokens).toBeGreaterThanOrEqual(4096);
    expect(geminiCall.config.thinkingConfig?.includeThoughts).toBe(false);

    hoisted.claudeMessagesCreateMock.mockResolvedValueOnce(
      asAsyncIterable([
        {
          type: "content_block_delta",
          delta: { type: "text_delta", text: "{}", stop_reason: "end_turn" },
        },
      ])
    );
    await streamAnthropicProvider("claude-sonnet-4-5", "sys", "user", vi.fn(), undefined, {
      thinkingMode: "minimal",
      maxOutputTokens: 1024,
    });
    const anthropicCall = hoisted.claudeMessagesCreateMock.mock.calls[0][0];
    expect(anthropicCall.max_tokens).toBeGreaterThanOrEqual(4096);
    expect(anthropicCall).not.toHaveProperty("responseMimeType");
    expect(anthropicCall).not.toHaveProperty("response_format");

    hoisted.openUncensoredChatCreateMock.mockResolvedValueOnce(
      asAsyncIterable([{ choices: [{ delta: { content: "{}" }, finish_reason: "stop" }] }])
    );
    await streamOpenAICompatibleProvider(
      "openuncensored",
      "deepseek-v4.1-flash-1214-uncensored-thinking",
      "sys",
      "user",
      vi.fn(),
      undefined,
      { thinkingMode: "minimal", maxOutputTokens: 1024 }
    );
    const ouCall = hoisted.openUncensoredChatCreateMock.mock.calls[0][0];
    expect(ouCall.reasoning_effort).toBe("none");
    expect(ouCall.max_tokens).toBeGreaterThanOrEqual(4096);
    expect(ouCall).not.toHaveProperty("response_format");
  });

  it("uses createGenAIClient(geminiApiKey) strictly in streamGeminiProvider when BYOK key is supplied", async () => {
    hoisted.generateContentStreamMock.mockResolvedValueOnce(
      asAsyncIterable([
        { candidates: [{ content: { parts: [{ text: "BYOK output" }] }, finishReason: "STOP" }] },
      ])
    );

    const emitted: Array<[string, string]> = [];
    await streamGeminiProvider(
      "gemini-4-hydrogen",
      "sys",
      "user",
      (t, c) => emitted.push([t, c]),
      undefined,
      { geminiApiKey: "  AIzaSyByokStreamKey1234567890  " }
    );
    expect(emitted).toEqual([["token", "BYOK output"]]);
    expect(hoisted.createGenAIClientMock).toHaveBeenCalledWith("AIzaSyByokStreamKey1234567890");
    expect(hoisted.getGenAIClientMock).not.toHaveBeenCalled();
  });

  it("TC-06, TC-09, NP-02, NP-03: enforces provider sampling/thinking rules and native multi-turn messages", async () => {
    const bp = resolveNovelcrafterExecutionProfile({ feature: "bible", wizardTask: "blueprint" });
    expect(bp).toMatchObject({
      thinkingMode: "minimal",
      temperature: 0.35,
      alwaysOnReasoningMinTemperature: 0.45,
      strataThinkingLevel: "off",
      strataSamplingMode: "default",
    });
    expect(
      resolveNovelcrafterExecutionProfile({ feature: "bible", wizardTask: "polish" })
    ).toMatchObject({
      thinkingMode: "light",
      temperature: 0.4,
    });
    expect(resolveNovelcrafterExecutionProfile({ feature: "write" })).toMatchObject({
      thinkingMode: "default",
      temperature: 0.8,
      strataSamplingMode: "creative",
    });

    // NP-02: Gemini & Anthropic NEVER receive temperature even when passed in options
    hoisted.generateContentStreamMock.mockResolvedValueOnce(
      asAsyncIterable([
        { candidates: [{ content: { parts: [{ text: "Hi" }] }, finishReason: "STOP" }] },
      ])
    );
    await streamGeminiProvider("gemini-4-neon", "sys", "fallback", vi.fn(), undefined, {
      thinkingMode: "light",
      temperature: 0.8,
      messages: [
        { role: "user", content: "Turn 1" },
        { role: "assistant", content: "Reply 1" },
        { role: "user", content: "Turn 2" },
      ],
    });
    const gemMulti = hoisted.generateContentStreamMock.mock.calls[0][0];
    expect(gemMulti.config).not.toHaveProperty("temperature");
    expect(gemMulti.contents.map((c: { role: string }) => c.role)).toEqual([
      "user",
      "model",
      "user",
    ]);

    hoisted.claudeMessagesCreateMock.mockResolvedValueOnce(
      asAsyncIterable([
        {
          type: "content_block_delta",
          delta: { type: "text_delta", text: "Hi", stop_reason: "end_turn" },
        },
      ])
    );
    await streamAnthropicProvider("claude-sonnet-5-5", "sys", "fallback", vi.fn(), undefined, {
      messages: [
        { role: "user", content: "T1" },
        { role: "assistant", content: "R1" },
        { role: "user", content: "T2" },
      ],
    });
    const antMulti = hoisted.claudeMessagesCreateMock.mock.calls[0][0];
    expect(antMulti).not.toHaveProperty("temperature");
    expect(antMulti.messages).toHaveLength(3);

    // Kimi always-on reasoning respects minTemperature floor & NP-03 zero OpenRouter params
    hoisted.openUncensoredChatCreateMock.mockResolvedValueOnce(
      asAsyncIterable([{ choices: [{ delta: { content: "{}" }, finish_reason: "stop" }] }])
    );
    await streamOpenAICompatibleProvider(
      "openuncensored",
      "kimi-k3.1-pro-uncensored",
      "sys",
      "bp",
      vi.fn(),
      undefined,
      {
        thinkingMode: "minimal",
        temperature: 0.35,
        alwaysOnReasoningMinTemperature: 0.45,
      }
    );
    const kimiCall = hoisted.openUncensoredChatCreateMock.mock.calls[0][0];
    expect(kimiCall.temperature).toBe(0.45);
    expect(kimiCall).not.toHaveProperty("reasoning_effort");
    expect(kimiCall).not.toHaveProperty("provider");
    expect(kimiCall).not.toHaveProperty("reasoning");
    expect(kimiCall).not.toHaveProperty("include_reasoning");
    expect(kimiCall).not.toHaveProperty("plugins");

    // OpenRouter Claude fallback NEVER receives temperature
    hoisted.openRouterChatCreateMock.mockResolvedValueOnce(
      asAsyncIterable([{ choices: [{ delta: { content: "Hi" }, finish_reason: "stop" }] }])
    );
    await streamOpenAICompatibleProvider(
      "openrouter-pay",
      "anthropic/claude-sonnet-5.5",
      "sys",
      "u",
      vi.fn(),
      undefined,
      { temperature: 0.8 }
    );
    expect(hoisted.openRouterChatCreateMock.mock.calls[0][0]).not.toHaveProperty("temperature");

    // OpenRouter reasoning model disables reasoning on minimal
    hoisted.openRouterChatCreateMock.mockResolvedValueOnce(
      asAsyncIterable([{ choices: [{ delta: { content: "{}" }, finish_reason: "stop" }] }])
    );
    await streamOpenAICompatibleProvider(
      "openrouter-pay",
      "x-ai/grok-4.7",
      "sys",
      "bp",
      vi.fn(),
      undefined,
      { thinkingMode: "minimal", temperature: 0.35 }
    );
    const grokCall = hoisted.openRouterChatCreateMock.mock.calls[1][0];
    expect(grokCall.temperature).toBe(0.35);
    expect(grokCall.reasoning).toEqual({ enabled: false });
  });

  it("TC-VN-11: streams Venice AI provider forwarding temperature, multi-turn messages, webSearch=off, and clamped max_tokens [1, 8192]", async () => {
    hoisted.veniceChatCreateMock
      .mockResolvedValueOnce(
        asAsyncIterable([{ choices: [{ delta: { content: "Small" }, finish_reason: "stop" }] }])
      )
      .mockResolvedValueOnce(
        asAsyncIterable([{ choices: [{ delta: { content: "Clamped" }, finish_reason: "stop" }] }])
      );

    await streamOpenAICompatibleProvider(
      "venice",
      "venice-uncensored-1-2",
      "sys",
      "fallback",
      vi.fn(),
      undefined,
      {
        temperature: 0.35,
        maxOutputTokens: 1024,
        messages: [
          { role: "user", content: "Turn 1" },
          { role: "assistant", content: "Reply 1" },
          { role: "user", content: "Turn 2" },
        ],
      }
    );
    const firstBody = hoisted.veniceChatCreateMock.mock.calls[0][0];
    expect(firstBody.temperature).toBe(0.35);
    expect(firstBody.max_tokens).toBe(1024);
    expect(firstBody.stream_options).toBeUndefined();
    expect(firstBody.venice_parameters).toEqual({
      enable_web_search: "off",
      include_venice_system_prompt: false,
    });
    expect(firstBody.messages).toHaveLength(4);

    await streamOpenAICompatibleProvider(
      "venice",
      "venice-uncensored-1-2",
      "sys",
      "prompt",
      vi.fn(),
      undefined,
      { temperature: 0.8, maxOutputTokens: 16384 }
    );
    const secondBody = hoisted.veniceChatCreateMock.mock.calls[1][0];
    expect(secondBody.temperature).toBe(0.8);
    expect(secondBody.max_tokens).toBe(8192);
  });

  it("D7-F04: retries transient 503 pre-token with maxRetries: 0 passed to SDK options", async () => {
    vi.useFakeTimers();
    try {
      hoisted.openRouterChatCreateMock
        .mockRejectedValueOnce({ status: 503, message: "Temporarily unavailable" })
        .mockResolvedValueOnce(
          asAsyncIterable([
            { choices: [{ delta: { content: "Recovered" }, finish_reason: "stop" }] },
          ])
        );
      const emit = vi.fn();
      const promise = streamOpenAICompatibleProvider(
        "openrouter",
        "x-ai/grok-4.7",
        "sys",
        "prompt",
        emit
      );
      await vi.runAllTimersAsync();
      await promise;

      expect(hoisted.openRouterChatCreateMock).toHaveBeenCalledTimes(2);
      expect(hoisted.openRouterChatCreateMock).toHaveBeenNthCalledWith(
        1,
        expect.any(Object),
        expect.objectContaining({ maxRetries: 0 })
      );
      expect(emit).toHaveBeenCalledWith("token", "Recovered");
    } finally {
      vi.useRealTimers();
    }
  });
});
