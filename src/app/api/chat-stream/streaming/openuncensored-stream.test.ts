import { beforeEach, describe, expect, it, vi } from "vitest";
import type OpenAI from "openai";
import { MODEL_IDS } from "@/lib/utils/constants";

const { mockProcessPostStream } = vi.hoisted(() => ({
  mockProcessPostStream: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("./post-processing", () => ({
  processPostStream: mockProcessPostStream,
}));

vi.mock("./gemini-stream", () => ({
  sendInitialMetaEvents: vi.fn(),
  generateAndSendOptimisticTitle: vi.fn().mockResolvedValue(undefined),
}));

import { createOpenUncensoredStream } from "./openuncensored-stream";

function createAsyncStream(chunks: unknown[]): AsyncIterable<unknown> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) {
        yield chunk;
      }
    },
  };
}

async function readSseEvents(
  stream: ReadableStream<Uint8Array>
): Promise<Array<{ event: string; data: Record<string, unknown> }>> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let raw = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
  }
  raw += decoder.decode();

  return raw
    .split("\n\n")
    .filter(Boolean)
    .map((block) => {
      const lines = block.split("\n");
      const event =
        lines
          .find((l) => l.startsWith("event:"))
          ?.slice(6)
          .trim() ?? "";
      const dataStr =
        lines
          .find((l) => l.startsWith("data:"))
          ?.slice(5)
          .trim() ?? "{}";
      return { event, data: JSON.parse(dataStr) as Record<string, unknown> };
    });
}

