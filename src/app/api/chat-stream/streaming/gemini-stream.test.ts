import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThinkingLevel } from "@google/genai";
import { createChatReadableStream } from "./gemini-stream";
import type { ChatStreamParams } from "./types";

vi.mock("@/lib/core/modelRegistry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/core/modelRegistry")>();
  return {
    ...actual,
    getModelMaxOutputTokens: () => 4096,
    modelSupportsThinking: vi.fn((m: unknown) => actual.modelSupportsThinking(m)),
  };
});

vi.mock("@/lib/features/chat/functionRegistry", () => ({
  executeFunction: vi.fn().mockResolvedValue({ status: "success", result: "mock tool output" }),
}));

vi.mock("./thought-signatures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./thought-signatures")>()),
  extractAllThoughtSignatures: () => [],
}));

vi.mock("./post-processing", () => ({
  handleSafetyBlocking: (_c: unknown, full: string) => ({ full, isActuallyBlocked: false }),
  processGroundingMetadata: () => undefined,
  processUrlContextMetadata: () => undefined,
  processPostStream: vi.fn(),
}));

function createMockParams(overrides: Partial<ChatStreamParams> = {}): ChatStreamParams {
  return {
    ai: {
      models: {
        generateContentStream: vi.fn().mockImplementation(async function* () {
          yield { candidates: [{ content: { parts: [{ text: "Response chunk" }] } }] };
        }),
      },
    } as unknown as ChatStreamParams["ai"],
    model: "gemini-3.5-flash-lite",
    contents: [],
    sysPrompt: "",
    tools: [],
    safetySettings: null,
    gemMeta: {},
    modelMeta: {},
    createdConversation: null,
    shouldGenerateTitle: false,
    enableWebSearch: false,
    WEB_SEARCH_AVAILABLE: false,
    cookieWeb: "",
    regenerate: false,
    content: "Hi",
    conversationId: "conv-1",
    userId: "user-1",
    contextMessages: [],
    appendToContext: vi.fn(),
    upsertAssistantMessage: vi.fn().mockResolvedValue({}),
    setConversationAutoTitle: vi.fn(),
    generateOptimisticTitle: vi.fn(),
    generateFinalTitle: vi.fn(),
    clientMessageId: "test-client-msg-1",
    signal: new AbortController().signal,
    ...overrides,
  };
}

describe("gemini-stream - Abort handling and safety net", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls upsertAssistantMessage with isPartial: true when aborted during for await loop (Q1, S1)", async () => {
    const upsertAssistantMessageMock = vi.fn().mockResolvedValue({});
    const postProcessing = await import("./post-processing");

    const abortController = new AbortController();

    // Mock async generator that yields some tokens and then simulates abort
    async function* mockStreamGenerator() {
      yield { candidates: [{ content: { parts: [{ text: "Hello " }] } }] };
      yield { candidates: [{ content: { parts: [{ text: "world! Partial " }] } }] };
      // Simulate client aborting stream mid-generation
      abortController.abort();
      // Throw AbortError as Google GenAI SDK does when signal is aborted
      const err = new Error("This operation was aborted");
      err.name = "AbortError";
      throw err;
    }

    const mockAi = {
      models: {
        generateContentStream: vi.fn().mockReturnValue(mockStreamGenerator()),
      },
    };

    const params = createMockParams({
      ai: mockAi as unknown as ChatStreamParams["ai"],
      model: "gemini-3.5-flash-lite",
      upsertAssistantMessage: upsertAssistantMessageMock,
      signal: abortController.signal,
    });

    const readable = createChatReadableStream(params);
    const reader = readable.getReader();

    // Read all chunks until done
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    // Verify processPostStream was NOT called
    expect(postProcessing.processPostStream).not.toHaveBeenCalled();

    // Verify upsertAssistantMessage WAS called with isPartial: true and the accumulated text
    expect(upsertAssistantMessageMock).toHaveBeenCalledTimes(1);
    expect(upsertAssistantMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: "conv-1",
        userId: "user-1",
        role: "assistant",
        content: "Hello world! Partial",
        meta: expect.objectContaining({
          isPartial: true,
          aborted: true,
          status: "aborted",
          clientMessageId: "test-client-msg-1",
        }),
      })
    );
  });
});

