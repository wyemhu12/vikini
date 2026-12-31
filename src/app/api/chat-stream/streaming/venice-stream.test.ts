import { describe, expect, it, vi } from "vitest";
import type OpenAI from "openai";
import { createVeniceStream } from "./venice-stream";

vi.mock("./gemini-stream", () => ({
  sendInitialMetaEvents: vi.fn(),
  generateAndSendOptimisticTitle: vi.fn().mockResolvedValue(undefined),
}));

const mockProcessPostStream = vi.fn().mockResolvedValue(true);
vi.mock("./post-processing", () => ({
  processPostStream: (...args: unknown[]) => mockProcessPostStream(...args),
}));

async function* chunksFrom(items: unknown[]) {
  for (const item of items) {
    yield item;
  }
}

async function readStreamText(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text;
}

function makeBaseParams(overrides: Record<string, unknown> = {}) {
  return {
    model: "venice-uncensored-1-2",
    contents: [{ role: "user", parts: [{ text: "Hello" }] }],
    sysPrompt: "You are helpful.",
    gemMeta: {},
    modelMeta: { maxOutputTokens: 8192 },
    createdConversation: null,
    shouldGenerateTitle: false,
    enableWebSearch: true,
    WEB_SEARCH_AVAILABLE: true,
    cookieWeb: "1",
    userId: "user@example.com",
    conversationId: "conv-1",
    content: "Hello",
    contextMessages: [],
    appendToContext: vi.fn().mockResolvedValue(undefined),
    upsertAssistantMessage: vi.fn().mockResolvedValue({ id: "m-1" }),
    setConversationAutoTitle: vi.fn().mockResolvedValue(undefined),
    generateOptimisticTitle: vi.fn().mockResolvedValue(null),
    generateFinalTitle: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

describe("venice-stream", () => {
  it("TC-VN-05: streams tokens, extracts citations from trailing choices: [] chunk, and persists sources", async () => {
    mockProcessPostStream.mockClear();
    const createMock = vi.fn().mockResolvedValue(
      chunksFrom([
        { choices: [{ delta: { content: "Hi " } }] },
        { choices: [{ delta: { content: "there!" }, finish_reason: "stop" }] },
        {
          choices: [],
          venice_parameters: {
            web_search_citations: [
              { url: "https://docs.venice.ai", title: "Venice Docs" },
              { url: "javascript:alert(1)", title: "Bad XSS" },
              { url: "https://docs.venice.ai", title: "Duplicate" },
            ],
          },
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        },
      ])
    );

    const stream = createVeniceStream(
      makeBaseParams({
        ai: { chat: { completions: { create: createMock } } } as unknown as OpenAI,
      }) as unknown as Parameters<typeof createVeniceStream>[0]
    );

    const output = await readStreamText(stream);
    expect(output).toContain('event: token\ndata: {"t":"Hi "}');
    expect(output).toContain('event: token\ndata: {"t":"there!"}');
    expect(output).toContain(
      'event: meta\ndata: {"type":"sources","sources":[{"uri":"https://docs.venice.ai","title":"Venice Docs"}]}'
    );
    expect(output).not.toContain("javascript:");
    expect(output).toContain('"type":"usageMetadata"');
    expect(output).toContain('event: done\ndata: {"ok":true}');

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        venice_parameters: {
          enable_web_search: "on",
          enable_web_citations: true,
          include_search_results_in_stream: true,
          include_venice_system_prompt: false,
        },
      }),
      expect.any(Object)
    );

    expect(mockProcessPostStream).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        full: "Hi there!",
        sources: [{ uri: "https://docs.venice.ai", title: "Venice Docs" }],
      })
    );
  });

  it("TC-VN-06: runs tool round with web search on in round 0, off in round 1, and cleans up unpersisted images", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce(
        chunksFrom([
          {
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: "call_1",
                      function: { name: "generate_image", arguments: '{"prompt":"portrait"}' },
                    },
                  ],
                },
                finish_reason: "tool_calls",
              },
            ],
          },
        ])
      )
      .mockResolvedValueOnce(
        chunksFrom([{ choices: [{ delta: { content: "Done." }, finish_reason: "stop" }] }])
      );

    const executeTool = vi.fn().mockResolvedValue({ result: '{"ok":true}' });
    const cleanupUnpersistedImages = vi.fn().mockResolvedValue(undefined);
    const stream = createVeniceStream(
      makeBaseParams({
        ai: { chat: { completions: { create: createMock } } } as unknown as OpenAI,
        executeTool,
        cleanupUnpersistedImages,
        veniceTools: [
          {
            type: "function",
            function: { name: "generate_image", description: "Gen", parameters: {} },
          },
        ],
      }) as unknown as Parameters<typeof createVeniceStream>[0]
    );

    const output = await readStreamText(stream);
    expect(output).toContain('event: token\ndata: {"t":"Done."}');
    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(cleanupUnpersistedImages).toHaveBeenCalledTimes(1);
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0][0].venice_parameters.enable_web_search).toBe("on");
    expect(createMock.mock.calls[1][0].venice_parameters.enable_web_search).toBe("off");
    expect(createMock.mock.calls[1][0].tool_choice).toBe("auto");
  });

  it("retries without tools on HTTP 400 tool error in round 0 and emits empty_response when empty", async () => {
    const createMock = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, message: "tools parameter not supported" })
      .mockResolvedValueOnce(chunksFrom([{ choices: [{ finish_reason: "stop", delta: {} }] }]));

    const stream = createVeniceStream(
      makeBaseParams({
        ai: { chat: { completions: { create: createMock } } } as unknown as OpenAI,
        executeTool: vi.fn(),
        veniceTools: [
          {
            type: "function",
            function: { name: "generate_image", description: "Gen", parameters: {} },
          },
        ],
      }) as unknown as Parameters<typeof createVeniceStream>[0]
    );

    const output = await readStreamText(stream);
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[1][0].tools).toBeUndefined();
    expect(output).toContain('"code":"empty_response"');
    expect(output).toContain('event: done\ndata: {"ok":false}');
  });

  it("TC-GV-07 / NP-04: injects synthetic WebP visual user message on Venice tool continuation and retries HTTP 400 cleanly", async () => {
    const webpB64 = Buffer.from(
      "52494646240000005745425056503820180000003001009d012a0100010000000000",
      "hex"
    ).toString("base64");
    const captured: Array<Array<{ role: string; content?: unknown }>> = [];
    let callIdx = 0;
    const createMock = vi
      .fn()
      .mockImplementation(
        async (body: { messages: Array<{ role: string; content?: unknown }> }) => {
          captured.push(structuredClone(body.messages));
          callIdx += 1;
          if (callIdx === 1) {
            return chunksFrom([
              {
                choices: [
                  {
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: "v-1",
                          function: { name: "generate_image", arguments: '{"prompt":"neon"}' },
                        },
                      ],
                    },
                  },
                ],
              },
            ]);
          }
          if (callIdx === 2) {
            throw { status: 400, message: "visual user role rejected" };
          }
          return chunksFrom([{ choices: [{ delta: { content: "Venice ok" } }] }]);
        }
      );

    const executeTool = vi.fn().mockResolvedValue({
      result: '{"ok":true}',
      inlineImages: [
        { dataBase64: webpB64, mimeType: "image/webp", model: "lustify-v8", prompt: "neon" },
      ],
    });

    const stream = createVeniceStream(
      makeBaseParams({
        ai: { chat: { completions: { create: createMock } } } as unknown as OpenAI,
        executeTool,
        veniceTools: [
          {
            type: "function",
            function: { name: "generate_image", description: "Gen", parameters: {} },
          },
        ],
      }) as unknown as Parameters<typeof createVeniceStream>[0]
    );

    const output = await readStreamText(stream);
    expect(createMock).toHaveBeenCalledTimes(3);
    expect(captured[1][captured[1].length - 1].role).toBe("user");
    expect(JSON.stringify(captured[1][captured[1].length - 1].content)).toContain(
      `data:image/webp;base64,${webpB64}`
    );
    expect(captured[2][captured[2].length - 1].role).toBe("tool");
    expect(output).toContain('event: token\ndata: {"t":"Venice ok"}');
  });

  it("D2-F08 / NP-10: caps tool execution at 8 calls/round and emits TOOL_CALL_LIMIT_EXCEEDED for #9-12", async () => {
    const captured: Array<Array<{ role: string; content?: string }>> = [];
    const createMock = vi
      .fn()
      .mockImplementationOnce(async (body: { messages: unknown }) => {
        captured.push(structuredClone(body.messages) as never);
        return chunksFrom([
          {
            choices: [
              {
                delta: {
                  tool_calls: Array.from({ length: 12 }, (_, idx) => ({
                    index: idx,
                    id: `vn-${idx}`,
                    function: { name: "get_current_time", arguments: "{}" },
                  })),
                },
              },
            ],
          },
        ]);
      })
      .mockImplementationOnce(async (body: { messages: unknown }) => {
        captured.push(structuredClone(body.messages) as never);
        return chunksFrom([{ choices: [{ delta: { content: "done" } }] }]);
      });

    const executeTool = vi.fn().mockResolvedValue({ result: '{"ok":true}' });
    await readStreamText(
      createVeniceStream(
        makeBaseParams({
          ai: { chat: { completions: { create: createMock } } } as unknown as OpenAI,
          executeTool,
          veniceTools: [
            {
              type: "function",
              function: { name: "get_current_time", description: "Time", parameters: {} },
            },
          ],
        }) as unknown as Parameters<typeof createVeniceStream>[0]
      )
    );

    expect(executeTool).toHaveBeenCalledTimes(8);
    const toolMsgs = (captured[1] ?? []).filter((m) => m.role === "tool");
    expect(toolMsgs).toHaveLength(12);
    expect(
      toolMsgs.filter((m) => String(m.content).includes("TOOL_CALL_LIMIT_EXCEEDED"))
    ).toHaveLength(4);
  });

  it("D7-F04: retries Round 0 transient 503 with maxRetries: 0 passed to SDK options", async () => {
    vi.useFakeTimers();
    try {
      const createMock = vi
        .fn()
        .mockRejectedValueOnce({ status: 503, message: "Upstream busy" })
        .mockResolvedValueOnce(chunksFrom([{ choices: [{ delta: { content: "Recovered" } }] }]));
      const p = readStreamText(
        createVeniceStream(
          makeBaseParams({
            ai: { chat: { completions: { create: createMock } } } as unknown as OpenAI,
          }) as unknown as Parameters<typeof createVeniceStream>[0]
        )
      );
      await vi.runAllTimersAsync();
      const text = await p;
      expect(text).toContain("Recovered");
      expect(createMock).toHaveBeenCalledTimes(2);
      expect(createMock).toHaveBeenNthCalledWith(
        1,
        expect.any(Object),
        expect.objectContaining({ maxRetries: 0 })
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
