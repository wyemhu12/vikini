import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const {
  mockGetGenAIClient,
  mockGetOpenRouterClient,
  mockGetOpenUncensoredClient,
  mockGetVeniceClient,
  mockGetClaudeClient,
  mockGetGroqClient,
  mockGetOrCreateCompositeCache,
  mockAssertModelAllowedForUser,
  mockGetUserLimits,
  mockLoadOrCreateConversation,
  mockBuildRAGContext,
  mockCreateAnthropicStream,
  mockCreateChatReadableStream,
  mockCreateOpenAICompatibleStream,
  mockCreateOpenUncensoredStream,
  mockCreateVeniceStream,
  mockCreateStrataStream,
  mockBuildMessageContext,
  mockProcessAttachments,
  mockResolveGoogleWorkspaceLinks,
  mockCleanupTempGeminiFiles,
  mockGetStrataAdmission,
  mockGetGemInstructionsForConversation,
  mockGetPersonaInstructionsForConversation,
  mockListFiles,
  mockSaveMessage,
  mockUpsertMessage,
  mockHandleMessageTruncation,
  mockLinkFilesToMessage,
} = vi.hoisted(() => ({
  mockGetGenAIClient: vi.fn(),
  mockGetOpenRouterClient: vi.fn(),
  mockGetOpenUncensoredClient: vi.fn(),
  mockGetVeniceClient: vi.fn(),
  mockGetClaudeClient: vi.fn(),
  mockGetGroqClient: vi.fn(),
  mockGetOrCreateCompositeCache: vi.fn(),
  mockAssertModelAllowedForUser: vi.fn(),
  mockGetUserLimits: vi.fn(),
  mockLoadOrCreateConversation: vi.fn(),
  mockBuildRAGContext: vi.fn(),
  mockCreateAnthropicStream: vi.fn(),
  mockCreateChatReadableStream: vi.fn(),
  mockCreateOpenAICompatibleStream: vi.fn(),
  mockCreateOpenUncensoredStream: vi.fn(),
  mockCreateVeniceStream: vi.fn(),
  mockCreateStrataStream: vi.fn(),
  mockBuildMessageContext: vi.fn(),
  mockProcessAttachments: vi.fn(),
  mockResolveGoogleWorkspaceLinks: vi.fn(),
  mockCleanupTempGeminiFiles: vi.fn(),
  mockGetStrataAdmission: vi.fn(),
  mockGetGemInstructionsForConversation: vi.fn(),
  mockGetPersonaInstructionsForConversation: vi.fn(),
  mockListFiles: vi.fn(),
  mockSaveMessage: vi.fn(),
  mockUpsertMessage: vi.fn(),
  mockHandleMessageTruncation: vi.fn(),
  mockLinkFilesToMessage: vi.fn(),
}));

vi.mock("@/lib/core/genaiClient", () => ({
  getGenAIClient: () => mockGetGenAIClient(),
}));
vi.mock("@/lib/core/openRouterClient", () => ({
  getOpenRouterClient: () => mockGetOpenRouterClient(),
}));
vi.mock("@/lib/core/openUncensoredClient", () => ({
  getOpenUncensoredClient: () => mockGetOpenUncensoredClient(),
}));
vi.mock("@/lib/core/veniceClient", () => ({
  VENICE_BASE_URL: "https://api.venice.ai/api/v1",
  getVeniceClient: () => mockGetVeniceClient(),
}));
vi.mock("@/lib/core/claudeClient", () => ({
  getClaudeClient: () => mockGetClaudeClient(),
}));
vi.mock("@/lib/core/groqClient", () => ({
  getGroqClient: () => mockGetGroqClient(),
}));
vi.mock("@/lib/core/contextCache", () => ({
  getOrCreateCompositeCache: (...args: unknown[]) => mockGetOrCreateCompositeCache(...args),
}));
vi.mock("@/lib/core/limits", () => ({
  assertModelAllowedForUser: (...args: unknown[]) => mockAssertModelAllowedForUser(...args),
  getUserLimits: (...args: unknown[]) => mockGetUserLimits(...args),
}));
vi.mock("@/lib/features/chat/messages", () => ({
  saveMessage: (...args: unknown[]) => mockSaveMessage(...args),
  upsertMessage: (...args: unknown[]) => mockUpsertMessage(...args),
}));
vi.mock("@/lib/features/files/fileService.server", () => ({
  linkFilesToMessage: (...args: unknown[]) => mockLinkFilesToMessage(...args),
  listFiles: (...args: unknown[]) => mockListFiles(...args),
}));
vi.mock("@/lib/features/chat/conversations", () => ({
  setConversationAutoTitle: vi.fn().mockResolvedValue(undefined),
}));
const mockGetUserByokStatus = vi.fn().mockResolvedValue({
  configured: false,
  keyHint: null,
  updatedAt: null,
});
vi.mock("@/lib/features/byok/byokVault.server", () => ({
  getUserByokStatus: (...args: unknown[]) => mockGetUserByokStatus(...args),
  resolveUserByokKey: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/features/gems/gems", () => ({
  getGemInstructionsForConversation: (...args: unknown[]) =>
    mockGetGemInstructionsForConversation(...args),
}));
vi.mock("@/lib/features/personas/personas", () => ({
  getPersonaInstructionsForConversation: (...args: unknown[]) =>
    mockGetPersonaInstructionsForConversation(...args),
}));
vi.mock("@/lib/features/projects/ragContext.server", () => ({
  buildRAGContext: (...args: unknown[]) => mockBuildRAGContext(...args),
  applyRAGContext: (
    sys: string,
    contents: Array<{ role: string; parts: unknown[] }>,
    ragContext: { ragEnabled: boolean; contextChunks: string }
  ) => {
    if (!ragContext.ragEnabled) return { sysPrompt: sys, contents };
    if (!ragContext.contextChunks) {
      return { sysPrompt: `${sys}\n[RAG_EMPTY_HIT_NOTICE]`, contents };
    }
    const updated = contents.map((c) => ({ role: c.role, parts: [...c.parts] }));
    const lastUser = updated.at(-1);
    if (lastUser) lastUser.parts = [{ text: ragContext.contextChunks }, ...lastUser.parts];
    return { sysPrompt: `${sys}\n[RAG_UNTRUSTED_DATA_GUARD]`, contents: updated };
  },
}));
vi.mock("@/lib/core/autoTitleEngine", () => ({
  generateOptimisticTitle: vi.fn().mockResolvedValue(null),
  generateFinalTitle: vi.fn().mockResolvedValue(null),
}));
vi.mock("./conversationLoader", () => ({
  loadOrCreateConversation: (...args: unknown[]) => mockLoadOrCreateConversation(...args),
  handleMessageTruncation: (...args: unknown[]) => mockHandleMessageTruncation(...args),
}));
vi.mock("@/lib/core/strataQueue", () => ({
  getStrataAdmission: () => mockGetStrataAdmission(),
}));
vi.mock("@/lib/features/chat/googleDocsResolver.server", () => ({
  resolveGoogleWorkspaceLinks: (...args: unknown[]) => mockResolveGoogleWorkspaceLinks(...args),
  cleanupTempGeminiFiles: (...args: unknown[]) => mockCleanupTempGeminiFiles(...args),
}));
vi.mock("./contextBuilder", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./contextBuilder")>();
  return {
    ...actual,
    buildMessageContext: (...args: unknown[]) => mockBuildMessageContext(...args),
  };
});
vi.mock("./attachmentProcessor", () => ({
  processAttachments: (...args: unknown[]) => mockProcessAttachments(...args),
}));
vi.mock("./streaming", () => ({
  createChatReadableStream: (...args: unknown[]) => mockCreateChatReadableStream(...args),
  createOpenAICompatibleStream: (...args: unknown[]) => mockCreateOpenAICompatibleStream(...args),
  createOpenUncensoredStream: (...args: unknown[]) => mockCreateOpenUncensoredStream(...args),
  createVeniceStream: (...args: unknown[]) => mockCreateVeniceStream(...args),
  createAnthropicStream: (...args: unknown[]) => mockCreateAnthropicStream(...args),
  createStrataStream: (...args: unknown[]) => mockCreateStrataStream(...args),
}));

import { handleChatStreamCore } from "./chatStreamCore";
import { coreLogger } from "./chatStreamHelpers";
import { ALWAYS_SEARCH_PROTOCOL } from "./contextBuilder";
import { DatabaseError, UserBlockedError } from "@/lib/utils/errors";