function makeBaseParams(ai: OpenAI, overrides: Record<string, unknown> = {}) {
  return {
    ai,
    model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED,
    contents: [{ role: "user", parts: [{ text: "Hello" }] }],
    sysPrompt: "System prompt",
    gemMeta: { gemId: null, hasSystemInstruction: false, systemInstructionChars: 0, error: "" },
    modelMeta: { model: MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED },
    createdConversation: null,
    shouldGenerateTitle: false,
    enableWebSearch: false,
    WEB_SEARCH_AVAILABLE: false,
    cookieWeb: "",
    userId: "user@example.com",
    conversationId: "conv-1",
    content: "Hello",
    contextMessages: [],
    appendToContext: vi.fn().mockResolvedValue(undefined),
    upsertAssistantMessage: vi.fn().mockResolvedValue({ id: "msg-1" }),
    setConversationAutoTitle: vi.fn().mockResolvedValue(undefined),
    generateOptimisticTitle: vi.fn().mockResolvedValue(null),
    generateFinalTitle: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

describe("createOpenUncensoredStream (TC-OU-04, TC-OU-05, TC-OU-07, NP-06, NP-13)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("extracts reasoning_content, inline <think> across chunk boundaries, tokens, and usage metadata", async () => {
    const createMock = vi.fn().mockResolvedValue(
      createAsyncStream([
        { choices: [{ delta: { reasoning_content: "Part 1. " } }] },
        { choices: [{ delta: { content: "<thi" } }] },
        { choices: [{ delta: { content: "nk>Part 2</thi" } }] },
        { choices: [{ delta: { content: "nk>Final answer" }, finish_reason: "stop" }] },
        {
          choices: [],
          usage: {
            prompt_tokens: 100,
            completion_tokens: 50,
            total_tokens: 150,
            completion_tokens_details: { reasoning_tokens: 20 },
          },
        },
      ])
    );
    const ai = { chat: { completions: { create: createMock } } } as unknown as OpenAI;

    const stream = createOpenUncensoredStream(makeBaseParams(ai));
    const events = await readSseEvents(stream);

    const requestBody = createMock.mock.calls[0][0] as Record<string, unknown>;
    expect(requestBody).not.toHaveProperty("provider");
    expect(requestBody).not.toHaveProperty("include_reasoning");
    expect(requestBody).not.toHaveProperty("plugins");

    const thinkingText = events
      .filter((e) => e.event === "thinking")
      .map((e) => String(e.data.thinking || ""))
      .join("");
    const tokenText = events
      .filter((e) => e.event === "token")
      .map((e) => String(e.data.t || ""))
      .join("");

    expect(thinkingText).toBe("Part 1. Part 2");
    expect(tokenText).toBe("Final answer");
    expect(mockProcessPostStream).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        full: "Final answer",
        reasoning: "Part 1. Part 2",
        usageMetadata: {
          promptTokenCount: 100,
          candidatesTokenCount: 50,
          thoughtsTokenCount: 20,
          totalTokenCount: 150,
        },
      })
    );
    expect(events[events.length - 1]).toEqual({ event: "done", data: { ok: true } });
  });

  it("TC-OU-07 & NP-13 (a): emits 502 empty_response and skips processPostStream on completely empty stream", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValue(createAsyncStream([{ choices: [{ delta: {}, finish_reason: "stop" }] }]));
    const ai = { chat: { completions: { create: createMock } } } as unknown as OpenAI;

    const stream = createOpenUncensoredStream(makeBaseParams(ai));
    const events = await readSseEvents(stream);

    expect(events).toContainEqual({
      event: "error",
      data: expect.objectContaining({ code: "empty_response", status: 502 }),
    });
    expect(events).toContainEqual({ event: "done", data: { ok: false } });
    expect(mockProcessPostStream).not.toHaveBeenCalled();
  });

  it("TC-OU-07 & NP-13 (b): emits emptyAnswerNotice when CoT exhausts max_tokens (finish_reason=length)", async () => {
    const createMock = vi.fn().mockResolvedValue(
      createAsyncStream([
        {
          choices: [{ delta: { reasoning_content: "Deep thinking..." }, finish_reason: "length" }],
        },
      ])
    );
    const ai = { chat: { completions: { create: createMock } } } as unknown as OpenAI;

    const stream = createOpenUncensoredStream(makeBaseParams(ai));
    const events = await readSseEvents(stream);

    expect(events).toContainEqual({
      event: "meta",
      data: { type: "emptyAnswerNotice", reason: "length" },
    });
    expect(mockProcessPostStream).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        full: "",
        reasoning: "Deep thinking...",
        emptyAnswerReason: "length",
      })
    );
  });

  it("TC-OU-05 & NP-06: maps 402/429/503 errors cleanly without mentioning OpenRouter", async () => {
    const createMock = vi
      .fn()
      .mockRejectedValueOnce({
        status: 402,
        error: { code: "insufficient_quota", message: "Out of credits" },
      })
      .mockRejectedValueOnce({
        status: 429,
        error: { code: "concurrency_limit", message: "Too many concurrent requests" },
        headers: new Headers({ "retry-after": "12" }),
      })
      .mockRejectedValueOnce({
        status: 503,
        message: "Provider offline (circuit breaker open)",
      });
    const ai = { chat: { completions: { create: createMock } } } as unknown as OpenAI;

    const ev402 = await readSseEvents(createOpenUncensoredStream(makeBaseParams(ai)));
    const err402 = ev402.find((e) => e.event === "error")?.data;
    expect(err402?.code).toBe("OPENUNCENSORED_INSUFFICIENT_CREDITS");
    expect(err402?.status).toBe(402);
    expect(String(err402?.message).toLowerCase()).not.toContain("openrouter");

    const ev429 = await readSseEvents(createOpenUncensoredStream(makeBaseParams(ai)));
    const err429 = ev429.find((e) => e.event === "error")?.data;
    expect(err429?.code).toBe("OPENUNCENSORED_RATE_LIMIT");
    expect(err429?.isRateLimit).toBe(true);
    expect(err429?.retryAfter).toBe(12);

    const ev503 = await readSseEvents(createOpenUncensoredStream(makeBaseParams(ai)));
    const err503 = ev503.find((e) => e.event === "error")?.data;
    expect(err503?.code).toBe("OPENUNCENSORED_UNAVAILABLE");
    expect(err503?.status).toBe(503);
  });

  it("TC-A1-11: tolerates chunks with empty choices array without throwing", async () => {
    const mockAi = {
      chat: {
        completions: {
          create: vi.fn().mockResolvedValue(
            (async function* () {
              yield { choices: [] };
              yield { choices: undefined };
              yield { choices: [{ delta: { content: "Ok" }, finish_reason: "stop" }] };
            })()
          ),
        },
      },
    } as unknown as OpenAI;

    const events = await readSseEvents(createOpenUncensoredStream(makeBaseParams(mockAi)));
    const tokens = events.filter((e) => e.event === "token").map((e) => e.data?.t);
    expect(tokens.join("")).toBe("Ok");
    expect(events.some((e) => e.event === "error")).toBe(false);
  });

  it("TC-09 & TC-10: merges split delta.tool_calls, replays reasoning_content, handles bad JSON, and sends toolChoice='none' on final round", async () => {
    const sampleImg = {
      url: "https://signed.example/img.png",
      storagePath: "u1/c1/gen-1.png",
      prompt: "sunset",
      model: "qwen-image-3-uncensored",
    };
    const generated: (typeof sampleImg)[] = [];
    const executeTool = vi.fn().mockImplementation(async () => {
      generated.push(sampleImg);
      return { result: JSON.stringify({ ok: true }) };
    });
    const markImagesPersisted = vi.fn();
    const cleanupUnpersistedImages = vi.fn().mockResolvedValue(undefined);
    const ouTool = {
      type: "function",
      function: {
        name: "generate_image",
        description: "Generate image",
        parameters: { type: "object", properties: { prompt: { type: "string" } } },
      },
    };

    const createMock = vi
      .fn()
      // Round 0: split tool call JSON + reasoning_content
      .mockResolvedValueOnce(
        createAsyncStream([
          { choices: [{ delta: { reasoning_content: "Planning portrait" } }] },
          {
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: "call-1",
                      function: { name: "generate_image", arguments: '{"pro' },
                    },
                  ],
                },
              },
            ],
          },
          {
            choices: [
              {
                delta: {
                  tool_calls: [{ index: 0, function: { arguments: 'mpt":"sunset"}' } }],
                },
                finish_reason: "tool_calls",
              },
            ],
          },
        ])
      )
      // Round 1: truncated malformed JSON (glm-5.3 guard)
      .mockResolvedValueOnce(
        createAsyncStream([
          {
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: "call-bad",
                      function: { name: "generate_image", arguments: '{"prompt":"cut' },
                    },
                  ],
                },
                finish_reason: "tool_calls",
              },
            ],
          },
        ])
      )
      // Round 2 (MAX_TOOL_ROUNDS): must keep tools and set tool_choice: "none"
      .mockResolvedValueOnce(
        createAsyncStream([{ choices: [{ delta: { content: "Done!" }, finish_reason: "stop" }] }])
      );

    mockProcessPostStream.mockResolvedValueOnce(true);
    const ai = { chat: { completions: { create: createMock } } } as unknown as OpenAI;
    const events = await readSseEvents(
      createOpenUncensoredStream({
        ...makeBaseParams(ai),
        openUncensoredTools: [ouTool],
        executeTool,
        getGeneratedImages: () => generated,
        markImagesPersisted,
        cleanupUnpersistedImages,
      })
    );

    expect(executeTool).toHaveBeenCalledTimes(1);
    const round1Req = createMock.mock.calls[1][0] as {
      messages: Array<{ role: string; reasoning_content?: string; tool_calls?: unknown[] }>;
      tool_choice?: string;
    };
    expect(round1Req.tool_choice).toBe("auto");
    const replayAssistant = round1Req.messages.find((m) => m.role === "assistant" && m.tool_calls);
    expect(replayAssistant?.reasoning_content).toBe("Planning portrait");

    const round2Req = createMock.mock.calls[2][0] as {
      tools?: unknown[];
      tool_choice?: string;
      messages: Array<{ role: string; content?: string }>;
    };
    expect(round2Req.tools).toEqual([ouTool]);
    expect(round2Req.tool_choice).toBe("none");
    expect(
      round2Req.messages.some(
        (m) => m.role === "tool" && m.content?.includes("INVALID_TOOL_ARGUMENTS")
      )
    ).toBe(true);

    expect(markImagesPersisted).toHaveBeenCalledTimes(1);
    expect(cleanupUnpersistedImages).toHaveBeenCalledTimes(1);
    expect(events[events.length - 1]).toEqual({ event: "done", data: { ok: true } });
  });

  it("TC-11: savePartialOnce persists image-only partial on abort and skips emptyAnswerNotice when images exist", async () => {
    const sampleImg = {
      url: "https://signed.example/only.png",
      storagePath: "u1/c1/gen-only.png",
      prompt: "neon",
      model: "chroma",
    };
    const ac = new AbortController();
    const upsertMock = vi.fn().mockResolvedValue({ id: "saved-partial" });
    const markImagesPersisted = vi.fn();
    const createMock = vi.fn().mockResolvedValue(
      (async function* () {
        yield { choices: [{ delta: { reasoning_content: "Thinking..." } }] };
        ac.abort();
      })()
    );
    const ai = { chat: { completions: { create: createMock } } } as unknown as OpenAI;
    const events = await readSseEvents(
      createOpenUncensoredStream({
        ...makeBaseParams(ai),
        signal: ac.signal,
        upsertAssistantMessage: upsertMock,
        getGeneratedImages: () => [sampleImg],
        markImagesPersisted,
      })
    );
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({
          generatedImages: [sampleImg],
          imageUrl: sampleImg.url,
        }),
      })
    );
    expect(markImagesPersisted).toHaveBeenCalledTimes(1);
    expect(events.some((e) => e.data?.type === "emptyAnswerNotice")).toBe(false);
  });
});
