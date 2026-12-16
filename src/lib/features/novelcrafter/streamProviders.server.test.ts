// @vitest-environment node
// /lib/features/novelcrafter/streamProviders.server.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  generateContentStreamMock: vi.fn(),
  claudeMessagesCreateMock: vi.fn(),
  openRouterChatCreateMock: vi.fn(),
  openUncensoredChatCreateMock: vi.fn(),
  groqChatCreateMock: vi.fn(),
}));

vi.mock("@/lib/core/genaiClient", () => ({
  getGenAIClient: () => ({
    models: { generateContentStream: hoisted.generateContentStreamMock },
  }),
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

vi.mock("@/lib/core/groqClient", () => ({
  getGroqClient: () => ({
    chat: { completions: { create: hoisted.groqChatCreateMock } },
  }),
}));

import {
  consumeOpenAICompatibleChunks,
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
});
