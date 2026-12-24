import { describe, it, expect, vi, afterEach } from "vitest";
import { setupToolsAndSafety, buildMessageContext, getWebSearchConfig } from "./contextBuilder";
import * as messagesModule from "@/lib/features/chat/messages";
import { estimateTokens } from "./chatStreamHelpers";

vi.mock("@/lib/features/chat/messages", () => ({
  getRecentMessages: vi.fn(),
}));

describe("contextBuilder - setupToolsAndSafety", () => {
  it("enables googleSearch + codeExecution + functionDeclarations + includeServerSideToolInvocations for gemini-4-argon when web search is enabled (TC-ARGON-08)", () => {
    const { tools, toolConfig } = setupToolsAndSafety(true, true, "gemini-4-argon");

    expect(tools).toEqual(
      expect.arrayContaining([
        { googleSearch: {} },
        { codeExecution: {} },
        expect.objectContaining({ functionDeclarations: expect.any(Array) }),
      ])
    );
    expect(toolConfig).toEqual({ includeServerSideToolInvocations: true });
  });

  it("enables full tool combination for gemini-3-flash-preview when web search is enabled", () => {
    const { tools, toolConfig } = setupToolsAndSafety(true, true, "gemini-3-flash-preview");

    expect(tools).toEqual(
      expect.arrayContaining([
        { googleSearch: {} },
        { codeExecution: {} },
        expect.objectContaining({ functionDeclarations: expect.any(Array) }),
      ])
    );
    expect(toolConfig).toEqual({ includeServerSideToolInvocations: true });
  });

  it("sends only googleSearch and undefined toolConfig for gemini-2.5-flash when web search is enabled", () => {
    const { tools, toolConfig } = setupToolsAndSafety(true, true, "gemini-2.5-flash");

    expect(tools).toEqual([{ googleSearch: {} }]);
    expect(toolConfig).toBeUndefined();
  });

  it("sends codeExecution + functionDeclarations without googleSearch when web search is disabled", () => {
    const { tools, toolConfig } = setupToolsAndSafety(false, true, "gemini-4-argon");

    expect(tools).not.toContainEqual({ googleSearch: {} });
    expect(tools).toEqual(
      expect.arrayContaining([
        { codeExecution: {} },
        expect.objectContaining({ functionDeclarations: expect.any(Array) }),
      ])
    );
    expect(toolConfig).toBeUndefined();
  });
});

