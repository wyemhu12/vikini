import { describe, it, expect, vi, beforeEach } from "vitest";
import { createAnthropicStream } from "./anthropic-stream";
import { processPostStream } from "./post-processing";
import type { ChatStreamParams } from "./types";
import type Anthropic from "@anthropic-ai/sdk";

vi.mock("./post-processing", () => ({
  processPostStream: vi.fn().mockResolvedValue(undefined),
}));

function createAsyncIterable<T>(items: T[]): AsyncIterable<T> {
  return {
    [Symbol.asyncIterator]() {
      let index = 0;
      return {
        async next() {
          if (index < items.length) {
            return { value: items[index++], done: false };
          }
          return { value: undefined as unknown as T, done: true };
        },
      };
    },
  };
}

async function readStream(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let result = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    result += decoder.decode(value, { stream: true });
  }
  return result;
}

describe("createAnthropicStream (M-1, M-2, m-15)", () => {
  let mockAi: {
    beta: {
      messages: {
        create: ReturnType<typeof vi.fn>;
      };
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockAi = {
      beta: {
        messages: {
          create: vi.fn(),
        },
      },
    };
  });

  const baseParams = {
    model: "claude-haiku-45",
    contents: [{ role: "user", parts: [{ text: "Hello Claude" }] }],
    sysPrompt: "System instruction",
    gemMeta: { gemId: null },
    modelMeta: { maxOutputTokens: 8192 },
    createdConversation: null,
    shouldGenerateTitle: false,
    enableWebSearch: false,
    WEB_SEARCH_AVAILABLE: false,
    cookieWeb: "",
    userId: "user-1",
    conversationId: "conv-1",
    content: "Hello Claude",
    contextMessages: [],
    appendToContext: vi.fn().mockResolvedValue(undefined),
    upsertAssistantMessage: vi.fn().mockResolvedValue({}),
    setConversationAutoTitle: vi.fn().mockResolvedValue(undefined),
    generateFinalTitle: vi.fn().mockResolvedValue(null),
    generateOptimisticTitle: vi.fn().mockResolvedValue(null),
  } as unknown as ChatStreamParams;

  it("emits ragSources SSE event on stream start when ragSources are provided (M-2, m-15)", async () => {
    mockAi.beta.messages.create.mockResolvedValue(
      createAsyncIterable([
        {
          type: "content_block_delta",
          delta: { type: "text_delta", text: "Answer with RAG." },
        },
      ])
    );

    const ragSources = [
      {
        filename: "doc1.pdf",
        documentId: "doc-1",
        chunkId: "chunk-1",
        similarity: 0.88,
      },
    ];

    const stream = createAnthropicStream({
      ...baseParams,
      ai: mockAi as unknown as Anthropic,
      ragSources,
    });

    const output = await readStream(stream);

    expect(output).toContain("event: meta");
    expect(output).toContain('"type":"ragSources"');
    expect(output).toContain('"filename":"doc1.pdf"');
    expect(output).toContain("Answer with RAG.");
  });

  it("emits thinking events on thinking_delta without <think> tags (M-1, STR-01)", async () => {
    mockAi.beta.messages.create.mockResolvedValue(
      createAsyncIterable([
        {
          type: "content_block_delta",
          delta: { type: "thinking_delta", thinking: "Analyzing prompt deeply..." },
        },
        {
          type: "content_block_start",
          content_block: { type: "text" },
        },
        {
          type: "content_block_delta",
          delta: { type: "text_delta", text: "Here is the final response." },
        },
      ])
    );

    const stream = createAnthropicStream({
      ...baseParams,
      ai: mockAi as unknown as Anthropic,
      thinkingLevel: "high",
    });

    const output = await readStream(stream);

    expect(output).toContain("event: thinking");
    expect(output).toContain('"thinking":"Analyzing prompt deeply..."');
    expect(output).toContain("event: token");
    expect(output).toContain('"t":"Here is the final response."');
    expect(output).not.toContain("<think>");
    expect(output).not.toContain("</think>");
  });

  it("TC-W1-08: emits standardized initial meta events + optimisticTitle and skips processPostStream on mid-stream failure", async () => {
    const { processPostStream } = await import("./post-processing");
    const upsertMock = vi.fn().mockResolvedValue({});
    const generateOptimisticTitle = vi.fn().mockResolvedValue("Quick Title");

    mockAi.beta.messages.create.mockResolvedValue({
      [Symbol.asyncIterator]() {
        let count = 0;
        return {
          async next() {
            if (count++ === 0) {
              return {
                value: {
                  type: "content_block_delta",
                  delta: { type: "text_delta", text: "Partial Claude text" },
                },
                done: false,
              };
            }
            throw new Error("Anthropic socket reset");
          },
        };
      },
    });

    const stream = createAnthropicStream({
      ...baseParams,
      ai: mockAi as unknown as Anthropic,
      shouldGenerateTitle: true,
      generateOptimisticTitle,
      upsertAssistantMessage: upsertMock,
    });

    const output = await readStream(stream);
    expect(output).toContain('"type":"webSearch"');
    expect(output).toContain('"type":"optimisticTitle"');
    expect(output).toContain('"title":"Quick Title"');
    expect(output).toContain('"ok":false');
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(processPostStream).not.toHaveBeenCalled();
  });

  it("TC-W2A-16: captures message_start input/cache tokens + message_delta output tokens and passes usageMetadata to processPostStream", async () => {
    const { processPostStream } = await import("./post-processing");

    mockAi.beta.messages.create.mockResolvedValue(
      createAsyncIterable([
        {
          type: "message_start",
          message: { usage: { input_tokens: 100, cache_read_input_tokens: 50 } },
        },
        {
          type: "content_block_delta",
          delta: { type: "text_delta", text: "Hello with usage" },
        },
        {
          type: "message_delta",
          usage: { output_tokens: 40 },
        },
      ])
    );

    const stream = createAnthropicStream({
      ...baseParams,
      ai: mockAi as unknown as Anthropic,
    });

    const output = await readStream(stream);
    expect(output).toContain('"promptTokenCount":150');
    expect(output).toContain('"candidatesTokenCount":40');
    expect(output).toContain('"totalTokenCount":190');
    expect(output).toContain('"outputTokens":40');
    expect(processPostStream).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        usageMetadata: {
          promptTokenCount: 150,
          candidatesTokenCount: 40,
          totalTokenCount: 190,
        },
      })
    );
  });

  it("TC-SU-01: emits codeExecutionStatus writing -> running -> done and streams code_execution_tool_result stdout without leaking input into subsequent tool_use", async () => {
    const chunks: Array<Record<string, unknown>> = [
      {
        type: "content_block_start",
        content_block: { type: "server_tool_use", id: "srv-1", name: "code_execution" },
      },
      ...Array.from({ length: 10 }, () => ({
        type: "content_block_delta",
        delta: { type: "input_json_delta", partial_json: "x".repeat(40) },
      })),
      { type: "content_block_stop" },
      {
        type: "content_block_start",
        content_block: {
          type: "code_execution_tool_result",
          tool_use_id: "srv-1",
          content: {
            type: "code_execution_result",
            stdout: "OK\n",
            stderr: "",
            return_code: 0,
            content: [],
          },
        },
      },
      {
        type: "content_block_start",
        content_block: { type: "tool_use", id: "tool-1", name: "get_current_time" },
      },
      {
        type: "content_block_delta",
        delta: { type: "input_json_delta", partial_json: '{"timezone":"UTC"}' },
      },
      { type: "content_block_stop" },
    ];

    mockAi.beta.messages.create
      .mockResolvedValueOnce(createAsyncIterable(chunks))
      .mockResolvedValueOnce(
        createAsyncIterable([
          { type: "content_block_delta", delta: { type: "text_delta", text: "Done!" } },
        ])
      );

    const stream = createAnthropicStream({
      ...baseParams,
      ai: mockAi as unknown as Anthropic,
    });

    const output = await readStream(stream);
    expect(output).toContain('"type":"codeExecutionStatus","status":"writing","chars":0');
    expect(output).toContain('"type":"codeExecutionStatus","status":"writing","chars":280');
    expect(output).toContain('"type":"codeExecutionStatus","status":"running","chars":400');
    expect(output).toContain('"type":"codeExecutionStatus","status":"done"');
    expect(output).toContain("OK\\n");
    expect(output).toContain(
      '"type":"functionCall","name":"get_current_time","args":{"timezone":"UTC"}'
    );
    expect(output).toContain('"t":"Done!"');
  });

  it.each(["claude-sonnet-5-5", "claude-haiku-5-5"])(
    "TC-MC-04: sends Adaptive Thinking (no budget_tokens) and temperature=1 for %s when thinkingLevel is high",
    async (claudeModel) => {
      mockAi.beta.messages.create.mockResolvedValue(
        createAsyncIterable([
          { type: "content_block_delta", delta: { type: "text_delta", text: "Adaptive ok" } },
        ])
      );

      const stream = createAnthropicStream({
        ...baseParams,
        model: claudeModel,
        ai: mockAi as unknown as Anthropic,
        thinkingLevel: "high",
      });

      await readStream(stream);
      const callArg = mockAi.beta.messages.create.mock.calls[0][0] as {
        thinking?: Record<string, unknown>;
        temperature?: number;
      };
      expect(callArg.thinking).toEqual({ type: "adaptive" });
      expect(callArg.thinking).not.toHaveProperty("budget_tokens");
      expect(callArg.temperature).toBe(1);
    }
  );

  it("TC-MC-04: omits thinking and uses temperature=0.7 for Claude 5.5 when thinkingLevel is off", async () => {
    mockAi.beta.messages.create.mockResolvedValue(
      createAsyncIterable([
        { type: "content_block_delta", delta: { type: "text_delta", text: "No thinking" } },
      ])
    );

    const stream = createAnthropicStream({
      ...baseParams,
      model: "claude-sonnet-5-5",
      ai: mockAi as unknown as Anthropic,
      thinkingLevel: "off",
    });

    await readStream(stream);
    const callArg = mockAi.beta.messages.create.mock.calls[0][0] as {
      thinking?: Record<string, unknown>;
      temperature?: number;
    };
    expect(callArg.thinking).toBeUndefined();
    expect(callArg.temperature).toBe(0.7);
  });

  it("TC-CL-01: sends native PDF document block, emits & persists initialUrlContext, and saves urlContext in savePartialOnce on abort", async () => {
    const { processPostStream } = await import("./post-processing");
    const initialUrlContext = [
      {
        retrievedUrl: "https://docs.google.com/document/d/1ClaudeDoc1234567890/edit",
        status: "GOOGLE_DOC_PDF",
      },
    ];

    mockAi.beta.messages.create.mockResolvedValueOnce(
      createAsyncIterable([
        { type: "content_block_delta", delta: { type: "text_delta", text: "Reviewed PDF" } },
      ])
    );

    const stream = createAnthropicStream({
      ...baseParams,
      ai: mockAi as unknown as Anthropic,
      contents: [
        {
          role: "user",
          parts: [
            { text: "Review proposal" },
            {
              inlineData: { mimeType: "application/pdf", data: "JVBERi0xLjQ=" },
              filename: "Proposal.pdf",
            },
          ],
        },
      ],
      initialUrlContext,
    });

    const output = await readStream(stream);
    expect(output).toContain('"type":"urlContext"');
    expect(output).toContain("GOOGLE_DOC_PDF");

    const callArg = mockAi.beta.messages.create.mock.calls[0][0] as {
      messages: Array<{ role: string; content: unknown }>;
    };
    expect(callArg.messages[0]).toEqual({
      role: "user",
      content: [
        { type: "text", text: "Review proposal" },
        {
          type: "document",
          source: { type: "base64", media_type: "application/pdf", data: "JVBERi0xLjQ=" },
          title: "Proposal.pdf",
        },
      ],
    });
    expect(processPostStream).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ urlContext: initialUrlContext })
    );

    // Abort mid-stream -> savePartialOnce persists initialUrlContext
    const upsertMock = vi.fn().mockResolvedValue({});
    const ac = new AbortController();
    mockAi.beta.messages.create.mockResolvedValueOnce({
      [Symbol.asyncIterator]() {
        let step = 0;
        return {
          async next() {
            if (step === 0) {
              step++;
              return {
                value: {
                  type: "content_block_delta",
                  delta: { type: "text_delta", text: "Partial" },
                },
                done: false,
              };
            }
            ac.abort();
            return { value: undefined, done: true };
          },
        };
      },
    });

    const abortedStream = createAnthropicStream({
      ...baseParams,
      ai: mockAi as unknown as Anthropic,
      signal: ac.signal,
      upsertAssistantMessage: upsertMock,
      initialUrlContext,
    });
    await readStream(abortedStream);
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({ urlContext: initialUrlContext }),
      })
    );
  });

  it("TC-A1-07: rethrows Anthropic continuation failure, saves partial output, and emits SSE error + done ok:false", async () => {
    const upsertMock = vi.fn().mockResolvedValue({});
    mockAi.beta.messages.create
      .mockResolvedValueOnce(
        createAsyncIterable([
          { type: "content_block_delta", delta: { type: "text_delta", text: "Calling tool..." } },
          {
            type: "content_block_start",
            content_block: { type: "tool_use", id: "tool-fail-1", name: "get_current_time" },
          },
          {
            type: "content_block_delta",
            delta: { type: "input_json_delta", partial_json: '{"timezone":"UTC"}' },
          },
          { type: "content_block_stop" },
        ])
      )
      .mockRejectedValueOnce(new Error("Anthropic continuation network error"));

    const stream = createAnthropicStream({
      ...baseParams,
      ai: mockAi as unknown as Anthropic,
      upsertAssistantMessage: upsertMock,
    });

    const output = await readStream(stream);
    expect(output).toContain("event: error");
    expect(output).toContain("Anthropic continuation network error");
    expect(output).toContain('"ok":false');
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        content: "Calling tool...",
        meta: expect.objectContaining({ isPartial: true }),
      })
    );
  });

  it("TC-12: preserves verbatim interleaved thinking + signature_delta + server_tool_use + web_search_tool_result + tool_use order and enforces tool_choice none on final round", async () => {
    const sampleImg = {
      url: "https://signed.example/claude.png",
      storagePath: "u1/c1/gen-c.png",
      prompt: "landscape",
      model: "gemini-nano-banana-3",
    };
    const generated: (typeof sampleImg)[] = [];
    const executeTool = vi.fn().mockImplementation(async () => {
      generated.push(sampleImg);
      return { result: JSON.stringify({ ok: true }) };
    });
    const markImagesPersisted = vi.fn();
    const cleanupUnpersistedImages = vi.fn().mockResolvedValue(undefined);
    const extraTool = {
      name: "generate_image",
      description: "Generate image",
      input_schema: { type: "object", properties: { prompt: { type: "string" } } },
    };

    mockAi.beta.messages.create
      // Round 0: interleaved thinking -> server_tool_use -> web_search_tool_result -> client tool_use
      .mockResolvedValueOnce(
        createAsyncIterable([
          { type: "content_block_start", content_block: { type: "thinking", thinking: "" } },
          {
            type: "content_block_delta",
            delta: { type: "thinking_delta", thinking: "Step 1" },
          },
          {
            type: "content_block_delta",
            delta: { type: "signature_delta", signature: "sig-abc" },
          },
          { type: "content_block_stop" },
          {
            type: "content_block_start",
            content_block: { type: "server_tool_use", id: "srv-ws", name: "web_search" },
          },
          {
            type: "content_block_delta",
            delta: { type: "input_json_delta", partial_json: '{"query":"forest"}' },
          },
          { type: "content_block_stop" },
          {
            type: "content_block_start",
            content_block: {
              type: "web_search_tool_result",
              tool_use_id: "srv-ws",
              content: [{ type: "web_search_result", url: "https://ex.com", title: "Forest" }],
            },
          },
          { type: "content_block_stop" },
          {
            type: "content_block_start",
            content_block: { type: "tool_use", id: "tu-1", name: "generate_image" },
          },
          {
            type: "content_block_delta",
            delta: { type: "input_json_delta", partial_json: '{"prompt":"landscape"}' },
          },
          { type: "content_block_stop" },
        ])
      )
      // Round 1: another client tool call
      .mockResolvedValueOnce(
        createAsyncIterable([
          {
            type: "content_block_start",
            content_block: { type: "tool_use", id: "tu-2", name: "generate_image" },
          },
          {
            type: "content_block_delta",
            delta: { type: "input_json_delta", partial_json: '{"prompt":"bad' },
          },
          { type: "content_block_stop" },
        ])
      )
      // Round 2 (MAX_TOOL_ROUNDS): final answer
      .mockResolvedValueOnce(
        createAsyncIterable([
          { type: "content_block_delta", delta: { type: "text_delta", text: "Here it is." } },
        ])
      );

    vi.mocked(processPostStream).mockResolvedValueOnce(true);
    const stream = createAnthropicStream({
      ...baseParams,
      model: "claude-sonnet-5-5",
      thinkingLevel: "high",
      ai: mockAi as unknown as Anthropic,
      extraAnthropicTools: [extraTool],
      executeTool,
      getGeneratedImages: () => generated,
      markImagesPersisted,
      cleanupUnpersistedImages,
    });
    const output = await readStream(stream);
    expect(output).toContain("Here it is.");

    const round1Req = mockAi.beta.messages.create.mock.calls[1][0] as {
      max_tokens: number;
      tools: Array<{ name: string }>;
      tool_choice?: { type: string };
      thinking?: { type: string };
      messages: Array<{ role: string; content: Array<{ type: string; signature?: string }> }>;
    };
    expect(round1Req.max_tokens).toBe(16384);
    expect(round1Req.thinking).toEqual({ type: "adaptive" });
    expect(round1Req.tool_choice).toEqual({ type: "auto" });
    expect(round1Req.tools.some((t) => t.name === "generate_image")).toBe(true);
    const assistantReplay = round1Req.messages[1];
    expect(assistantReplay.role).toBe("assistant");
    expect(assistantReplay.content.map((b) => b.type)).toEqual([
      "thinking",
      "server_tool_use",
      "web_search_tool_result",
      "tool_use",
    ]);
    expect(assistantReplay.content[0].signature).toBe("sig-abc");

    const round2Req = mockAi.beta.messages.create.mock.calls[2][0] as {
      tools: Array<{ name: string }>;
      tool_choice?: { type: string };
    };
    expect(round2Req.tools.some((t) => t.name === "generate_image")).toBe(true);
    expect(round2Req.tool_choice).toEqual({ type: "none" });
    expect(markImagesPersisted).toHaveBeenCalledTimes(1);
    expect(cleanupUnpersistedImages).toHaveBeenCalledTimes(1);
  });

  it("TC-GV-08 / NP-04: sends multimodal WebP tool_result, falls back on HTTP 400, and clears stale fallback across rounds", async () => {
    const webpB64 = Buffer.from(
      "52494646240000005745425056503820180000003001009d012a0100010000000000",
      "hex"
    ).toString("base64");
    const captured: Array<Array<{ role: string; content: unknown }>> = [];
    let callIdx = 0;

    mockAi.beta.messages.create.mockImplementation(
      async (body: { messages: Array<{ role: string; content: unknown }> }) => {
        captured.push(structuredClone(body.messages));
        callIdx += 1;
        if (callIdx === 1) {
          return createAsyncIterable([
            {
              type: "content_block_start",
              content_block: { type: "tool_use", id: "tu-img", name: "generate_image" },
            },
            {
              type: "content_block_delta",
              delta: { type: "input_json_delta", partial_json: '{"prompt":"sky"}' },
            },
            { type: "content_block_stop" },
          ]);
        }
        if (callIdx === 2) {
          throw { status: 400, message: "image in tool_result unsupported" };
        }
        return createAsyncIterable([
          { type: "content_block_delta", delta: { type: "text_delta", text: "Claude recovered" } },
        ]);
      }
    );

    const executeTool = vi.fn().mockResolvedValue({
      result: '{"ok":true}',
      inlineImages: [
        { dataBase64: webpB64, mimeType: "image/webp", model: "lustify-v8", prompt: "sky" },
      ],
    });

    const output = await readStream(
      createAnthropicStream({
        ...baseParams,
        ai: mockAi as unknown as Anthropic,
        executeTool,
      })
    );

    expect(mockAi.beta.messages.create).toHaveBeenCalledTimes(3);
    const firstContinuation = captured[1][captured[1].length - 1].content as Array<{
      type: string;
      content: unknown;
    }>;
    expect(Array.isArray(firstContinuation[0].content)).toBe(true);
    expect(firstContinuation[0].content).toEqual([
      { type: "text", text: '{"ok":true}' },
      {
        type: "image",
        source: { type: "base64", media_type: "image/webp", data: webpB64 },
      },
    ]);
    const retriedContinuation = captured[2][captured[2].length - 1].content as Array<{
      type: string;
      content: unknown;
    }>;
    expect(retriedContinuation[0].content).toBe('{"ok":true}');
    expect(output).toContain("Claude recovered");

    // Multi-round stale fallback check: Round 0 image accepted in Round 1 -> Round 1 calls text tool -> Round 2 400 does NOT retry
    mockAi.beta.messages.create.mockReset();
    let multiIdx = 0;
    mockAi.beta.messages.create.mockImplementation(async () => {
      multiIdx += 1;
      if (multiIdx === 1) {
        return createAsyncIterable([
          {
            type: "content_block_start",
            content_block: { type: "tool_use", id: "tu-0", name: "generate_image" },
          },
          {
            type: "content_block_delta",
            delta: { type: "input_json_delta", partial_json: '{"prompt":"sky"}' },
          },
          { type: "content_block_stop" },
        ]);
      }
      if (multiIdx === 2) {
        return createAsyncIterable([
          {
            type: "content_block_start",
            content_block: { type: "tool_use", id: "tu-1", name: "get_current_time" },
          },
          {
            type: "content_block_delta",
            delta: { type: "input_json_delta", partial_json: "{}" },
          },
          { type: "content_block_stop" },
        ]);
      }
      throw { status: 400, message: "round 2 bad request" };
    });

    const multiTool = vi
      .fn()
      .mockResolvedValueOnce({
        result: '{"ok":true}',
        inlineImages: [
          { dataBase64: webpB64, mimeType: "image/webp", model: "lustify-v8", prompt: "sky" },
        ],
      })
      .mockResolvedValueOnce({ result: '{"time":"now"}' });

    await readStream(
      createAnthropicStream({
        ...baseParams,
        ai: mockAi as unknown as Anthropic,
        executeTool: multiTool,
      })
    );
    expect(mockAi.beta.messages.create).toHaveBeenCalledTimes(3);
  });

  it("D2-F02 / NP-08: omits web_fetch_20250910 when enableWebSearch is false and includes it only when enabled", async () => {
    mockAi.beta.messages.create.mockResolvedValueOnce(
      createAsyncIterable([
        { type: "content_block_delta", delta: { type: "text_delta", text: "ok" } },
      ])
    );
    await readStream(
      createAnthropicStream({
        ...baseParams,
        enableWebSearch: false,
        WEB_SEARCH_AVAILABLE: false,
        ai: mockAi as unknown as Anthropic,
      })
    );
    const disabledTools = (mockAi.beta.messages.create.mock.calls[0]?.[0]?.tools ?? []) as Array<{
      type?: string;
    }>;
    expect(disabledTools.some((t) => t.type === "web_fetch_20250910")).toBe(false);
    expect(disabledTools.some((t) => t.type === "web_search_20250305")).toBe(false);

    mockAi.beta.messages.create.mockClear();
    mockAi.beta.messages.create.mockResolvedValueOnce(
      createAsyncIterable([
        { type: "content_block_delta", delta: { type: "text_delta", text: "ok" } },
      ])
    );
    await readStream(
      createAnthropicStream({
        ...baseParams,
        enableWebSearch: true,
        WEB_SEARCH_AVAILABLE: true,
        ai: mockAi as unknown as Anthropic,
      })
    );
    const enabledTools = (mockAi.beta.messages.create.mock.calls[0]?.[0]?.tools ?? []) as Array<{
      type?: string;
    }>;
    expect(enabledTools.some((t) => t.type === "web_fetch_20250910")).toBe(true);
    expect(enabledTools.some((t) => t.type === "web_search_20250305")).toBe(true);
  });

  it("D2-F08 / NP-10: caps tool execution at 8 calls/round and emits TOOL_CALL_LIMIT_EXCEEDED for calls #9-12", async () => {
    const toolEvents = Array.from({ length: 12 }, (_, idx) => [
      {
        type: "content_block_start",
        content_block: { type: "tool_use", id: `tu-${idx}`, name: "get_current_time" },
      },
      { type: "content_block_delta", delta: { type: "input_json_delta", partial_json: "{}" } },
      { type: "content_block_stop" },
    ]).flat();

    mockAi.beta.messages.create
      .mockResolvedValueOnce(createAsyncIterable(toolEvents))
      .mockResolvedValueOnce(
        createAsyncIterable([
          { type: "content_block_delta", delta: { type: "text_delta", text: "done" } },
        ])
      );

    const exec = vi.fn().mockResolvedValue({ result: '{"ok":true}' });
    await readStream(
      createAnthropicStream({
        ...baseParams,
        ai: mockAi as unknown as Anthropic,
        executeTool: exec,
      })
    );

    expect(exec).toHaveBeenCalledTimes(8);
    const round2Messages = (mockAi.beta.messages.create.mock.calls[1]?.[0]?.messages ??
      []) as Array<{
      role: string;
      content: Array<{ type?: string; tool_use_id?: string; content?: string }>;
    }>;
    const toolResults = round2Messages.at(-1)?.content ?? [];
    expect(toolResults).toHaveLength(12);
    expect(
      toolResults.filter((b) => String(b.content).includes("TOOL_CALL_LIMIT_EXCEEDED"))
    ).toHaveLength(4);
  });

  it("D7-F04: retries Round 0 transient 503 with maxRetries: 0 passed to SDK options", async () => {
    vi.useFakeTimers();
    try {
      mockAi.beta.messages.create
        .mockRejectedValueOnce({ status: 503, message: "Overloaded" })
        .mockResolvedValueOnce(
          createAsyncIterable([
            { type: "content_block_delta", delta: { type: "text_delta", text: "Recovered" } },
          ])
        );
      const p = readStream(
        createAnthropicStream({
          ...baseParams,
          ai: mockAi as unknown as Anthropic,
        })
      );
      await vi.runAllTimersAsync();
      const output = await p;
      expect(output).toContain("Recovered");
      expect(mockAi.beta.messages.create).toHaveBeenCalledTimes(2);
      expect(mockAi.beta.messages.create).toHaveBeenNthCalledWith(
        1,
        expect.any(Object),
        expect.objectContaining({ maxRetries: 0 })
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