describe("gemini-stream - Thinking configuration & sampling parameter invariants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sets thinkingConfig with thinkingLevel and includeThoughts for Gemini 3", async () => {
    const generateMock = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: "Response" }] } }] };
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-3.5-flash-lite",
      thinkingLevel: "high",
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    expect(generateMock).toHaveBeenCalledTimes(1);
    const callConfig = generateMock.mock.calls[0][0].config;

    expect(callConfig.thinkingConfig).toEqual({
      thinkingLevel: ThinkingLevel.HIGH,
      includeThoughts: true,
    });
    expect(callConfig.thinkingConfig).not.toHaveProperty("thinkingBudget");
    expect(callConfig).not.toHaveProperty("temperature");
    expect(callConfig).not.toHaveProperty("top_p");
    expect(callConfig).not.toHaveProperty("top_k");
  });

  it("TC-GS-01: normalizes legacy gemini-2.5-flash to gemini-3.5-flash-lite with thinkingLevel and no thinkingBudget", async () => {
    const generateMock = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: "Response" }] } }] };
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-2.5-flash",
      thinkingLevel: "high",
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    expect(generateMock).toHaveBeenCalledTimes(1);
    const callArg = generateMock.mock.calls[0][0];
    expect(callArg.model).toBe("gemini-3.5-flash-lite");

    const callConfig = callArg.config;
    expect(callConfig.thinkingConfig).toEqual({
      thinkingLevel: ThinkingLevel.HIGH,
      includeThoughts: true,
    });
    expect(callConfig.thinkingConfig).not.toHaveProperty("thinkingBudget");
    expect(callConfig).not.toHaveProperty("temperature");
  });

  it("TC-GS-02: clamps minimal thinkingLevel to low for gemini-3.8-flash", async () => {
    const generateMock = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: "Response" }] } }] };
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-3.8-flash",
      thinkingLevel: "minimal",
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    expect(generateMock).toHaveBeenCalledTimes(1);
    const callConfig = generateMock.mock.calls[0][0].config;
    expect(callConfig.thinkingConfig).toEqual({
      thinkingLevel: ThinkingLevel.LOW,
      includeThoughts: true,
    });
  });

  it("TC-GS-03: continuation call preserves normalized model, thinkingLevel, functionResponse id/name, and injects DUMMY_THOUGHT_SIGNATURE when missing", async () => {
    let callCount = 0;
    const generateMock = vi.fn().mockImplementation(async function* () {
      callCount++;
      if (callCount === 1) {
        yield {
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: "getTime",
                      args: {},
                      id: "fc-1",
                    },
                  },
                ],
              },
            },
          ],
        };
      } else {
        yield {
          candidates: [
            {
              content: {
                parts: [{ text: "The time is noon." }],
              },
            },
          ],
        };
      }
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-2.5-pro",
      thinkingLevel: "medium",
      tools: [{ functionDeclarations: [{ name: "getTime" }] }],
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    expect(generateMock).toHaveBeenCalledTimes(2);
    const contCall = generateMock.mock.calls[1][0];
    expect(contCall.model).toBe("gemini-4-hydrogen");
    expect(contCall.config.thinkingConfig).toEqual({
      thinkingLevel: ThinkingLevel.MEDIUM,
      includeThoughts: true,
    });

    const contContents = contCall.contents as Array<{ role: string; parts: unknown[] }>;
    const modelTurn = contContents[contContents.length - 2];
    const userTurn = contContents[contContents.length - 1];

    expect(modelTurn?.role).toBe("model");
    expect(modelTurn?.parts).toEqual([
      {
        functionCall: {
          name: "getTime",
          args: {},
          id: "fc-1",
        },
        thoughtSignature: "context_engineering_is_the_way_to_go",
      },
    ]);
    expect(userTurn?.role).toBe("user");
    expect(userTurn?.parts).toEqual([
      {
        functionResponse: {
          name: "getTime",
          id: "fc-1",
          response: { result: "mock tool output" },
        },
      },
    ]);
  });

  it("TC-GS-04: continuation call preserves real thoughtSignature on functionCall part without overwriting", async () => {
    let callCount = 0;
    const generateMock = vi.fn().mockImplementation(async function* () {
      callCount++;
      if (callCount === 1) {
        yield {
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: "getTime",
                      args: {},
                      id: "fc-1",
                    },
                    thoughtSignature: "sig-real",
                  },
                ],
              },
            },
          ],
        };
      } else {
        yield {
          candidates: [
            {
              content: {
                parts: [{ text: "Done." }],
              },
            },
          ],
        };
      }
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-3.8-flash",
      thinkingLevel: "medium",
      tools: [{ functionDeclarations: [{ name: "getTime" }] }],
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    const contCall = generateMock.mock.calls[1][0];
    const contContents = contCall.contents as Array<{ role: string; parts: unknown[] }>;
    const modelTurn = contContents[contContents.length - 2];
    expect(modelTurn?.parts).toEqual([
      {
        functionCall: {
          name: "getTime",
          args: {},
          id: "fc-1",
        },
        thoughtSignature: "sig-real",
      },
    ]);
  });

  it("TC-GS-05: continuation call omits thinkingConfig when thinkingLevel is off", async () => {
    let callCount = 0;
    const generateMock = vi.fn().mockImplementation(async function* () {
      callCount++;
      if (callCount === 1) {
        yield {
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: "getTime",
                      args: {},
                      id: "fc-1",
                    },
                  },
                ],
              },
            },
          ],
        };
      } else {
        yield {
          candidates: [
            {
              content: {
                parts: [{ text: "Done." }],
              },
            },
          ],
        };
      }
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-3.5-flash-lite",
      thinkingLevel: "off",
      tools: [{ functionDeclarations: [{ name: "getTime" }] }],
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    const contCall = generateMock.mock.calls[1][0];
    expect(contCall.config).not.toHaveProperty("thinkingConfig");
  });

  it("clamps minimal to low for legacy Gemini 3.1 Pro alias (→ 3.8 Flash)", async () => {
    const generateMock = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: "Response" }] } }] };
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-3.1-pro-preview",
      thinkingLevel: "minimal",
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(generateMock.mock.calls[0][0].model).toBe("gemini-4-hydrogen");
    const callConfig = generateMock.mock.calls[0][0].config;

    expect(callConfig.thinkingConfig).toEqual({
      thinkingLevel: ThinkingLevel.LOW,
      includeThoughts: true,
    });
    expect(callConfig.thinkingConfig).not.toHaveProperty("thinkingBudget");
  });

  it("omits thinkingConfig when thinkingLevel is off or undefined", async () => {
    const generateMock = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: "Response" }] } }] };
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-3.5-flash-lite",
      thinkingLevel: "off",
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    expect(generateMock).toHaveBeenCalledTimes(1);
    const callConfig = generateMock.mock.calls[0][0].config;

    expect(callConfig.thinkingConfig).toBeUndefined();
    expect(callConfig).not.toHaveProperty("temperature");
  });

  it("continuation call includes abortSignal and excludes sampling parameters", async () => {
    const abortSignal = new AbortController().signal;

    // First call yields a function call; second call (continuation) yields final text
    let callCount = 0;
    const generateMock = vi.fn().mockImplementation(async function* () {
      callCount++;
      if (callCount === 1) {
        yield {
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: "testTool",
                      args: { query: "hello" },
                    },
                  },
                ],
              },
            },
          ],
        };
      } else {
        yield {
          candidates: [
            {
              content: {
                parts: [{ text: "Final answer after tool" }],
              },
            },
          ],
        };
      }
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-3.5-flash-lite",
      tools: [{ functionDeclarations: [{ name: "testTool" }] }],
      toolConfig: { functionCallingConfig: { mode: "AUTO" } },
      signal: abortSignal,
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    expect(generateMock).toHaveBeenCalledTimes(2);

    // Verify continuation call config
    const initialConfig = generateMock.mock.calls[0][0].config;
    const continuationConfig = generateMock.mock.calls[1][0].config;
    expect(continuationConfig).toBeDefined();
    expect(continuationConfig.abortSignal).toBeDefined();
    expect(continuationConfig.abortSignal).toBe(initialConfig.abortSignal);
    expect(continuationConfig).not.toHaveProperty("temperature");
    expect(continuationConfig).not.toHaveProperty("topP");
    expect(continuationConfig).not.toHaveProperty("topK");
    expect(continuationConfig).not.toHaveProperty("top_p");
    expect(continuationConfig).not.toHaveProperty("top_k");
  });

  it("preserves cachedContent in tool continuation config when context cache is active (TC-STR-02B)", async () => {
    let callCount = 0;
    const generateMock = vi.fn().mockImplementation(async function* () {
      callCount++;
      if (callCount === 1) {
        yield {
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: "testTool",
                      args: { query: "hello" },
                    },
                  },
                ],
              },
            },
          ],
        };
      } else {
        yield {
          candidates: [
            {
              content: {
                parts: [{ text: "Final answer after tool with cache" }],
              },
            },
          ],
        };
      }
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-3.5-flash-lite",
      sysPrompt: "You are a cached assistant",
      cachedContent: "cachedContents/composite-test-123",
      tools: [{ functionDeclarations: [{ name: "testTool" }] }],
      toolConfig: { functionCallingConfig: { mode: "AUTO" } },
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    expect(generateMock).toHaveBeenCalledTimes(2);

    const continuationConfig = generateMock.mock.calls[1][0].config;
    expect(continuationConfig).toBeDefined();
    expect(continuationConfig.cachedContent).toBe("cachedContents/composite-test-123");
    expect(continuationConfig.systemInstruction).toBeUndefined();
    expect(continuationConfig.tools).toBeUndefined();
  });

  it("sets thinkingConfig with ThinkingLevel.XHIGH and includeThoughts: true for Gemini 4 Neon (TC-G4-02, WP-02)", async () => {
    const generateMock = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: "Neon response" }] } }] };
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-4-neon",
      thinkingLevel: "xhigh",
    });

    const reader = createChatReadableStream(params).getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }

    expect(generateMock).toHaveBeenCalledTimes(1);
    const callConfig = generateMock.mock.calls[0][0].config;
    expect(callConfig.thinkingConfig).toEqual({
      thinkingLevel: ThinkingLevel.XHIGH,
      includeThoughts: true,
    });
    expect(callConfig.thinkingConfig).not.toHaveProperty("thinkingBudget");
    expect(callConfig).not.toHaveProperty("temperature");
    expect(callConfig).not.toHaveProperty("top_p");
    expect(callConfig).not.toHaveProperty("top_k");
  });

  it("TC-G4-02 & NP-01: clamps minimal and off to ThinkingLevel.LOW (Always-On) and defaults undefined to ThinkingLevel.HIGH for Gemini 4 Neon & Hydrogen", async () => {
    for (const model of ["gemini-4-neon", "gemini-4-hydrogen"] as const) {
      for (const [requested, expected] of [
        ["minimal", ThinkingLevel.LOW],
        ["off", ThinkingLevel.LOW],
        [undefined, ThinkingLevel.HIGH],
      ] as const) {
        const generateMock = vi.fn().mockImplementation(async function* () {
          yield { candidates: [{ content: { parts: [{ text: "Gemini 4 response" }] } }] };
        });

        const params = createMockParams({
          ai: {
            models: { generateContentStream: generateMock },
          } as unknown as ChatStreamParams["ai"],
          model,
          thinkingLevel: requested,
        });

        const reader = createChatReadableStream(params).getReader();
        while (true) {
          const { done } = await reader.read();
          if (done) break;
        }

        expect(generateMock).toHaveBeenCalledTimes(1);
        const callConfig = generateMock.mock.calls[0][0].config;
        expect(callConfig.thinkingConfig).toEqual({
          thinkingLevel: expected,
          includeThoughts: true,
        });
      }
    }
  });

  it("TC-G4-05 & NP-03: extracts cachedContentTokenCount (camelCase, snake_case, 0) and omits key when undefined", async () => {
    const postProcessing = await import("./post-processing");

    // 1. Positive camelCase value
    const generateWithCache = vi.fn().mockImplementation(async function* () {
      yield {
        candidates: [{ content: { parts: [{ text: "Cached answer" }] } }],
        usageMetadata: {
          promptTokenCount: 5000,
          candidatesTokenCount: 200,
          thoughtsTokenCount: 800,
          cachedContentTokenCount: 4200,
          totalTokenCount: 6000,
        },
      };
    });
    const reader1 = createChatReadableStream(
      createMockParams({
        ai: {
          models: { generateContentStream: generateWithCache },
        } as unknown as ChatStreamParams["ai"],
        model: "gemini-4-neon",
      })
    ).getReader();
    const decoder = new TextDecoder();
    let sse1 = "";
    while (true) {
      const { value, done } = await reader1.read();
      if (done) break;
      sse1 += decoder.decode(value, { stream: true });
    }
    expect(sse1).toContain('"type":"usageMetadata"');
    expect(sse1).toContain('"cachedContentTokenCount":4200');
    expect(postProcessing.processPostStream).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        usageMetadata: expect.objectContaining({ cachedContentTokenCount: 4200 }),
      })
    );

    // 2. snake_case with value 0 (must preserve 0)
    const generateZero = vi.fn().mockImplementation(async function* () {
      yield {
        candidates: [{ content: { parts: [{ text: "Zero cache" }] } }],
        usageMetadata: {
          promptTokenCount: 100,
          candidatesTokenCount: 20,
          cached_content_token_count: 0,
          totalTokenCount: 120,
        },
      };
    });
    const reader2 = createChatReadableStream(
      createMockParams({
        ai: {
          models: { generateContentStream: generateZero },
        } as unknown as ChatStreamParams["ai"],
        model: "gemini-4-neon",
      })
    ).getReader();
    let sse2 = "";
    while (true) {
      const { value, done } = await reader2.read();
      if (done) break;
      sse2 += decoder.decode(value, { stream: true });
    }
    expect(sse2).toContain('"cachedContentTokenCount":0');

    // 3. Undefined cachedContentTokenCount must be omitted
    const generateUndef = vi.fn().mockImplementation(async function* () {
      yield {
        candidates: [{ content: { parts: [{ text: "No cache field" }] } }],
        usageMetadata: {
          promptTokenCount: 100,
          candidatesTokenCount: 20,
          totalTokenCount: 120,
        },
      };
    });
    const reader3 = createChatReadableStream(
      createMockParams({
        ai: {
          models: { generateContentStream: generateUndef },
        } as unknown as ChatStreamParams["ai"],
        model: "gemini-4-neon",
      })
    ).getReader();
    let sse3 = "";
    while (true) {
      const { value, done } = await reader3.read();
      if (done) break;
      sse3 += decoder.decode(value, { stream: true });
    }
    expect(sse3).toContain('"type":"usageMetadata"');
    expect(sse3).not.toContain("cachedContentTokenCount");
  });

  it("emits MODEL_TIER_RESTRICTED without retrying tools fallback on HTTP 403 for gemini-4-neon", async () => {
    const tierError = Object.assign(
      new Error("Model gemini-4-neon is not available on the Free tier (PERMISSION_DENIED)"),
      { status: 403 }
    );
    const generateMock = vi.fn().mockRejectedValue(tierError);

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      model: "gemini-4-neon",
      tools: [{ googleSearch: {} }],
    });

    const reader = createChatReadableStream(params).getReader();
    const decoder = new TextDecoder();
    let streamOutput = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      streamOutput += decoder.decode(value, { stream: true });
    }

    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(streamOutput).toContain('"code":"MODEL_TIER_RESTRICTED"');
    expect(streamOutput).not.toContain("webSearchFallback");
  });

  it("returns 900000ms (15m) timeout for gemini-4-neon, gemini-4-hydrogen, and legacy argon", async () => {
    const { getStreamTimeout } = await import("./utils");
    expect(getStreamTimeout("gemini-4-neon", "xhigh")).toBe(900000);
    expect(getStreamTimeout("gemini-4-hydrogen", "medium")).toBe(900000);
    expect(getStreamTimeout("gemini-4-argon", "medium")).toBe(900000);
    expect(getStreamTimeout("gemini-4-argon-preview", "low")).toBe(900000);
  });

  it("TC-W1-08: renders executableCode and codeExecutionResult parts into token stream", async () => {
    const generateMock = vi.fn().mockImplementation(async function* () {
      yield {
        candidates: [
          {
            content: {
              parts: [
                { executableCode: { language: "PYTHON", code: "print(2 + 2)" } },
                { codeExecutionResult: { output: "4\n", outcome: "OUTCOME_OK" } },
              ],
            },
          },
        ],
      };
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
    });

    const reader = createChatReadableStream(params).getReader();
    const decoder = new TextDecoder();
    let out = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      out += decoder.decode(value, { stream: true });
    }

    expect(out).toContain("```python");
    expect(out).toContain("print(2 + 2)");
    expect(out).toContain("**Output:**");
  });

  it("TC-W1-08: emits exactly ONE error SSE event when tools array is empty and stream fails", async () => {
    const generateMock = vi.fn().mockRejectedValueOnce(new Error("Internal backend failure"));
    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      tools: [],
    });

    const reader = createChatReadableStream(params).getReader();
    const decoder = new TextDecoder();
    let out = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      out += decoder.decode(value, { stream: true });
    }

    const errorMatches = out.match(/event: error/g) || [];
    expect(errorMatches).toHaveLength(1);
    expect(out).toContain('"ok":false');
  });

  it("TC-W1-08: emits exactly ONE STREAM_TIMEOUT event, saves partial content, and sends done { ok: false } when primary stream stalls mid-stream", async () => {
    vi.useFakeTimers();
    const upsertMock = vi.fn().mockResolvedValue({});
    const generateMock = vi.fn().mockReturnValue({
      [Symbol.asyncIterator]() {
        let count = 0;
        return {
          next() {
            if (count++ === 0) {
              return Promise.resolve({
                value: {
                  candidates: [{ content: { parts: [{ text: "Partial before idle stall" }] } }],
                },
                done: false,
              });
            }
            return new Promise(() => {}); // Stalls forever
          },
        };
      },
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      upsertAssistantMessage: upsertMock,
    });

    const readable = createChatReadableStream(params);
    const reader = readable.getReader();
    const decoder = new TextDecoder();
    let out = "";

    const readAll = (async () => {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        out += decoder.decode(value, { stream: true });
      }
    })();

    // Advance past idleTimeoutMs (default FLASH timeout is 240s -> idle is 120s)
    try {
      await vi.advanceTimersByTimeAsync(130_000);
      await readAll;
    } finally {
      vi.useRealTimers();
    }

    const errorMatches = out.match(/event: error/g) || [];
    expect(errorMatches).toHaveLength(1);
    expect(out).toContain('"code":"STREAM_TIMEOUT"');
    expect(out).toContain('"ok":false');
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        content: "Partial before idle stall",
      })
    );
  });

  it("TC-W1-08: propagates StreamTimeoutError out of continuation stream, emits STREAM_TIMEOUT once, and finishes ok: false", async () => {
    vi.useFakeTimers();
    const upsertMock = vi.fn().mockResolvedValue({});
    let callCount = 0;
    const generateMock = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        return (async function* () {
          yield {
            candidates: [
              {
                content: {
                  parts: [
                    { text: "Checking time..." },
                    { functionCall: { name: "getTime", args: {}, id: "fc-t" } },
                  ],
                },
              },
            ],
          };
        })();
      }
      // Continuation stream stalls forever
      return {
        [Symbol.asyncIterator]() {
          return {
            next: () => new Promise(() => {}),
          };
        },
      };
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      tools: [{ functionDeclarations: [{ name: "getTime" }] }],
      upsertAssistantMessage: upsertMock,
    });

    const readable = createChatReadableStream(params);
    const reader = readable.getReader();
    const decoder = new TextDecoder();
    let out = "";

    const readAll = (async () => {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        out += decoder.decode(value, { stream: true });
      }
    })();

    try {
      await vi.advanceTimersByTimeAsync(130_000);
      await readAll;
    } finally {
      vi.useRealTimers();
    }

    const errorMatches = out.match(/event: error/g) || [];
    expect(errorMatches).toHaveLength(1);
    expect(out).toContain('"code":"STREAM_TIMEOUT"');
    expect(out).toContain('"ok":false');
    expect(out).not.toContain('"ok":true');
    expect(upsertMock).toHaveBeenCalledTimes(1);
  });

  it("TC-CL-04: strips filename from Gemini contents, preserves initialUrlContext when mock returns undefined, and runs onStreamFinally idempotently on success/error/cancel", async () => {
    const initialUrlContext = [
      {
        retrievedUrl: "https://docs.google.com/document/d/1GeminiDoc123456789/edit",
        status: "GOOGLE_DOC_PDF",
      },
    ];

    // 1. Success path: strips `filename`, preserves initialUrlContext even with undefined mock, runs onStreamFinally once
    const onFinallySuccess = vi.fn().mockResolvedValue(undefined);
    const generateMock = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: "Gemini PDF OK" }] } }] };
    });

    const params = createMockParams({
      ai: { models: { generateContentStream: generateMock } } as unknown as ChatStreamParams["ai"],
      contents: [
        {
          role: "user",
          parts: [
            { text: "Analyze" },
            {
              inlineData: { mimeType: "application/pdf", data: "JVBERi0xLjQ=" },
              filename: "ShouldBeStripped.pdf",
            },
          ],
        },
      ],
      initialUrlContext,
      onStreamFinally: onFinallySuccess,
    });

    const reader = createChatReadableStream(params).getReader();
    const decoder = new TextDecoder();
    let out = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      out += decoder.decode(value, { stream: true });
    }

    expect(out).toContain('"type":"urlContext"');
    expect(out).toContain("GOOGLE_DOC_PDF");
    const sentContents = generateMock.mock.calls[0][0].contents as Array<{
      parts: Array<Record<string, unknown>>;
    }>;
    const sentPdfPart = sentContents[0].parts.find((p) => "inlineData" in p);
    expect(sentPdfPart).toBeDefined();
    expect(sentPdfPart).not.toHaveProperty("filename");
    expect(onFinallySuccess).toHaveBeenCalledTimes(1);

    // 2. Abort / cancel path: runs onStreamFinally exactly once AND savePartialOnce persists initialUrlContext
    const onFinallyAbort = vi.fn().mockResolvedValue(undefined);
    const upsertMock = vi.fn().mockResolvedValue({});
    const ac = new AbortController();
    const abortGen = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: "Partial Gemini" }] } }] };
      ac.abort();
    });

    const abortedStream = createChatReadableStream(
      createMockParams({
        ai: { models: { generateContentStream: abortGen } } as unknown as ChatStreamParams["ai"],
        signal: ac.signal,
        upsertAssistantMessage: upsertMock,
        initialUrlContext,
        onStreamFinally: onFinallyAbort,
      })
    );
    const r2 = abortedStream.getReader();
    while (true) {
      const { done } = await r2.read();
      if (done) break;
    }
    expect(onFinallyAbort).toHaveBeenCalledTimes(1);
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({ urlContext: initialUrlContext }),
      })
    );
  });

  it("TC-A1-04 & NP-03: preserves ragSources on pre-token webSearchFallback retry, and forbids fallback once tokens/reasoning/tool output have emitted", async () => {
    const ragSources = [
      {
        filename: "handbook.pdf",
        documentId: "doc-hb",
        chunkId: "chunk-1",
        similarity: 0.91,
      },
    ];

    // 1. Pre-token failure with tools -> retries once without tools and preserves ragSources
    const postProcessing = await import("./post-processing");
    let callIdx1 = 0;
    const preTokenMock = vi.fn().mockImplementation(async function* () {
      callIdx1++;
      if (callIdx1 === 1) {
        throw Object.assign(new Error("Tool unsupported"), { status: 400 });
      }
      yield { candidates: [{ content: { parts: [{ text: "Fallback success" }] } }] };
    });

    const stream1 = createChatReadableStream(
      createMockParams({
        ai: {
          models: { generateContentStream: preTokenMock },
        } as unknown as ChatStreamParams["ai"],
        tools: [{ googleSearch: {} }],
        ragSources,
      })
    );
    const dec = new TextDecoder();
    const r1 = stream1.getReader();
    let out1 = "";
    while (true) {
      const { done, value } = await r1.read();
      if (done) break;
      out1 += dec.decode(value, { stream: true });
    }
    expect(preTokenMock).toHaveBeenCalledTimes(2);
    expect(out1).toContain('"type":"webSearchFallback"');
    expect(out1).toContain("Fallback success");
    expect(out1).toContain('"type":"ragSources"');
    expect(postProcessing.processPostStream).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ragSources })
    );

    // 2. Post-token failure (text already emitted) -> MUST NOT retry without tools
    const postTokenMock = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: "Partial token already sent" }] } }] };
      throw new Error("Mid-stream failure");
    });

    const stream2 = createChatReadableStream(
      createMockParams({
        ai: {
          models: { generateContentStream: postTokenMock },
        } as unknown as ChatStreamParams["ai"],
        tools: [{ googleSearch: {} }],
        ragSources,
      })
    );
    const r2 = stream2.getReader();
    let out2 = "";
    while (true) {
      const { done, value } = await r2.read();
      if (done) break;
      out2 += dec.decode(value, { stream: true });
    }
    expect(postTokenMock).toHaveBeenCalledTimes(1);
    expect(out2).not.toContain('"type":"webSearchFallback"');
    expect(out2).toContain("event: error");

    // 3. Post-reasoning failure -> MUST NOT retry
    const postReasoningMock = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: "Hidden thought", thought: true }] } }] };
      throw new Error("Failure after reasoning");
    });

    const stream3 = createChatReadableStream(
      createMockParams({
        ai: {
          models: { generateContentStream: postReasoningMock },
        } as unknown as ChatStreamParams["ai"],
        tools: [{ googleSearch: {} }],
      })
    );
    const r3 = stream3.getReader();
    let out3 = "";
    while (true) {
      const { done, value } = await r3.read();
      if (done) break;
      out3 += dec.decode(value, { stream: true });
    }
    expect(postReasoningMock).toHaveBeenCalledTimes(1);
    expect(out3).not.toContain('"type":"webSearchFallback"');
  });

  it("TC-A1-07: continuation loop preserves thoughts/usage/grounding and rethrows continuation error (done ok:false)", async () => {
    // 1. Continuation preserves thought tokens & usageMetadata
    let stepOk = 0;
    const upsertOk = vi.fn().mockResolvedValue({});
    const genOk = vi.fn().mockImplementation(async function* () {
      stepOk++;
      if (stepOk === 1) {
        yield {
          candidates: [
            {
              content: {
                parts: [{ functionCall: { name: "getTime", args: {}, id: "fc-t1" } }],
              },
            },
          ],
        };
      } else {
        yield {
          candidates: [
            {
              content: {
                parts: [
                  { text: "Continuation thinking step", thought: true },
                  { text: "Final continuation answer" },
                ],
              },
              finishReason: "STOP",
            },
          ],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 },
        };
      }
    });

    const streamOk = createChatReadableStream(
      createMockParams({
        ai: { models: { generateContentStream: genOk } } as unknown as ChatStreamParams["ai"],
        tools: [{ functionDeclarations: [{ name: "getTime" }] }],
        upsertAssistantMessage: upsertOk,
      })
    );
    const dec = new TextDecoder();
    const rOk = streamOk.getReader();
    let outOk = "";
    while (true) {
      const { done, value } = await rOk.read();
      if (done) break;
      outOk += dec.decode(value, { stream: true });
    }
    expect(outOk).toContain('"thinking":"Continuation thinking step"');
    expect(outOk).toContain('"type":"usageMetadata"');
    expect(outOk).toContain("Final continuation answer");
    expect(outOk).toContain('"ok":true');

    // 2. Continuation error -> rethrows -> emits SSE error + done ok:false
    let stepErr = 0;
    const genErr = vi.fn().mockImplementation(async function* () {
      stepErr++;
      if (stepErr === 1) {
        yield {
          candidates: [
            {
              content: {
                parts: [{ functionCall: { name: "getTime", args: {}, id: "fc-t2" } }],
              },
            },
          ],
        };
      } else {
        yield { candidates: [{ content: { parts: [{ text: "Partial cont text" }] } }] };
        throw new Error("Continuation crashed");
      }
    });

    const upsertErr = vi.fn().mockResolvedValue({});
    const streamErr = createChatReadableStream(
      createMockParams({
        ai: { models: { generateContentStream: genErr } } as unknown as ChatStreamParams["ai"],
        tools: [{ functionDeclarations: [{ name: "getTime" }] }],
        upsertAssistantMessage: upsertErr,
      })
    );
    const rErr = streamErr.getReader();
    let outErr = "";
    while (true) {
      const { done, value } = await rErr.read();
      if (done) break;
      outErr += dec.decode(value, { stream: true });
    }
    expect(outErr).toContain("event: error");
    expect(outErr).toContain('"ok":false');
    expect(upsertErr).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({ isPartial: true }),
      })
    );
  });

  it("TC-13a: runs multi-round executeTool outside stream, resets roundResponseParts, sets functionCallingConfig NONE on final round, and rolls back on null upsert", async () => {
    const sampleImg = {
      url: "https://signed.example/gem.png",
      storagePath: "u1/c1/gen-g.png",
      prompt: "ocean",
      model: "gemini-nano-banana-3",
    };
    let round = 0;
    const genMulti = vi.fn().mockImplementation(async function* () {
      round += 1;
      if (round === 1) {
        yield {
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: { name: "generate_image", args: { prompt: "ocean" }, id: "fc-1" },
                  },
                ],
              },
              finishReason: "FUNCTION_CALL",
            },
          ],
        };
      } else if (round === 2) {
        yield {
          candidates: [
            {
              content: {
                parts: [
                  { functionCall: { name: "generate_image", args: { prompt: "sky" }, id: "fc-2" } },
                ],
              },
              finishReason: "FUNCTION_CALL",
            },
          ],
        };
      } else {
        yield {
          candidates: [{ content: { parts: [{ text: "All done!" }] }, finishReason: "STOP" }],
        };
      }
    });

    const executeTool = vi.fn().mockResolvedValue({ result: '{"ok":true}' });
    const markImagesPersisted = vi.fn();
    const cleanupUnpersistedImages = vi.fn().mockResolvedValue(undefined);
    const stream = createChatReadableStream(
      createMockParams({
        ai: { models: { generateContentStream: genMulti } } as unknown as ChatStreamParams["ai"],
        tools: [{ functionDeclarations: [{ name: "generate_image" }] }],
        toolConfig: { includeServerSideToolInvocations: true },
        executeTool,
        getGeneratedImages: () => [sampleImg],
        upsertAssistantMessage: vi.fn().mockResolvedValue(null),
        markImagesPersisted,
        cleanupUnpersistedImages,
      })
    );
    const reader = stream.getReader();
    while (!(await reader.read()).done) {
      // drain
    }

    expect(executeTool).toHaveBeenCalledTimes(2);
    const finalCallConfig = genMulti.mock.calls[2][0].config as {
      tools?: unknown[];
      toolConfig?: {
        includeServerSideToolInvocations?: boolean;
        functionCallingConfig?: { mode: string };
      };
    };
    expect(finalCallConfig.tools).toBeDefined();
    expect(finalCallConfig.toolConfig?.functionCallingConfig).toEqual({ mode: "NONE" });
    expect(finalCallConfig.toolConfig?.includeServerSideToolInvocations).toBe(true);
    // upsertAssistantMessage returned null -> imagesPersisted stays false -> rollback runs
    expect(markImagesPersisted).not.toHaveBeenCalled();
    expect(cleanupUnpersistedImages).toHaveBeenCalledTimes(1);
  });

  it("TC-GV-09 / NP-04: sends multimodal functionResponse.parts and strips parts to retry once on HTTP 400", async () => {
    const webpB64 = Buffer.from(
      "52494646240000005745425056503820180000003001009d012a0100010000000000",
      "hex"
    ).toString("base64");
    const capturedContents: Array<Array<{ role: string; parts: unknown[] }>> = [];
    let callIdx = 0;

    const genMock = vi
      .fn()
      .mockImplementation(async (req: { contents: Array<{ role: string; parts: unknown[] }> }) => {
        capturedContents.push(structuredClone(req.contents));
        callIdx += 1;
        if (callIdx === 1) {
          return (async function* () {
            yield {
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        functionCall: {
                          name: "generate_image",
                          id: "g1",
                          args: { prompt: "lake" },
                        },
                      },
                    ],
                  },
                  finishReason: "STOP",
                },
              ],
            };
          })();
        }
        if (callIdx === 2) {
          throw { code: 400, message: "functionResponse.parts rejected" };
        }
        return (async function* () {
          yield {
            candidates: [
              { content: { parts: [{ text: "Gemini recovered" }] }, finishReason: "STOP" },
            ],
          };
        })();
      });

    const executeTool = vi.fn().mockResolvedValue({
      result: '{"ok":true}',
      inlineImages: [
        { dataBase64: webpB64, mimeType: "image/webp", model: "lustify-v8", prompt: "lake" },
      ],
    });

    const stream = createChatReadableStream(
      createMockParams({
        ai: { models: { generateContentStream: genMock } } as unknown as ChatStreamParams["ai"],
        model: "gemini-3.5-flash-lite",
        tools: [{ functionDeclarations: [{ name: "generate_image" }] }],
        executeTool,
      })
    );
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let sse = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sse += decoder.decode(value, { stream: true });
    }

    expect(genMock).toHaveBeenCalledTimes(3);
    const firstContParts = capturedContents[1][capturedContents[1].length - 1].parts as Array<{
      functionResponse?: { parts?: unknown[] };
    }>;
    expect(firstContParts[0].functionResponse?.parts).toEqual([
      { inlineData: { data: webpB64, mimeType: "image/webp" } },
    ]);
    const retryContParts = capturedContents[2][capturedContents[2].length - 1].parts as Array<{
      functionResponse?: { parts?: unknown[] };
    }>;
    expect(retryContParts[0].functionResponse?.parts).toBeUndefined();
    expect(sse).toContain("Gemini recovered");
  });

  it("D2-F08 / NP-10: executes max 8 tool calls/round and emits TOOL_CALL_LIMIT_EXCEEDED functionResponses for #9-12", async () => {
    const fcParts = Array.from({ length: 12 }, (_, idx) => ({
      functionCall: { id: `fc-${idx}`, name: "get_current_time", args: {} },
    }));
    const captured: Array<Array<{ parts: Array<{ functionResponse?: { response?: unknown } }> }>> =
      [];
    const genMock = vi
      .fn()
      .mockImplementationOnce(async (req: { contents: unknown }) => {
        captured.push(structuredClone(req.contents) as never);
        return (async function* () {
          yield {
            candidates: [{ content: { role: "model", parts: fcParts }, finishReason: "STOP" }],
          };
        })();
      })
      .mockImplementationOnce(async (req: { contents: unknown }) => {
        captured.push(structuredClone(req.contents) as never);
        return (async function* () {
          yield {
            candidates: [
              { content: { role: "model", parts: [{ text: "ok" }] }, finishReason: "STOP" },
            ],
          };
        })();
      });

    const executeTool = vi.fn().mockResolvedValue({ result: '{"ok":true}' });
    const stream = createChatReadableStream(
      createMockParams({
        ai: { models: { generateContentStream: genMock } } as unknown as ChatStreamParams["ai"],
        model: "gemini-3.5-flash-lite",
        tools: [{ functionDeclarations: [{ name: "get_current_time" }] }],
        executeTool,
      })
    );
    const reader = stream.getReader();
    while (!(await reader.read()).done) {
      // drain stream
    }

    expect(executeTool).toHaveBeenCalledTimes(8);
    const responses = captured[1]?.at(-1)?.parts ?? [];
    expect(responses).toHaveLength(12);
    expect(
      responses.filter((p) =>
        JSON.stringify(p.functionResponse?.response).includes("TOOL_CALL_LIMIT_EXCEEDED")
      )
    ).toHaveLength(4);
  });

  it("D7-F04: retries transient 503/ECONNRESET pre-token and never jumps to webSearchFallback when exhausted", async () => {
    vi.useFakeTimers();
    try {
      // Recovers on 2nd attempt
      const recoverMock = vi
        .fn()
        .mockRejectedValueOnce({ status: 503, message: "Temporarily unavailable" })
        .mockImplementationOnce(async function* () {
          yield {
            candidates: [
              { content: { role: "model", parts: [{ text: "Recovered" }] }, finishReason: "STOP" },
            ],
          };
        });

      const s1 = createChatReadableStream(
        createMockParams({
          ai: {
            models: { generateContentStream: recoverMock },
          } as unknown as ChatStreamParams["ai"],
          tools: [{ googleSearch: {} }],
        })
      );
      const r1 = s1.getReader();
      let out1 = "";
      const dec = new TextDecoder();
      const drain1 = (async () => {
        while (true) {
          const { done, value } = await r1.read();
          if (done) break;
          out1 += dec.decode(value, { stream: true });
        }
      })();
      await vi.runAllTimersAsync();
      await drain1;
      expect(recoverMock).toHaveBeenCalledTimes(2);
      expect(out1).toContain("Recovered");
      expect(out1).not.toContain("webSearchFallback");

      // Exhausted ECONNRESET transport error skips webSearchFallback
      const netErrMock = vi
        .fn()
        .mockRejectedValue(Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }));
      const s2 = createChatReadableStream(
        createMockParams({
          ai: {
            models: { generateContentStream: netErrMock },
          } as unknown as ChatStreamParams["ai"],
          tools: [{ googleSearch: {} }],
        })
      );
      const r2 = s2.getReader();
      let out2 = "";
      const drain2 = (async () => {
        while (true) {
          const { done, value } = await r2.read();
          if (done) break;
          out2 += dec.decode(value, { stream: true });
        }
      })();
      await vi.runAllTimersAsync();
      await drain2;
      expect(netErrMock).toHaveBeenCalledTimes(3); // 1 initial + 2 retries, NO webSearchFallback
      expect(out2).not.toContain("webSearchFallback");
      expect(out2).toContain("event: error");
    } finally {
      vi.useRealTimers();
    }
  });
});