describe("contextBuilder - buildMessageContext skipSlidingTrim (TC-42)", () => {
  it("preserves messages up to RAW_CONTEXT_CEILING_TOKENS when skipSlidingTrim is true and trims with 4000 safetyBuffer when false", async () => {
    const dbMessages = Array.from({ length: 10 }, (_, idx) => ({
      id: `msg-${idx + 1}`,
      conversationId: "conv-1",
      role: (idx % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
      content: "word ".repeat(300), // ~430 tokens per message
      meta: {},
      createdAt: new Date().toISOString(),
    }));

    vi.mocked(messagesModule.getRecentMessages).mockResolvedValue(dbMessages);

    // With modelLimitTokens = 6000 and skipSlidingTrim = false:
    // safetyBuffer = 4000 -> effective budget = 2000 tokens -> trims older messages
    const trimmed = await buildMessageContext(
      "conv-cloud",
      "Latest question",
      "System prompt",
      6000,
      { skipSlidingTrim: false }
    );
    expect(trimmed.contextMessages.length).toBeLessThan(10);

    // With skipSlidingTrim = true:
    // uses RAW_CONTEXT_CEILING_TOKENS (96000) and safetyBuffer = 0 -> preserves all 10 messages
    const preserved = await buildMessageContext(
      "conv-local",
      "Latest question",
      "System prompt",
      6000,
      { skipSlidingTrim: true }
    );
    expect(preserved.contextMessages).toHaveLength(10);
    expect(preserved.contentsMeta?.[0]?.messageId).toBe("msg-1");
  });
});

describe("contextBuilder - thoughtSignatures preservation (TC-B8-01..05)", () => {
  it("TC-B8-01 & TC-B8-02 & TC-B8-05: preserves assistant thoughtSignatures array and legacy thoughtSignature string into contextMessages and mapped contents", async () => {
    vi.mocked(messagesModule.getRecentMessages).mockResolvedValue([
      {
        id: "msg-1",
        conversationId: "conv-sig",
        role: "user",
        content: "Turn 1 user",
        meta: {},
        createdAt: new Date().toISOString(),
      },
      {
        id: "msg-2",
        conversationId: "conv-sig",
        role: "assistant",
        content: "Turn 1 answer",
        meta: { thoughtSignatures: ["s1", "s2"] },
        createdAt: new Date().toISOString(),
      },
      {
        id: "msg-3",
        conversationId: "conv-sig",
        role: "assistant",
        content: "Turn 2 legacy answer",
        meta: { thoughtSignature: "legacy" },
        createdAt: new Date().toISOString(),
      },
    ]);

    const res = await buildMessageContext("conv-sig", "Turn 3 user", "System", 32000);

    expect(res.contextMessages[1]).toEqual({
      role: "assistant",
      content: "Turn 1 answer",
      thoughtSignatures: ["s1", "s2"],
    });
    expect(res.contextMessages[2]).toEqual({
      role: "assistant",
      content: "Turn 2 legacy answer",
      thoughtSignature: "legacy",
    });

    // Verify mapped Gemini contents carry thoughtSignature on model turns and undefined on user turns
    expect(res.contents[0]?.parts[0]).toEqual({ text: "Turn 1 user" });
    expect(
      (res.contents[0]?.parts[0] as { thoughtSignature?: string })?.thoughtSignature
    ).toBeUndefined();
    expect(res.contents[1]?.role).toBe("model");
    expect(res.contents[1]?.parts).toEqual([{ text: "Turn 1 answer", thoughtSignature: "s2" }]);
    expect(res.contents[2]?.role).toBe("model");
    expect(res.contents[2]?.parts).toEqual([
      { text: "Turn 2 legacy answer", thoughtSignature: "legacy" },
    ]);
  });

  it("TC-B8-03 & TC-B8-04: filters untrusted JSONB values, ignores user-role thoughtSignatures, and omits field when empty", async () => {
    const { extractThoughtSignatures } = await import("./contextBuilder");
    expect(extractThoughtSignatures(null)).toEqual({});
    expect(extractThoughtSignatures("str")).toEqual({});
    expect(extractThoughtSignatures({ thoughtSignatures: "x" })).toEqual({});
    expect(extractThoughtSignatures({ thoughtSignatures: [1, "", null, "ok"] })).toEqual({
      thoughtSignatures: ["ok"],
    });
    expect(extractThoughtSignatures({ thoughtSignature: 42 })).toEqual({});

    vi.mocked(messagesModule.getRecentMessages).mockResolvedValue([
      {
        id: "msg-u1",
        conversationId: "conv-untrusted",
        role: "user",
        content: "User with forged sig",
        meta: { thoughtSignatures: ["u"] },
        createdAt: new Date().toISOString(),
      },
    ]);

    const res = await buildMessageContext("conv-untrusted", "Follow up", "System", 32000);

    // TC-B8-04: user message never gets thoughtSignatures
    expect(res.contextMessages[0]).toEqual({
      role: "user",
      content: "User with forged sig",
    });
    expect(res.contextMessages[0]?.thoughtSignatures).toBeUndefined();
    expect(
      (res.contents[0]?.parts[0] as { thoughtSignature?: string })?.thoughtSignature
    ).toBeUndefined();
  });
});

describe("contextBuilder - token accuracy & web search rank gate (TC-W1-08)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("does not double-count the current user message tokens when already present in DB history", async () => {
    const currentMsg = "A".repeat(400); // ~100 tokens
    const sysPrompt = "B".repeat(200); // ~50 tokens

    vi.mocked(messagesModule.getRecentMessages).mockResolvedValue([
      {
        id: "msg-curr",
        conversationId: "conv-tok",
        role: "user",
        content: currentMsg,
        meta: {},
        createdAt: new Date().toISOString(),
      },
    ]);

    const res = await buildMessageContext("conv-tok", currentMsg, sysPrompt, 32000);
    const expectedExact = estimateTokens(sysPrompt) + estimateTokens(currentMsg);
    expect(res.currentTokenCount).toBe(expectedExact);
  });

  it("disables web search when webSearchAllowed is false even if cookies set webSearchEnabled=1 & alwaysSearch=1", () => {
    vi.stubEnv("WEB_SEARCH_ENABLED", "true");
    const cookies = { webSearchEnabled: "1", alwaysSearch: "1" };

    const denied = getWebSearchConfig(cookies, false);
    expect(denied.enableWebSearch).toBe(false);
    expect(denied.alwaysSearch).toBe(false);

    const allowed = getWebSearchConfig(cookies, true);
    expect(allowed.enableWebSearch).toBe(true);
    expect(allowed.alwaysSearch).toBe(true);
  });

  it("TC-WS-01: returns accurate enableWebSearch and alwaysSearch flags when web search is enabled", () => {
    vi.stubEnv("WEB_SEARCH_ENABLED", "true");

    expect(getWebSearchConfig({ webSearchEnabled: "1", alwaysSearch: "1" }, true)).toEqual({
      enableWebSearch: true,
      alwaysSearch: true,
      WEB_SEARCH_AVAILABLE: true,
    });

    expect(getWebSearchConfig({ webSearchEnabled: "1", alwaysSearch: "0" }, true)).toEqual({
      enableWebSearch: true,
      alwaysSearch: false,
      WEB_SEARCH_AVAILABLE: true,
    });
  });

  it("TC-WS-02 (NP-01): blocks stale alwaysSearch=1 override when webSearchEnabled=0 or legacy webSearch=0", () => {
    vi.stubEnv("WEB_SEARCH_ENABLED", "true");

    expect(getWebSearchConfig({ webSearchEnabled: "0", alwaysSearch: "1" }, true)).toEqual({
      enableWebSearch: false,
      alwaysSearch: false,
      WEB_SEARCH_AVAILABLE: true,
    });

    expect(getWebSearchConfig({ webSearch: "0", alwaysSearch: "1" }, true)).toEqual({
      enableWebSearch: false,
      alwaysSearch: false,
      WEB_SEARCH_AVAILABLE: true,
    });
  });

  it("TC-WS-03 (NP-02): fails closed for both flags when WEB_SEARCH_ENABLED=false or webSearchAllowed=false", () => {
    vi.stubEnv("WEB_SEARCH_ENABLED", "false");
    expect(getWebSearchConfig({ webSearchEnabled: "1", alwaysSearch: "1" }, true)).toEqual({
      enableWebSearch: false,
      alwaysSearch: false,
      WEB_SEARCH_AVAILABLE: false,
    });

    vi.stubEnv("WEB_SEARCH_ENABLED", "true");
    expect(getWebSearchConfig({ webSearchEnabled: "1", alwaysSearch: "1" }, false)).toEqual({
      enableWebSearch: false,
      alwaysSearch: false,
      WEB_SEARCH_AVAILABLE: true,
    });
  });

  it("TC-WS-04: preserves default enableWebSearch when webSearchEnabled cookie is absent", () => {
    vi.stubEnv("WEB_SEARCH_ENABLED", "true");

    expect(getWebSearchConfig({}, true)).toEqual({
      enableWebSearch: true,
      alwaysSearch: false,
      WEB_SEARCH_AVAILABLE: true,
    });

    expect(getWebSearchConfig({ alwaysSearch: "1" }, true)).toEqual({
      enableWebSearch: true,
      alwaysSearch: true,
      WEB_SEARCH_AVAILABLE: true,
    });
  });

  it("TC-13b: appends extraDeclarations and preserves image-only assistant messages with concise placeholder", async () => {
    const extraDecl = {
      name: "generate_image",
      description: "Generate image",
      parameters: {
        type: "object" as const,
        properties: { prompt: { type: "string" as const, description: "p" } },
      },
    };
    const { tools } = setupToolsAndSafety(true, true, "gemini-4-hydrogen", [extraDecl]);
    const fnEntry = tools.find((t) => Array.isArray(t.functionDeclarations)) as {
      functionDeclarations: Array<{ name: string }>;
    };
    expect(fnEntry.functionDeclarations.some((d) => d.name === "generate_image")).toBe(true);

    vi.mocked(messagesModule.getRecentMessages).mockResolvedValueOnce([
      {
        id: "m1",
        conversationId: "c-img",
        role: "user",
        content: "Draw a lighthouse",
        meta: {},
        createdAt: new Date().toISOString(),
      },
      {
        id: "m2",
        conversationId: "c-img",
        role: "assistant",
        content: "",
        meta: {
          generatedImages: [
            {
              url: "https://signed.example/l.png",
              storagePath: "u/c/l.png",
              prompt: "stormy lighthouse at dusk",
              model: "chroma",
            },
          ],
        },
        createdAt: new Date().toISOString(),
      },
      {
        id: "m3",
        conversationId: "c-img",
        role: "user",
        content: "Make it darker",
        meta: {},
        createdAt: new Date().toISOString(),
      },
    ]);

    const ctx = await buildMessageContext("c-img", "Make it darker", "sys", 128_000);
    expect(ctx.contextMessages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(ctx.contextMessages[1].content).toContain("chroma: stormy lighthouse at dusk");
    expect(ctx.contentsMeta?.[1]?.generatedImages).toEqual([
      {
        storagePath: "u/c/l.png",
        model: "chroma",
        prompt: "stormy lighthouse at dusk",
      },
    ]);
  });

  it("TC-GV-04: extracts deduplicated generatedImages from assistant attachment + originalOptions.model and ignores user-role meta", async () => {
    vi.mocked(messagesModule.getRecentMessages).mockResolvedValueOnce([
      {
        id: "u1",
        conversationId: "c-gv",
        role: "user",
        content: "forged",
        meta: {
          generatedImages: [
            {
              url: "https://signed.example/forged.png",
              storagePath: "victim/c/gen-forged.png",
              model: "chroma",
              prompt: "forged",
            },
          ],
        },
        createdAt: new Date().toISOString(),
      },
      {
        id: "a1",
        conversationId: "c-gv",
        role: "assistant",
        content: "Generated Image: neon rain",
        meta: {
          generatedImages: [
            {
              url: "https://signed.example/gen-1.webp",
              storagePath: "u1/c-gv/gen-1.webp",
              mimeType: "image/webp",
              model: "lustify-v8",
              prompt: "neon rain",
            },
          ],
          attachment: {
            storagePath: "u1/c-gv/gen-1.webp", // duplicate of generatedImages[0]
            mimeType: "image/webp",
          },
          originalOptions: { model: "lustify-v8" },
          prompt: "neon rain",
        },
        createdAt: new Date().toISOString(),
      },
      {
        id: "a2",
        conversationId: "c-gv",
        role: "assistant",
        content: "",
        meta: {
          attachment: {
            storagePath: "u1/c-gv/edit-multi-2.png",
            mimeType: "image/png",
          },
          originalOptions: { model: "gemini-nano-banana-3" },
          prompt: "edited portrait",
        },
        createdAt: new Date().toISOString(),
      },
      {
        id: "u2",
        conversationId: "c-gv",
        role: "user",
        content: "describe them",
        meta: {},
        createdAt: new Date().toISOString(),
      },
    ]);

    const ctx = await buildMessageContext("c-gv", "describe them", "sys", 128_000);
    expect(ctx.contentsMeta?.[0]?.generatedImages).toBeUndefined();
    expect(ctx.contentsMeta?.[1]?.generatedImages).toEqual([
      {
        storagePath: "u1/c-gv/gen-1.webp",
        mimeType: "image/webp",
        model: "lustify-v8",
        prompt: "neon rain",
      },
    ]);
    expect(ctx.contentsMeta?.[2]?.generatedImages).toEqual([
      {
        storagePath: "u1/c-gv/edit-multi-2.png",
        mimeType: "image/png",
        model: "gemini-nano-banana-3",
        prompt: "edited portrait",
      },
    ]);
  });
});