function makeReq(body: unknown, headers: Record<string, string> = {}): NextRequest {
  const req = new NextRequest("http://localhost:3000/api/chat-stream", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  // happy-dom strips Fetch-forbidden request headers like "cookie"; expose them to server handler tests
  const cookieHeader = headers.cookie ?? headers.Cookie;
  if (cookieHeader !== undefined && !req.headers.get("cookie")) {
    const origGet = req.headers.get.bind(req.headers);
    vi.spyOn(req.headers, "get").mockImplementation((name: string) =>
      name.toLowerCase() === "cookie" ? cookieHeader : origGet(name)
    );
  }
  return req;
}

describe("chatStreamCore (TC-W1-03, TC-W1-08, TC-W1-09)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("WEB_SEARCH_ENABLED", "true");
    // Isolate legacy suites from Decisions API; new Decisions suite enables it explicitly
    vi.stubEnv("DECISIONS_API_ENABLED", "0");
    mockSaveMessage.mockResolvedValue({ id: "u-msg-1" });
    mockUpsertMessage.mockResolvedValue({ message: { id: "a-msg-1" } });
    mockLinkFilesToMessage.mockResolvedValue(undefined);
    mockHandleMessageTruncation.mockResolvedValue(undefined);
    mockListFiles.mockResolvedValue([]);
    mockAssertModelAllowedForUser.mockResolvedValue(undefined);
    mockGetUserLimits.mockResolvedValue({
      rank: "pro",
      daily_message_limit: 500,
      max_file_size_mb: 50,
      features: { web_search: true, unlimited_gems: true, custom_api_key: true },
      allowed_models: [],
    });
    mockBuildRAGContext.mockResolvedValue({ ragEnabled: false, sources: [], contextText: "" });
    mockGetOrCreateCompositeCache.mockResolvedValue(null);
    mockGetGenAIClient.mockReturnValue({ models: { generateContentStream: vi.fn() } });
    mockGetClaudeClient.mockReturnValue({ beta: { messages: { create: vi.fn() } } });
    mockGetGroqClient.mockReturnValue({ chat: { completions: { create: vi.fn() } } });
    mockGetOpenUncensoredClient.mockReturnValue({ chat: { completions: { create: vi.fn() } } });
    mockGetVeniceClient.mockReturnValue({ chat: { completions: { create: vi.fn() } } });
    mockCreateAnthropicStream.mockImplementation(() => new ReadableStream());
    mockCreateChatReadableStream.mockImplementation(() => new ReadableStream());
    mockCreateOpenAICompatibleStream.mockImplementation(() => new ReadableStream());
    mockCreateOpenUncensoredStream.mockImplementation(() => new ReadableStream());
    mockCreateVeniceStream.mockImplementation(() => new ReadableStream());
    mockCreateStrataStream.mockImplementation(() => new ReadableStream());
    mockGetStrataAdmission.mockReturnValue({ ok: true });
    mockGetGemInstructionsForConversation.mockResolvedValue("");
    mockGetPersonaInstructionsForConversation.mockResolvedValue("");
    mockBuildMessageContext.mockResolvedValue({
      contextMessages: [{ role: "user", content: "Hello" }],
      contents: [{ role: "user", parts: [{ text: "Hello" }] }],
      contentsMeta: [{ messageId: "u-msg-1" }],
      currentTokenCount: 20,
    });
    mockProcessAttachments.mockImplementation(async (_u, _c, contents, sysPrompt) => ({
      contents,
      sysPrompt,
    }));
    mockResolveGoogleWorkspaceLinks.mockImplementation(
      async ({ contents, sysPrompt }: { contents: unknown[]; sysPrompt: string }) => ({
        contents,
        sysPrompt,
        urlContext: [],
        tempGeminiFileNames: [],
        resolvedCount: 0,
      })
    );
    mockCleanupTempGeminiFiles.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("TC-W1-09: returns 400 VALIDATION_ERROR with Zod v4 .issues[0] details and handles invalid JSON", async () => {
    const badJsonRes = await handleChatStreamCore({
      req: makeReq("{not-valid-json"),
      userId: "user@example.com",
    });
    expect(badJsonRes.status).toBe(400);
    const badJson = await badJsonRes.json();
    expect(badJson.error.code).toBe("VALIDATION_ERROR");

    const invalidSchemaRes = await handleChatStreamCore({
      req: makeReq({ content: "" }),
      userId: "user@example.com",
    });
    expect(invalidSchemaRes.status).toBe(400);
    const invalidJson = await invalidSchemaRes.json();
    expect(invalidJson.error.code).toBe("VALIDATION_ERROR");
    expect(invalidJson.error.message).toContain("content");
  });

  it("TC-W1-08: routes claude-sonnet-5-5 to Direct Anthropic when ANTHROPIC_API_KEY is set without calling getGenAIClient or getOpenRouterClient", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-key");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    mockGetGenAIClient.mockImplementation(() => {
      throw new Error("GEMINI_API_KEY missing");
    });
    mockGetOpenRouterClient.mockImplementation(() => {
      throw new Error("OPENROUTER_API_KEY missing");
    });
    mockLoadOrCreateConversation.mockResolvedValue({
      conversation: { id: "conv-1", gemId: null },
      conversationId: "conv-1",
      isNew: false,
      isUntitled: false,
      shouldGenerateTitle: false,
      requestedModel: "claude-sonnet-5-5",
      model: "claude-sonnet-5-5",
      modelLimitTokens: 1_000_000,
    });

    const res = await handleChatStreamCore({
      req: makeReq({ content: "Hello Claude" }),
      userId: "user@example.com",
    });

    expect(res.status).toBe(200);
    expect(mockGetClaudeClient).toHaveBeenCalledTimes(1);
    expect(mockCreateAnthropicStream).toHaveBeenCalledWith(
      expect.objectContaining({ model: "claude-sonnet-5-5" })
    );
    expect(mockGetGenAIClient).not.toHaveBeenCalled();
    expect(mockGetOpenRouterClient).not.toHaveBeenCalled();
  });

  it("TC-MC-05: routes openai/gpt-oss-120b to Groq client and NEVER calls getOpenRouterClient or getGenAIClient", async () => {
    mockLoadOrCreateConversation.mockResolvedValue({
      conversation: { id: "conv-groq", gemId: null },
      conversationId: "conv-groq",
      isNew: false,
      isUntitled: false,
      shouldGenerateTitle: false,
      requestedModel: "openai/gpt-oss-120b",
      model: "openai/gpt-oss-120b",
      modelLimitTokens: 131_072,
    });

    const res = await handleChatStreamCore({
      req: makeReq({ content: "Hello Groq", thinkingLevel: "xhigh" }),
      userId: "user@example.com",
    });

    expect(res.status).toBe(200);
    expect(mockGetGroqClient).toHaveBeenCalledTimes(1);
    expect(mockCreateOpenAICompatibleStream).toHaveBeenCalledWith(
      expect.objectContaining({ model: "openai/gpt-oss-120b" })
    );
    expect(mockGetOpenRouterClient).not.toHaveBeenCalled();
    expect(mockGetGenAIClient).not.toHaveBeenCalled();
  });

  it("WP-01 & TC-OU-06: routes OpenUncensored models to getOpenUncensoredClient and returns 500 CONFIG_ERROR when key missing", async () => {
    mockLoadOrCreateConversation.mockResolvedValue({
      conversation: { id: "conv-ou", gemId: null },
      conversationId: "conv-ou",
      isNew: false,
      isUntitled: false,
      shouldGenerateTitle: false,
      requestedModel: "deepseek-v4.1-flash-1214-uncensored-thinking",
      model: "deepseek-v4.1-flash-1214-uncensored-thinking",
      modelLimitTokens: 1_048_576,
    });

    const res = await handleChatStreamCore({
      req: makeReq({ content: "Write a chapter" }),
      userId: "pro@example.com",
    });

    expect(res.status).toBe(200);
    expect(mockGetOpenUncensoredClient).toHaveBeenCalledTimes(1);
    expect(mockCreateOpenUncensoredStream).toHaveBeenCalledWith(
      expect.objectContaining({ model: "deepseek-v4.1-flash-1214-uncensored-thinking" })
    );
    expect(mockGetOpenRouterClient).not.toHaveBeenCalled();
    expect(mockGetGenAIClient).not.toHaveBeenCalled();

    // Missing OPENUNCENSORED_API_KEY -> 500 CONFIG_ERROR
    mockGetOpenUncensoredClient.mockImplementationOnce(() => {
      throw new Error("Missing OPENUNCENSORED_API_KEY environment variable");
    });
    const errRes = await handleChatStreamCore({
      req: makeReq({ content: "Write again" }),
      userId: "pro@example.com",
    });
    expect(errRes.status).toBe(500);
    const errJson = await errRes.json();
    expect(errJson.error?.code).toBe("CONFIG_ERROR");
  });

  it("WP-01: routes Venice AI models to getVeniceClient / createVeniceStream and returns 500 CONFIG_ERROR when key missing", async () => {
    vi.stubEnv("VENICE_API_KEY", "VENICE-test-key-12345");
    mockLoadOrCreateConversation.mockResolvedValue({
      conversation: { id: "conv-vn", gemId: null },
      conversationId: "conv-vn",
      isNew: false,
      isUntitled: false,
      shouldGenerateTitle: false,
      requestedModel: "venice-uncensored-1-2",
      model: "venice-uncensored-1-2",
      modelLimitTokens: 128_000,
    });

    const res = await handleChatStreamCore({
      req: makeReq({ content: "Search the web" }),
      userId: "pro@example.com",
    });

    expect(res.status).toBe(200);
    expect(mockGetVeniceClient).toHaveBeenCalledTimes(1);
    expect(mockCreateVeniceStream).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "venice-uncensored-1-2",
        veniceTools: expect.any(Array),
      })
    );

    mockGetVeniceClient.mockImplementationOnce(() => {
      throw new Error("Missing VENICE_API_KEY environment variable");
    });
    const errRes = await handleChatStreamCore({
      req: makeReq({ content: "Retry" }),
      userId: "pro@example.com",
    });
    expect(errRes.status).toBe(500);
    expect((await errRes.json()).error?.code).toBe("CONFIG_ERROR");
  });

  it("TC-W1-08: blocks web search privilege escalation via cookie when user rank features.web_search is false", async () => {
    mockGetUserLimits.mockResolvedValueOnce({
      rank: "basic",
      daily_message_limit: 50,
      max_file_size_mb: 10,
      features: { web_search: false, unlimited_gems: false, custom_api_key: false },
      allowed_models: [],
    });
    mockLoadOrCreateConversation.mockResolvedValue({
      conversation: { id: "conv-1", gemId: null },
      conversationId: "conv-1",
      isNew: false,
      isUntitled: false,
      shouldGenerateTitle: false,
      requestedModel: "gemini-3-flash-preview",
      model: "gemini-3-flash-preview",
      modelLimitTokens: 1_000_000,
    });

    const res = await handleChatStreamCore({
      req: makeReq({ content: "Search the web" }, { cookie: "webSearchEnabled=1; alwaysSearch=1" }),
      userId: "basic@example.com",
    });

    expect(res.status).toBe(200);
    const geminiCall = mockCreateChatReadableStream.mock.calls[0][0] as {
      tools: Array<Record<string, unknown>>;
      enableWebSearch: boolean;
    };
    expect(geminiCall.enableWebSearch).toBe(false);
    expect(geminiCall.tools).not.toContainEqual({ googleSearch: {} });
  });

  it("TC-W1-03: passes userId to getOrCreateCompositeCache when no RAG sources and skips composite cache when ragSources.length > 0", async () => {
    mockLoadOrCreateConversation.mockResolvedValue({
      conversation: { id: "conv-1", gemId: null },
      conversationId: "conv-1",
      isNew: false,
      isUntitled: false,
      shouldGenerateTitle: false,
      requestedModel: "gemini-3-flash-preview",
      model: "gemini-3-flash-preview",
      modelLimitTokens: 1_000_000,
    });

    // Without RAG: composite cache is called with userId
    await handleChatStreamCore({
      req: makeReq({ content: "No RAG question" }),
      userId: "tenant-a@example.com",
    });
    expect(mockGetOrCreateCompositeCache).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "tenant-a@example.com" })
    );

    // With RAG: composite cache must be skipped
    mockGetOrCreateCompositeCache.mockClear();
    mockBuildRAGContext.mockResolvedValueOnce({
      ragEnabled: true,
      sources: [{ filename: "kb.md", documentId: "d1", chunkId: "c1", similarity: 0.9 }],
      contextText: "Private KB text",
    });

    await handleChatStreamCore({
      req: makeReq({ content: "RAG question" }),
      userId: "tenant-a@example.com",
    });
    expect(mockGetOrCreateCompositeCache).not.toHaveBeenCalled();
  });

  it("TC-W2A-16 & NP-08: fetches getUserLimits once BEFORE loadOrCreateConversation (no orphan conversation on 403/503) and passes preloaded limits", async () => {
    // 1. When getUserLimits rejects with UserBlockedError -> loadOrCreateConversation MUST NOT run
    mockGetUserLimits.mockRejectedValueOnce(new UserBlockedError());

    await expect(
      handleChatStreamCore({
        req: makeReq({ content: "Blocked user message" }),
        userId: "blocked@example.com",
      })
    ).rejects.toBeInstanceOf(UserBlockedError);
    expect(mockLoadOrCreateConversation).not.toHaveBeenCalled();

    // 2. Normal flow: getUserLimits called only ONCE and passed into assertModelAllowedForUser
    vi.clearAllMocks();
    const limitsObj = {
      rank: "pro",
      daily_message_limit: 500,
      max_file_size_mb: 50,
      features: { web_search: true, unlimited_gems: true, custom_api_key: true },
      allowed_models: [],
    };
    mockGetUserLimits.mockResolvedValueOnce(limitsObj);
    mockLoadOrCreateConversation.mockResolvedValueOnce({
      conversation: { id: "conv-1", gemId: null, personaId: null, projectId: null },
      conversationId: "conv-1",
      isNew: false,
      isUntitled: false,
      shouldGenerateTitle: false,
      requestedModel: "gemini-3-flash-preview",
      model: "gemini-3-flash-preview",
      modelLimitTokens: 1_000_000,
    });

    const res = await handleChatStreamCore({
      req: makeReq({ content: "Normal message" }),
      userId: "pro@example.com",
    });
    expect(res.status).toBe(200);
    expect(mockGetUserLimits).toHaveBeenCalledTimes(1);
    expect(mockAssertModelAllowedForUser).toHaveBeenCalledWith(
      "pro@example.com",
      "gemini-3-flash-preview",
      limitsObj
    );
  });

  describe("Google Workspace orchestration & Strata Local token budget (TC-CL-04)", () => {
    it("forwards initialUrlContext & onStreamFinally to Gemini and cleans up temp files if Gemini init fails", async () => {
      mockLoadOrCreateConversation.mockResolvedValue({
        conversation: { id: "conv-1", gemId: null },
        conversationId: "conv-1",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-4-neon",
        model: "gemini-4-neon",
        modelLimitTokens: 1_048_576,
      });

      const resolvedUrlContext = [
        {
          retrievedUrl: "https://docs.google.com/document/d/1CoreTestDoc1234567/edit",
          status: "GOOGLE_DOC_PDF",
        },
      ];
      mockResolveGoogleWorkspaceLinks.mockResolvedValueOnce({
        contents: [{ role: "user", parts: [{ text: "Resolved" }] }],
        sysPrompt: "Guarded sysPrompt",
        urlContext: resolvedUrlContext,
        tempGeminiFileNames: ["files/tmp-core-1"],
        resolvedCount: 1,
      });

      const okRes = await handleChatStreamCore({
        req: makeReq({
          content: "Check https://docs.google.com/document/d/1CoreTestDoc1234567/edit",
        }),
        userId: "u@example.com",
      });
      expect(okRes.status).toBe(200);
      const geminiArgs = mockCreateChatReadableStream.mock.calls[0][0] as {
        initialUrlContext?: unknown[];
        onStreamFinally?: () => Promise<void>;
      };
      expect(geminiArgs.initialUrlContext).toEqual(resolvedUrlContext);
      expect(typeof geminiArgs.onStreamFinally).toBe("function");
      await geminiArgs.onStreamFinally!();
      expect(mockCleanupTempGeminiFiles).toHaveBeenCalledWith(["files/tmp-core-1"]);

      // Provider init failure -> cleans up tempGeminiFileNames immediately
      mockCleanupTempGeminiFiles.mockClear();
      mockResolveGoogleWorkspaceLinks.mockResolvedValueOnce({
        contents: [{ role: "user", parts: [{ text: "Resolved" }] }],
        sysPrompt: "Guarded sysPrompt",
        urlContext: resolvedUrlContext,
        tempGeminiFileNames: ["files/tmp-init-fail"],
        resolvedCount: 1,
      });
      mockGetGenAIClient.mockImplementationOnce(() => {
        throw new Error("Missing GEMINI_API_KEY");
      });

      const failRes = await handleChatStreamCore({
        req: makeReq({ content: "Check doc" }),
        userId: "u@example.com",
      });
      expect(failRes.status).toBe(500);
      expect(mockCleanupTempGeminiFiles).toHaveBeenCalledWith(["files/tmp-init-fail"]);
    });

    it("computes Strata Local doc budget from current turn only (long 25K history still gets >5000 tokens; Turn 1 high thinking + 10K attachment clamps budget safely)", async () => {
      mockLoadOrCreateConversation.mockResolvedValue({
        conversation: { id: "conv-local", gemId: null },
        conversationId: "conv-local",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "strata-local",
        model: "strata-local",
        modelLimitTokens: 32_768,
      });

      // Case A: Long history (currentTokenCount = 25000) with short current turn -> MUST keep positive doc budget > 5000
      mockBuildMessageContext.mockResolvedValueOnce({
        contextMessages: [{ role: "user", content: "Old history" }],
        contents: [
          { role: "user", parts: [{ text: "A".repeat(80_000) }] },
          { role: "model", parts: [{ text: "Old answer" }] },
          { role: "user", parts: [{ text: "Read this Google Doc link" }] },
        ],
        contentsMeta: [{ messageId: "m1" }, { messageId: "m2" }, { messageId: "m3" }],
        currentTokenCount: 25_000,
      });

      await handleChatStreamCore({
        req: makeReq({ content: "Read this Google Doc link", thinkingLevel: "low" }),
        userId: "u@example.com",
      });

      const callA = mockResolveGoogleWorkspaceLinks.mock.calls[0][0] as {
        remainingTokens: number;
        isLocalModel: boolean;
      };
      expect(callA.isLocalModel).toBe(true);
      expect(callA.remainingTokens).toBeGreaterThan(5000);

      // Case B: Turn 1 with thinkingLevel="high" (promptBudgetTokens = 15864 -> /1.25 = 12691) + large ~10K token attachment
      mockResolveGoogleWorkspaceLinks.mockClear();
      mockBuildMessageContext.mockResolvedValueOnce({
        contextMessages: [{ role: "user", content: "Check doc" }],
        contents: [{ role: "user", parts: [{ text: "Check doc" }] }],
        contentsMeta: [{ messageId: "m1" }],
        currentTokenCount: 100,
      });
      mockProcessAttachments.mockResolvedValueOnce({
        contents: [
          {
            role: "user",
            parts: [{ text: "A".repeat(36_000) }, { text: "Check doc" }], // ~9900 tokens
          },
        ],
        sysPrompt: "Sys",
      });

      await handleChatStreamCore({
        req: makeReq({ content: "Check doc", thinkingLevel: "high" }),
        userId: "u@example.com",
      });

      const callB = mockResolveGoogleWorkspaceLinks.mock.calls[0][0] as {
        remainingTokens: number;
      };
      // Safe ceiling is floor(15864 / 1.25) = 12691; subtracting ~9900 attachment + chartProtocol + 1024 buffer leaves < 2000 tokens (never overflows!)
      expect(callB.remainingTokens).toBeLessThan(2000);
      expect(callB.remainingTokens).toBeGreaterThanOrEqual(0);
    });
  });

  describe("GEM system prompt injection & error observability (TC-GEM-03, NP-03)", () => {
    const gemConvContext = {
      conversation: { id: "conv-gem", gemId: "gem-1", personaId: null, projectId: null },
      conversationId: "conv-gem",
      isNew: false,
      isUntitled: false,
      shouldGenerateTitle: false,
      requestedModel: "gemini-3-flash-preview",
      model: "gemini-3-flash-preview",
      modelLimitTokens: 1_000_000,
    };

    it("TC-GEM-03(a): wraps loaded GEM instructions in <task_instructions> with empty gemMeta.error", async () => {
      mockLoadOrCreateConversation.mockResolvedValueOnce(gemConvContext);
      mockGetGemInstructionsForConversation.mockResolvedValueOnce("Act as tutor");

      const res = await handleChatStreamCore({
        req: makeReq({ content: "Teach me" }),
        userId: "user@example.com",
      });

      expect(res.status).toBe(200);
      const streamCall = mockCreateChatReadableStream.mock.calls[0][0] as {
        sysPrompt: string;
        gemMeta: {
          gemId: string | null;
          hasSystemInstruction: boolean;
          systemInstructionChars: number;
          error: string;
        };
      };
      expect(streamCall.sysPrompt).toContain(
        "<task_instructions>\nAct as tutor\n</task_instructions>"
      );
      expect(streamCall.gemMeta).toEqual({
        gemId: "gem-1",
        hasSystemInstruction: true,
        systemInstructionChars: "<task_instructions>\nAct as tutor\n</task_instructions>".length,
        error: "",
      });
    });

    it("TC-GEM-03(b,c) & NP-03: logs full GEM load error on server, sanitizes gemMeta.error in production, and guarantees non-empty error on empty Error message", async () => {
      const errorSpy = vi.spyOn(coreLogger, "error").mockImplementation(() => {});

      try {
        // 1. Non-production: exposes diagnostic message and logs server error (non-blocking 200)
        vi.stubEnv("NODE_ENV", "test");
        mockLoadOrCreateConversation.mockResolvedValueOnce(gemConvContext);
        mockGetGemInstructionsForConversation.mockRejectedValueOnce(
          new DatabaseError("column gems.foo does not exist")
        );

        const devRes = await handleChatStreamCore({
          req: makeReq({ content: "Hi" }),
          userId: "user@example.com",
        });
        expect(devRes.status).toBe(200);
        const devCall = mockCreateChatReadableStream.mock.calls[0][0] as {
          gemMeta: { gemId: string | null; hasSystemInstruction: boolean; error: string };
        };
        expect(devCall.gemMeta.gemId).toBe("gem-1");
        expect(devCall.gemMeta.hasSystemInstruction).toBe(false);
        expect(devCall.gemMeta.error).toBe("column gems.foo does not exist");
        expect(errorSpy).toHaveBeenCalledWith(
          expect.stringContaining("[GEM LOAD FAILED]"),
          "column gems.foo does not exist"
        );

        // 2. Production (NP-03): sanitizes gemMeta.error to "GEM_LOAD_FAILED" without leaking DB schema
        errorSpy.mockClear();
        mockCreateChatReadableStream.mockClear();
        vi.stubEnv("NODE_ENV", "production");
        mockLoadOrCreateConversation.mockResolvedValueOnce(gemConvContext);
        mockGetGemInstructionsForConversation.mockRejectedValueOnce(
          new DatabaseError("column gems.foo does not exist")
        );

        const prodRes = await handleChatStreamCore({
          req: makeReq({ content: "Hi in prod" }),
          userId: "user@example.com",
        });
        expect(prodRes.status).toBe(200);
        const prodCall = mockCreateChatReadableStream.mock.calls[0][0] as {
          gemMeta: { error: string };
        };
        expect(prodCall.gemMeta.error).toBe("GEM_LOAD_FAILED");
        expect(prodCall.gemMeta.error).not.toContain("column");
        expect(prodCall.gemMeta.error).not.toContain("gems");
        expect(errorSpy).toHaveBeenCalledWith(
          expect.stringContaining("[GEM LOAD FAILED]"),
          "column gems.foo does not exist"
        );

        // 3. Empty Error("") message in non-production -> still yields non-empty "GEM_LOAD_FAILED"
        errorSpy.mockClear();
        mockCreateChatReadableStream.mockClear();
        vi.stubEnv("NODE_ENV", "test");
        mockLoadOrCreateConversation.mockResolvedValueOnce(gemConvContext);
        mockGetGemInstructionsForConversation.mockRejectedValueOnce(new Error(""));

        const emptyErrRes = await handleChatStreamCore({
          req: makeReq({ content: "Hi empty err" }),
          userId: "user@example.com",
        });
        expect(emptyErrRes.status).toBe(200);
        const emptyErrCall = mockCreateChatReadableStream.mock.calls[0][0] as {
          gemMeta: { error: string };
        };
        expect(emptyErrCall.gemMeta.error).toBe("GEM_LOAD_FAILED");
        expect(errorSpy).toHaveBeenCalledTimes(1);
      } finally {
        errorSpy.mockRestore();
      }
    });
  });

  describe("System Prompt Budget & Always Search Protocol (TC-CORE-01..06)", () => {
    it("TC-CORE-01: preserves 35K GEM + 10K Persona intact on Gemini cloud without truncation warning", async () => {
      const warnSpy = vi.spyOn(coreLogger, "warn").mockImplementation(() => {});
      try {
        const gemPrompt = "G".repeat(35_000);
        const personaPrompt = "P".repeat(10_000);
        mockGetGemInstructionsForConversation.mockResolvedValueOnce(gemPrompt);
        mockGetPersonaInstructionsForConversation.mockResolvedValueOnce(personaPrompt);
        mockLoadOrCreateConversation.mockResolvedValueOnce({
          conversation: { id: "conv-cloud", gemId: "gem-1", personaId: "persona-1" },
          conversationId: "conv-cloud",
          isNew: false,
          isUntitled: false,
          shouldGenerateTitle: false,
          requestedModel: "gemini-3.5-flash-lite",
          model: "gemini-3.5-flash-lite",
          modelLimitTokens: 1_048_576,
        });

        const res = await handleChatStreamCore({
          req: makeReq({ content: "Hello cloud" }),
          userId: "user@example.com",
        });

        expect(res.status).toBe(200);
        const geminiCall = mockCreateChatReadableStream.mock.calls[0][0] as {
          sysPrompt: string;
          gemMeta: { systemInstructionChars: number };
        };
        expect(geminiCall.sysPrompt).toContain(
          `<task_instructions>\n${gemPrompt}\n</task_instructions>`
        );
        expect(geminiCall.sysPrompt).toContain(
          `<style_preferences>\n${personaPrompt}\n</style_preferences>`
        );
        expect(geminiCall.gemMeta.systemInstructionChars).toBe(45_084);
        expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining("[PROMPT BUDGET]"));
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("TC-CORE-02: caps Strata Local system prompt at 12,000 chars with intact XML closing tag and accurate log", async () => {
      const warnSpy = vi.spyOn(coreLogger, "warn").mockImplementation(() => {});
      try {
        mockGetGemInstructionsForConversation.mockResolvedValueOnce("G".repeat(20_000));
        mockGetPersonaInstructionsForConversation.mockResolvedValueOnce("");
        mockLoadOrCreateConversation.mockResolvedValueOnce({
          conversation: { id: "conv-local", gemId: "gem-big" },
          conversationId: "conv-local",
          isNew: false,
          isUntitled: false,
          shouldGenerateTitle: false,
          requestedModel: "strata-local",
          model: "strata-local",
          modelLimitTokens: 32_768,
        });

        const res = await handleChatStreamCore({
          req: makeReq({ content: "Hello local", model: "strata-local" }),
          userId: "user@example.com",
        });

        expect(res.status).toBe(200);
        const strataCall = mockCreateStrataStream.mock.calls[0][0] as {
          sysPrompt: string;
          gemMeta: { systemInstructionChars: number };
        };
        expect(strataCall.gemMeta.systemInstructionChars).toBeLessThanOrEqual(12_000);
        expect(strataCall.sysPrompt).toContain("\n[...truncated]\n</task_instructions>");
        expect(warnSpy).toHaveBeenCalledTimes(1);
        const logMsg = String(warnSpy.mock.calls[0][0]);
        expect(logMsg).toContain("[PROMPT BUDGET]");
        expect(logMsg).toContain("12000");
        expect(logMsg).toContain("local");
        expect(logMsg).toContain("strata-local");
        expect(logMsg).toContain("truncated GEM");
        expect(logMsg).not.toContain("Truncating persona");
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("TC-CORE-03: appends ALWAYS_SEARCH_PROTOCOL for Gemini Native after budget and passes it to both composite cache and stream without altering gemMeta", async () => {
      const gemPrompt = "G".repeat(49_950);
      mockGetGemInstructionsForConversation.mockResolvedValueOnce(gemPrompt);
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "conv-always", gemId: "gem-full" },
        conversationId: "conv-always",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-3.5-flash-lite",
        model: "gemini-3.5-flash-lite",
        modelLimitTokens: 1_048_576,
      });

      const res = await handleChatStreamCore({
        req: makeReq({ content: "Latest news?" }, { cookie: "webSearchEnabled=1; alwaysSearch=1" }),
        userId: "user@example.com",
      });

      expect(res.status).toBe(200);
      const cacheCall = mockGetOrCreateCompositeCache.mock.calls[0][0] as {
        systemInstruction: string;
      };
      const geminiCall = mockCreateChatReadableStream.mock.calls[0][0] as {
        sysPrompt: string;
        tools: Array<Record<string, unknown>>;
        gemMeta: { systemInstructionChars: number };
      };
      expect(geminiCall.tools).toContainEqual({ googleSearch: {} });
      expect(cacheCall.systemInstruction).toContain(ALWAYS_SEARCH_PROTOCOL.trim());
      expect(geminiCall.sysPrompt).toContain(ALWAYS_SEARCH_PROTOCOL.trim());
      // gemMeta.systemInstructionChars counts ONLY GEM+Persona base prompt (49,950 + 41 XML wrapper = 49,991)
      expect(geminiCall.gemMeta.systemInstructionChars).toBe(49_991);
    });

    it("TC-CORE-04 (NP-01): omits ALWAYS_SEARCH_PROTOCOL when alwaysSearch=0 and blocks stale web=0&always=1", async () => {
      const baseConv = {
        conversation: { id: "conv-ws", gemId: null },
        conversationId: "conv-ws",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-3.5-flash-lite",
        model: "gemini-3.5-flash-lite",
        modelLimitTokens: 1_048_576,
      };

      // (a) webSearchEnabled=1; alwaysSearch=0 => googleSearch ON, no ALWAYS_SEARCH_PROTOCOL
      mockLoadOrCreateConversation.mockResolvedValueOnce(baseConv);
      await handleChatStreamCore({
        req: makeReq(
          { content: "Check weather" },
          { cookie: "webSearchEnabled=1; alwaysSearch=0" }
        ),
        userId: "user@example.com",
      });
      const callA = mockCreateChatReadableStream.mock.calls[0][0] as {
        sysPrompt: string;
        tools: Array<Record<string, unknown>>;
        enableWebSearch: boolean;
      };
      expect(callA.enableWebSearch).toBe(true);
      expect(callA.tools).toContainEqual({ googleSearch: {} });
      expect(callA.sysPrompt).not.toContain("[ALWAYS SEARCH PROTOCOL]");

      // (b) stale cookie webSearchEnabled=0; alwaysSearch=1 => both OFF
      mockCreateChatReadableStream.mockClear();
      mockLoadOrCreateConversation.mockResolvedValueOnce(baseConv);
      await handleChatStreamCore({
        req: makeReq({ content: "No search" }, { cookie: "webSearchEnabled=0; alwaysSearch=1" }),
        userId: "user@example.com",
      });
      const callB = mockCreateChatReadableStream.mock.calls[0][0] as {
        sysPrompt: string;
        tools: Array<Record<string, unknown>>;
        enableWebSearch: boolean;
      };
      expect(callB.enableWebSearch).toBe(false);
      expect(callB.tools).not.toContainEqual({ googleSearch: {} });
      expect(callB.sysPrompt).not.toContain("[ALWAYS SEARCH PROTOCOL]");
    });

    it("TC-CORE-05 (NP-03): never injects ALWAYS_SEARCH_PROTOCOL into non-Gemini providers", async () => {
      vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");

      // 1. Direct Anthropic Claude
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "conv-claude", gemId: null },
        conversationId: "conv-claude",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "claude-sonnet-5-5",
        model: "claude-sonnet-5-5",
        modelLimitTokens: 1_000_000,
      });
      await handleChatStreamCore({
        req: makeReq(
          { content: "Hi Claude", model: "claude-sonnet-5-5" },
          { cookie: "webSearchEnabled=1; alwaysSearch=1" }
        ),
        userId: "user@example.com",
      });
      const claudeCall = mockCreateAnthropicStream.mock.calls[0][0] as { sysPrompt: string };
      expect(claudeCall.sysPrompt).not.toContain("[ALWAYS SEARCH PROTOCOL]");

      // 2. Groq OpenAI-compatible
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "conv-groq", gemId: null },
        conversationId: "conv-groq",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "openai/gpt-oss-120b",
        model: "openai/gpt-oss-120b",
        modelLimitTokens: 131_072,
      });
      await handleChatStreamCore({
        req: makeReq(
          { content: "Hi Groq", model: "openai/gpt-oss-120b" },
          { cookie: "webSearchEnabled=1; alwaysSearch=1" }
        ),
        userId: "user@example.com",
      });
      const groqCall = mockCreateOpenAICompatibleStream.mock.calls[0][0] as { sysPrompt: string };
      expect(groqCall.sysPrompt).not.toContain("[ALWAYS SEARCH PROTOCOL]");

      // 3. Strata Local
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "conv-local", gemId: null },
        conversationId: "conv-local",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "strata-local",
        model: "strata-local",
        modelLimitTokens: 32_768,
      });
      await handleChatStreamCore({
        req: makeReq(
          { content: "Hi Local", model: "strata-local" },
          { cookie: "webSearchEnabled=1; alwaysSearch=1" }
        ),
        userId: "user@example.com",
      });
      const strataCall = mockCreateStrataStream.mock.calls[0][0] as { sysPrompt: string };
      expect(strataCall.sysPrompt).not.toContain("[ALWAYS SEARCH PROTOCOL]");
    });

    it("TC-CORE-06 (NP-02): omits googleSearch and ALWAYS_SEARCH_PROTOCOL when user rank denies web_search", async () => {
      mockGetUserLimits.mockResolvedValueOnce({
        rank: "basic",
        daily_message_limit: 50,
        max_file_size_mb: 10,
        features: { web_search: false, unlimited_gems: false, custom_api_key: false },
        allowed_models: [],
      });
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "conv-denied", gemId: null },
        conversationId: "conv-denied",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-3.5-flash-lite",
        model: "gemini-3.5-flash-lite",
        modelLimitTokens: 1_048_576,
      });

      const res = await handleChatStreamCore({
        req: makeReq(
          { content: "Search denied" },
          { cookie: "webSearchEnabled=1; alwaysSearch=1" }
        ),
        userId: "basic@example.com",
      });

      expect(res.status).toBe(200);
      const geminiCall = mockCreateChatReadableStream.mock.calls[0][0] as {
        sysPrompt: string;
        tools: Array<Record<string, unknown>>;
        enableWebSearch: boolean;
      };
      expect(geminiCall.enableWebSearch).toBe(false);
      expect(geminiCall.tools).not.toContainEqual({ googleSearch: {} });
      expect(geminiCall.sysPrompt).not.toContain("[ALWAYS SEARCH PROTOCOL]");
    });
  });

  describe("Decisions API — Auto Router, Smart Web Search & Abort Guard (TC-ROUTE-05/07/08, NP-12)", () => {
    beforeEach(() => {
      vi.stubEnv("DECISIONS_API_ENABLED", "1");
      vi.stubEnv("GEMINI_API_KEY", "test-gemini-key");
      vi.stubEnv("OPENROUTER_API_KEY", "test-openrouter-key");
    });

    it("TC-ROUTE-05: routes to gemini-4-neon, emits canonical modelMeta.model + autoRoute, and persists meta.autoRoute", async () => {
      const mockDecisionsCreate = vi.fn().mockResolvedValue({
        answers: {
          task_tier: {
            type: "choice",
            choice: "deep_reasoning",
            probabilities: { deep_reasoning: 0.93 },
            confidence: 0.93,
          },
          complexity: {
            type: "score",
            score: 2.7,
            probabilities: { "3": 0.7 },
            legend: { "3": "deep" },
            confidence: 0.7,
          },
          needs_web_search: { type: "noul", noul: 0.1, confidence: 0.9 },
        },
      });
      mockGetGenAIClient.mockReturnValue({
        models: { generateContentStream: vi.fn() },
        decisions: { create: mockDecisionsCreate },
      });
      mockGetUserLimits.mockResolvedValueOnce({
        rank: "pro",
        daily_message_limit: 500,
        max_file_size_mb: 50,
        features: { web_search: true, unlimited_gems: true, custom_api_key: true },
        allowed_models: ["gemini-3.5-flash-lite", "gemini-4-neon", "claude-sonnet-5-5"],
      });
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "conv-route-1", gemId: null },
        conversationId: "conv-route-1",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-3.5-flash-lite",
        model: "gemini-3.5-flash-lite",
        modelLimitTokens: 1_048_576,
      });

      const res = await handleChatStreamCore({
        req: makeReq({ content: "Prove P vs NP implications", autoRoute: true }),
        userId: "pro@example.com",
      });

      expect(res.status).toBe(200);
      expect(mockListFiles).toHaveBeenCalledWith({
        userId: "pro@example.com",
        conversationId: "conv-route-1",
      });
      expect(mockAssertModelAllowedForUser).toHaveBeenCalledWith(
        "pro@example.com",
        "gemini-4-neon",
        expect.any(Object)
      );

      const streamArg = mockCreateChatReadableStream.mock.calls[0][0] as {
        model: string;
        enableWebSearch: boolean;
        modelMeta: {
          model: string;
          autoRoute?: { routedModel: string; tier: string };
          webSearchSmartSuppressed?: boolean;
        };
        upsertAssistantMessage: (p: {
          conversationId: string;
          userId: string;
          role: string;
          content: string;
          meta?: Record<string, unknown>;
        }) => Promise<unknown>;
      };
      expect(streamArg.model).toBe("gemini-4-neon");
      expect(streamArg.enableWebSearch).toBe(false);
      expect(streamArg.modelMeta.model).toBe("gemini-4-neon");
      expect(streamArg.modelMeta.autoRoute?.routedModel).toBe("gemini-4-neon");
      expect(streamArg.modelMeta.webSearchSmartSuppressed).toBe(true);

      await streamArg.upsertAssistantMessage({
        conversationId: "conv-route-1",
        userId: "pro@example.com",
        role: "assistant",
        content: "Proof sketch",
        meta: { model: "gemini-4-neon" },
      });
      expect(mockUpsertMessage).toHaveBeenCalledWith(
        "pro@example.com",
        "conv-route-1",
        "assistant",
        "Proof sketch",
        expect.objectContaining({
          model: "gemini-4-neon",
          autoRoute: expect.objectContaining({
            routedModel: "gemini-4-neon",
            tier: "deep_reasoning",
          }),
        }),
        undefined
      );
    });

    it("TC-ROUTE-07: skips listFiles when autoRoute is false and fails open when listFiles throws", async () => {
      const mockDecisionsCreate = vi.fn().mockResolvedValue({
        answers: {
          needs_web_search: { type: "noul", noul: 0.1, confidence: 0.9 },
          task_tier: {
            type: "choice",
            choice: "fast",
            probabilities: { fast: 0.9 },
            confidence: 0.9,
          },
          complexity: {
            type: "score",
            score: 0.5,
            probabilities: { "0": 0.8 },
            legend: { "0": "simple" },
            confidence: 0.8,
          },
        },
      });
      mockGetGenAIClient.mockReturnValue({
        models: { generateContentStream: vi.fn() },
        decisions: { create: mockDecisionsCreate },
      });

      // 1. autoRoute false -> zero listFiles calls
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "conv-no-auto", gemId: null },
        conversationId: "conv-no-auto",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-3.5-flash-lite",
        model: "gemini-3.5-flash-lite",
        modelLimitTokens: 1_048_576,
      });
      await handleChatStreamCore({
        req: makeReq({ content: "Hello there", autoRoute: false }),
        userId: "user@example.com",
      });
      expect(mockListFiles).not.toHaveBeenCalled();

      // 2. listFiles rejects -> fail-open, stream still returns 200
      mockListFiles.mockRejectedValueOnce(new DatabaseError("files table down"));
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "conv-list-err", gemId: null },
        conversationId: "conv-list-err",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-3.5-flash-lite",
        model: "gemini-3.5-flash-lite",
        modelLimitTokens: 1_048_576,
      });
      const res = await handleChatStreamCore({
        req: makeReq({ content: "Summarize this", autoRoute: true }),
        userId: "user@example.com",
      });
      expect(res.status).toBe(200);
    });

    it("NP-12: returns 499 immediately without DB truncation or message insert if client aborts during resolveChatTurnDecisions", async () => {
      const ac = new AbortController();
      const mockDecisionsCreate = vi.fn().mockImplementation(async () => {
        ac.abort();
        return null;
      });
      mockGetGenAIClient.mockReturnValue({
        models: { generateContentStream: vi.fn() },
        decisions: { create: mockDecisionsCreate },
      });
      mockGetUserLimits.mockResolvedValueOnce({
        rank: "pro",
        daily_message_limit: 500,
        max_file_size_mb: 50,
        features: { web_search: true, unlimited_gems: true, custom_api_key: true },
        allowed_models: ["gemini-3.5-flash-lite", "gemini-4-neon"],
      });
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "conv-abort", gemId: null },
        conversationId: "conv-abort",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-3.5-flash-lite",
        model: "gemini-3.5-flash-lite",
        modelLimitTokens: 1_048_576,
      });

      const req = new NextRequest("http://localhost:3000/api/chat-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "Cancel me mid-route", autoRoute: true }),
        signal: ac.signal,
      });

      const res = await handleChatStreamCore({ req, userId: "pro@example.com" });

      expect(res.status).toBe(499);
      expect(mockHandleMessageTruncation).not.toHaveBeenCalled();
      expect(mockSaveMessage).not.toHaveBeenCalled();
      expect(mockLinkFilesToMessage).not.toHaveBeenCalled();
      expect(mockCreateChatReadableStream).not.toHaveBeenCalled();
    });

    it("TC-MW-05: uses findLast to pick last user turn in Strata doc budget without mutating contents", async () => {
      mockLoadOrCreateConversation.mockResolvedValue({
        conversation: { id: "conv-local-last", gemId: null },
        conversationId: "conv-local-last",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "strata-local",
        model: "strata-local",
        modelLimitTokens: 32_768,
      });

      const contents = [
        { role: "user", parts: [{ text: "First short message" }] },
        { role: "model", parts: [{ text: "Answer" }] },
        { role: "user", parts: [{ text: "X".repeat(60_000) }] },
      ];
      const snapshotRoles = contents.map((c) => c.role);

      mockBuildMessageContext.mockResolvedValueOnce({
        contextMessages: [{ role: "user", content: "First short message" }],
        contents,
        contentsMeta: [{ messageId: "m1" }, { messageId: "m2" }, { messageId: "m3" }],
        currentTokenCount: 25_000,
      });

      await handleChatStreamCore({
        req: makeReq({ content: "fallback", thinkingLevel: "high" }),
        userId: "u@example.com",
      });

      const call = mockResolveGoogleWorkspaceLinks.mock.calls[0][0] as { remainingTokens: number };
      expect(call.remainingTokens).toBe(0);
      expect(contents.map((c) => c.role)).toEqual(snapshotRoles);
    });

    it("TC-CMP-CHAT-01 & NP-CMP-CHAT-01: enforces ephemeral locks server-side and rejects invalid modelOverride", async () => {
      // Missing conversationId on ephemeral -> 400
      const resNullConv = await handleChatStreamCore({
        req: makeReq({ content: "Compare", ephemeral: true }),
        userId: "pro@example.com",
      });
      expect(resNullConv.status).toBe(400);

      // Invalid virtual modelOverride -> 400
      const resVirtual = await handleChatStreamCore({
        req: makeReq({ content: "Compare", modelOverride: "image-studio" }),
        userId: "pro@example.com",
      });
      expect(resVirtual.status).toBe(400);

      // Valid ephemeral compare request self-locks truncation, user save, auto-title, autoRoute, and upsert
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "550e8400-e29b-41d4-a716-446655440000", gemId: null },
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        isNew: false,
        isUntitled: true,
        shouldGenerateTitle: true,
        requestedModel: "gemini-4-hydrogen",
        model: "gemini-4-hydrogen",
        modelLimitTokens: 1_000_000,
      });

      const resEph = await handleChatStreamCore({
        req: makeReq({
          conversationId: "550e8400-e29b-41d4-a716-446655440000",
          content: "Compare prompt",
          ephemeral: true,
          regenerate: true,
          truncateMessageId: "11111111-1111-4111-8111-111111111111",
          autoRoute: true,
          modelOverride: "gemini-4-hydrogen",
        }),
        userId: "pro@example.com",
      });
      expect(resEph.status).toBe(200);
      expect(mockHandleMessageTruncation).not.toHaveBeenCalled();
      expect(mockSaveMessage).not.toHaveBeenCalled();
      const streamCall = mockCreateChatReadableStream.mock.calls[0]?.[0] as {
        shouldGenerateTitle: boolean;
        upsertAssistantMessage: () => Promise<unknown>;
        setConversationAutoTitle: () => Promise<void>;
      };
      expect(streamCall.shouldGenerateTitle).toBe(false);
      await expect(streamCall.upsertAssistantMessage()).resolves.toBeNull();
      await expect(streamCall.setConversationAutoTitle()).resolves.toBeUndefined();
    });

    it("TC-14: isolates image tool on ephemeral/strata/legacy-gemini-search and fails closed when getUserByokStatus throws", async () => {
      mockGetUserByokStatus.mockClear();
      mockCreateChatReadableStream.mockClear();
      mockCreateStrataStream.mockClear();

      // (a) Ephemeral compare mode: no BYOK check, no generate_image tool/protocol
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "550e8400-e29b-41d4-a716-446655440000", gemId: null },
        conversationId: "550e8400-e29b-41d4-a716-446655440000",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-4-hydrogen",
        model: "gemini-4-hydrogen",
        modelLimitTokens: 1_000_000,
      });
      await handleChatStreamCore({
        req: makeReq({
          conversationId: "550e8400-e29b-41d4-a716-446655440000",
          content: "Compare prompt",
          ephemeral: true,
          modelOverride: "gemini-4-hydrogen",
        }),
        userId: "pro@example.com",
      });
      expect(mockGetUserByokStatus).not.toHaveBeenCalled();
      const ephCall = mockCreateChatReadableStream.mock.calls[0]?.[0] as {
        sysPrompt: string;
        executeTool?: unknown;
      };
      expect(ephCall.executeTool).toBeUndefined();
      expect(ephCall.sysPrompt).not.toContain("<image_generation_tool_protocol>");

      // (b) getUserByokStatus rejects -> fail-closed without 503 outage
      mockCreateChatReadableStream.mockClear();
      mockGetUserByokStatus.mockRejectedValueOnce(new Error("DB timeout"));
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "550e8400-e29b-41d4-a716-446655440001", gemId: null },
        conversationId: "550e8400-e29b-41d4-a716-446655440001",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-4-hydrogen",
        model: "gemini-4-hydrogen",
        modelLimitTokens: 1_000_000,
      });
      const resFailClosed = await handleChatStreamCore({
        req: makeReq({ content: "Hello", model: "gemini-4-hydrogen" }),
        userId: "basic@example.com",
      });
      expect(resFailClosed.status).toBe(200);

      // (c) Gemini 2.5 legacy + webSearch=true -> omits image tool protocol
      vi.stubEnv("WEB_SEARCH_ENABLED", "true");
      mockCreateChatReadableStream.mockClear();
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "550e8400-e29b-41d4-a716-446655440002", gemId: null },
        conversationId: "550e8400-e29b-41d4-a716-446655440002",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-2.5-flash",
        model: "gemini-2.5-flash",
        modelLimitTokens: 1_000_000,
      });
      await handleChatStreamCore({
        req: makeReq({ content: "Search news" }, { cookie: "webSearchEnabled=1" }),
        userId: "pro@example.com",
      });
      const legCall = mockCreateChatReadableStream.mock.calls[0]?.[0] as {
        sysPrompt: string;
        executeTool?: unknown;
      };
      expect(legCall.executeTool).toBeUndefined();
      expect(legCall.sysPrompt).not.toContain("<image_generation_tool_protocol>");
    });
  });

  describe("D1-F04 / D2-F01 / D2-F10 (WP-03, NP-03, WP-05)", () => {
    it("accepts valid chunked ReadableStream and rejects oversized chunked stream with 413 PAYLOAD_TOO_LARGE", async () => {
      const okBytes = new TextEncoder().encode(JSON.stringify({ content: "Chunked ok" }));
      const okStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(okBytes.subarray(0, 8));
          controller.enqueue(okBytes.subarray(8));
          controller.close();
        },
      });
      const okReq = new Request("http://localhost/api/chat-stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: okStream,
        // @ts-expect-error Node fetch Request supports duplex
        duplex: "half",
      }) as unknown as Parameters<typeof handleChatStreamCore>[0]["req"];

      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: { id: "550e8400-e29b-41d4-a716-446655440010", gemId: null },
        conversationId: "550e8400-e29b-41d4-a716-446655440010",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-4-hydrogen",
        model: "gemini-4-hydrogen",
        modelLimitTokens: 1_000_000,
      });
      const okRes = await handleChatStreamCore({ req: okReq, userId: "pro@example.com" });
      expect(okRes.status).toBe(200);

      const bigChunk = new Uint8Array(1024 * 1024 + 128).fill(97);
      const cancelSpy = vi.fn();
      let sent = false;
      const bigStream = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (!sent) {
            sent = true;
            controller.enqueue(bigChunk);
          }
          // Leave stream open so early reader.cancel() invokes cancelSpy
        },
        cancel: cancelSpy,
      });
      const bigReq = {
        headers: new Headers({ "content-type": "application/json" }),
        body: bigStream,
        signal: new AbortController().signal,
      } as unknown as Parameters<typeof handleChatStreamCore>[0]["req"];

      const bigRes = await handleChatStreamCore({ req: bigReq, userId: "pro@example.com" });
      expect(bigRes.status).toBe(413);
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    });

    it("isolates RAG chunks into user message, preserves gemMeta, subtracts RAG tokens, and emits empty-hit notice", async () => {
      const ragChunkText = "X".repeat(400); // ~100 tokens
      mockCreateChatReadableStream.mockClear();
      mockResolveGoogleWorkspaceLinks.mockClear();
      mockGetGemInstructionsForConversation.mockResolvedValueOnce("");
      mockGetPersonaInstructionsForConversation.mockResolvedValueOnce("");
      mockBuildRAGContext.mockResolvedValueOnce({
        ragEnabled: true,
        projectId: "prj-1",
        contextChunks: ragChunkText,
        sources: [{ filename: "a.md", documentId: "d1", chunkId: "c1", similarity: 0.9 }],
      });
      mockProcessAttachments.mockResolvedValueOnce({
        contents: [{ role: "user", parts: [{ text: "Ask RAG" }] }],
        sysPrompt: "",
        remainingTokens: 5000,
      });
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: {
          id: "550e8400-e29b-41d4-a716-446655440011",
          gemId: null,
          projectId: "prj-1",
        },
        conversationId: "550e8400-e29b-41d4-a716-446655440011",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-4-hydrogen",
        model: "gemini-4-hydrogen",
        modelLimitTokens: 1_000_000,
      });

      await handleChatStreamCore({
        req: makeReq({ content: "Ask RAG", model: "gemini-4-hydrogen" }),
        userId: "pro@example.com",
      });

      const ragCall = mockCreateChatReadableStream.mock.calls[0]?.[0] as {
        sysPrompt: string;
        contents: Array<{ role: string; parts: Array<{ text?: string }> }>;
        gemMeta: { hasSystemInstruction: boolean };
      };
      expect(ragCall.sysPrompt).toContain("[RAG_UNTRUSTED_DATA_GUARD]");
      expect(ragCall.sysPrompt).not.toContain(ragChunkText);
      expect(ragCall.contents.at(-1)?.parts[0]?.text).toBe(ragChunkText);
      expect(ragCall.gemMeta.hasSystemInstruction).toBe(false);
      const docsArgs = mockResolveGoogleWorkspaceLinks.mock.calls[0]?.[0] as {
        remainingTokens: number;
      };
      expect(docsArgs.remainingTokens).toBeLessThan(5000);

      // Empty-hit RAG notice (D2-F10)
      mockCreateChatReadableStream.mockClear();
      mockBuildRAGContext.mockResolvedValueOnce({
        ragEnabled: true,
        projectId: "prj-1",
        contextChunks: "",
        sources: [],
      });
      mockLoadOrCreateConversation.mockResolvedValueOnce({
        conversation: {
          id: "550e8400-e29b-41d4-a716-446655440012",
          gemId: null,
          projectId: "prj-1",
        },
        conversationId: "550e8400-e29b-41d4-a716-446655440012",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-4-hydrogen",
        model: "gemini-4-hydrogen",
        modelLimitTokens: 1_000_000,
      });

      await handleChatStreamCore({
        req: makeReq({ content: "Ask empty RAG", model: "gemini-4-hydrogen" }),
        userId: "pro@example.com",
      });
      const emptyCall = mockCreateChatReadableStream.mock.calls[0]?.[0] as { sysPrompt: string };
      expect(emptyCall.sysPrompt).toContain("[RAG_EMPTY_HIT_NOTICE]");
    });

    it("D7-F06: leaves stream unwrapped when callbacks omitted and settles quota hooks when provided", async () => {
      mockLoadOrCreateConversation.mockResolvedValue({
        conversation: { id: "550e8400-e29b-41d4-a716-446655440020", gemId: null },
        conversationId: "550e8400-e29b-41d4-a716-446655440020",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-4-hydrogen",
        model: "gemini-4-hydrogen",
        modelLimitTokens: 1_000_000,
      });
      const encoder = new TextEncoder();
      const preTokenStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode('event: error\ndata: {"message":"fail"}\n\n'));
          controller.close();
        },
      });
      mockCreateChatReadableStream.mockReturnValueOnce(preTokenStream);
      const rawRes = await handleChatStreamCore({
        req: makeReq({ content: "No hooks", model: "gemini-4-hydrogen" }),
        userId: "pro@example.com",
      });
      expect(rawRes.status).toBe(200);
      expect(preTokenStream.locked).toBe(false);

      const onFirstModelOutput = vi.fn();
      const onStreamSettled = vi.fn().mockResolvedValue(undefined);
      mockCreateChatReadableStream.mockReturnValueOnce(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('event: token\ndata: {"token":"Hi"}\n\n'));
            controller.close();
          },
        })
      );
      const hookedRes = await handleChatStreamCore({
        req: makeReq({ content: "With hooks", model: "gemini-4-hydrogen" }),
        userId: "pro@example.com",
        onFirstModelOutput,
        onStreamSettled,
      });
      expect(hookedRes.status).toBe(200);
      const reader = hookedRes.body!.getReader();
      while (!(await reader.read()).done) {
        // drain
      }
      expect(onFirstModelOutput).toHaveBeenCalledTimes(1);
      expect(onStreamSettled).toHaveBeenCalledTimes(1);
    });

    it("D9-F01: emits gen_ai.turn.completed telemetry without raw prompt or email PII when hooked", async () => {
      mockLoadOrCreateConversation.mockResolvedValue({
        conversation: { id: "550e8400-e29b-41d4-a716-446655440021", gemId: null },
        conversationId: "550e8400-e29b-41d4-a716-446655440021",
        isNew: false,
        isUntitled: false,
        shouldGenerateTitle: false,
        requestedModel: "gemini-4-hydrogen",
        model: "gemini-4-hydrogen",
        modelLimitTokens: 1_000_000,
      });
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const encoder = new TextEncoder();
      mockCreateChatReadableStream.mockReturnValueOnce(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('event: token\ndata: {"t":"Hi"}\n\n'));
            controller.close();
          },
        })
      );
      try {
        const res = await handleChatStreamCore({
          req: makeReq({ content: "SECRET_CHAT_PROMPT_XYZ", model: "gemini-4-hydrogen" }),
          userId: "pro@example.com",
          onFirstModelOutput: vi.fn(),
          onStreamSettled: vi.fn().mockResolvedValue(undefined),
        });
        const reader = res.body!.getReader();
        while (!(await reader.read()).done) {
          // drain
        }
        const telemetryCall = logSpy.mock.calls.find((call) =>
          call.some((arg) => typeof arg === "string" && arg.includes("gen_ai.turn.completed"))
        );
        expect(telemetryCall).toBeDefined();
        const serialized = JSON.stringify(telemetryCall);
        expect(serialized).toContain("gen_ai.request.model");
        expect(serialized).not.toContain("pro@example.com");
        expect(serialized).not.toContain("SECRET_CHAT_PROMPT_XYZ");
      } finally {
        logSpy.mockRestore();
      }
    });

    it("TC-QA-M2-01: records accurate gen_ai.provider.name for Anthropic Direct, Claude fallback, OpenRouter, and Groq", async () => {
      const encoder = new TextEncoder();
      const makeTokenStream = () =>
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('event: token\ndata: {"t":"ok"}\n\n'));
            controller.close();
          },
        });
      mockGetOpenRouterClient.mockReturnValue({ chat: { completions: { create: vi.fn() } } });

      const scenarios: Array<{
        model: string;
        anthropicKey: string;
        expectedProvider: string;
        mockStream: ReturnType<typeof vi.fn>;
      }> = [
        {
          model: "claude-sonnet-5-5",
          anthropicKey: "sk-ant-key",
          expectedProvider: "anthropic",
          mockStream: mockCreateAnthropicStream,
        },
        {
          model: "claude-sonnet-5-5",
          anthropicKey: "",
          expectedProvider: "openrouter-pay",
          mockStream: mockCreateOpenAICompatibleStream,
        },
        {
          model: "x-ai/grok-4.7",
          anthropicKey: "",
          expectedProvider: "openrouter",
          mockStream: mockCreateOpenAICompatibleStream,
        },
        {
          model: "openai/gpt-oss-120b",
          anthropicKey: "",
          expectedProvider: "groq",
          mockStream: mockCreateOpenAICompatibleStream,
        },
      ];

      for (const sc of scenarios) {
        vi.stubEnv("ANTHROPIC_API_KEY", sc.anthropicKey);
        mockLoadOrCreateConversation.mockResolvedValueOnce({
          conversation: { id: "550e8400-e29b-41d4-a716-446655440022", gemId: null },
          conversationId: "550e8400-e29b-41d4-a716-446655440022",
          isNew: false,
          isUntitled: false,
          shouldGenerateTitle: false,
          requestedModel: sc.model,
          model: sc.model,
          modelLimitTokens: 200_000,
        });
        sc.mockStream.mockReturnValueOnce(makeTokenStream());

        const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
        try {
          const res = await handleChatStreamCore({
            req: makeReq({ content: "Check provider", model: sc.model }),
            userId: "pro@example.com",
            onFirstModelOutput: vi.fn(),
            onStreamSettled: vi.fn().mockResolvedValue(undefined),
          });
          expect(res.status).toBe(200);
          const reader = res.body!.getReader();
          while (!(await reader.read()).done) {
            // drain
          }
          const telemetryCall = logSpy.mock.calls.find((call) =>
            call.some((arg) => typeof arg === "string" && arg.includes("gen_ai.turn.completed"))
          );
          expect(telemetryCall).toBeDefined();
          expect(JSON.stringify(telemetryCall)).toContain(
            `"gen_ai.provider.name":"${sc.expectedProvider}"`
          );
        } finally {
          logSpy.mockRestore();
        }
      }
    });
  });
});
