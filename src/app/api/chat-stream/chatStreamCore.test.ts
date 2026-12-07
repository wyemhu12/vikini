import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const {
  mockGetGenAIClient,
  mockGetOpenRouterClient,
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
  mockCreateStrataStream,
  mockBuildMessageContext,
  mockProcessAttachments,
  mockResolveGoogleWorkspaceLinks,
  mockCleanupTempGeminiFiles,
  mockGetStrataAdmission,
  mockGetGemInstructionsForConversation,
} = vi.hoisted(() => ({
  mockGetGenAIClient: vi.fn(),
  mockGetOpenRouterClient: vi.fn(),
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
  mockCreateStrataStream: vi.fn(),
  mockBuildMessageContext: vi.fn(),
  mockProcessAttachments: vi.fn(),
  mockResolveGoogleWorkspaceLinks: vi.fn(),
  mockCleanupTempGeminiFiles: vi.fn(),
  mockGetStrataAdmission: vi.fn(),
  mockGetGemInstructionsForConversation: vi.fn(),
}));

vi.mock("@/lib/core/genaiClient", () => ({
  getGenAIClient: () => mockGetGenAIClient(),
}));
vi.mock("@/lib/core/openRouterClient", () => ({
  getOpenRouterClient: () => mockGetOpenRouterClient(),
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
  saveMessage: vi.fn().mockResolvedValue({ id: "u-msg-1" }),
  upsertMessage: vi.fn().mockResolvedValue({ message: { id: "a-msg-1" } }),
}));
vi.mock("@/lib/features/files/fileService.server", () => ({
  linkFilesToMessage: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/features/chat/conversations", () => ({
  setConversationAutoTitle: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/features/gems/gems", () => ({
  getGemInstructionsForConversation: (...args: unknown[]) =>
    mockGetGemInstructionsForConversation(...args),
}));
vi.mock("@/lib/features/personas/personas", () => ({
  getPersonaInstructionsForConversation: vi.fn().mockResolvedValue(""),
}));
vi.mock("@/lib/features/projects/ragContext.server", () => ({
  buildRAGContext: (...args: unknown[]) => mockBuildRAGContext(...args),
  injectRAGIntoSystemPrompt: (sys: string) => `${sys}\n<rag>chunk</rag>`,
}));
vi.mock("@/lib/core/autoTitleEngine", () => ({
  generateOptimisticTitle: vi.fn().mockResolvedValue(null),
  generateFinalTitle: vi.fn().mockResolvedValue(null),
}));
vi.mock("./conversationLoader", () => ({
  loadOrCreateConversation: (...args: unknown[]) => mockLoadOrCreateConversation(...args),
  handleMessageTruncation: vi.fn().mockResolvedValue(undefined),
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
  createDeepSeekStream: vi.fn(() => new ReadableStream()),
  createAnthropicStream: (...args: unknown[]) => mockCreateAnthropicStream(...args),
  createStrataStream: (...args: unknown[]) => mockCreateStrataStream(...args),
}));

import { handleChatStreamCore } from "./chatStreamCore";
import { coreLogger } from "./chatStreamHelpers";
import { DatabaseError, UserBlockedError } from "@/lib/utils/errors";

function makeReq(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost:3000/api/chat-stream", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("chatStreamCore (TC-W1-03, TC-W1-08, TC-W1-09)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("WEB_SEARCH_ENABLED", "true");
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
    mockCreateAnthropicStream.mockReturnValue(new ReadableStream());
    mockCreateChatReadableStream.mockReturnValue(new ReadableStream());
    mockCreateOpenAICompatibleStream.mockReturnValue(new ReadableStream());
    mockCreateStrataStream.mockReturnValue(new ReadableStream());
    mockGetStrataAdmission.mockReturnValue({ ok: true });
    mockGetGemInstructionsForConversation.mockResolvedValue("");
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
});
