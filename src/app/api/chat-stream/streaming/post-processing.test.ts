import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  processPostStream,
  mergeUrlContextEntries,
  processUrlContextMetadata,
} from "./post-processing";
import type { ChatStreamParams } from "./types";

describe("processPostStream (M-1, M-9, m-16)", () => {
  let appendToContext: ChatStreamParams["appendToContext"];
  let upsertAssistantMessage: ChatStreamParams["upsertAssistantMessage"];
  let setConversationAutoTitle: ChatStreamParams["setConversationAutoTitle"];
  let generateFinalTitle: ChatStreamParams["generateFinalTitle"];
  let controller: ReadableStreamDefaultController<Uint8Array>;

  beforeEach(() => {
    appendToContext = vi.fn().mockResolvedValue(undefined);
    upsertAssistantMessage = vi.fn().mockResolvedValue({});
    setConversationAutoTitle = vi.fn().mockResolvedValue(undefined);
    generateFinalTitle = vi.fn().mockResolvedValue("New Title");
    controller = {
      enqueue: vi.fn(),
      close: vi.fn(),
    } as unknown as ReadableStreamDefaultController<Uint8Array>;
  });

  const baseParams = {
    isActuallyBlocked: false,
    shouldGenerateTitle: true,
    conversationId: "conv-1",
    userId: "user-1",
    contextMessages: [],
    content: "user query",
    model: "gemini-3-flash-preview",
  };

  it("persists normal response and triggers title generation", async () => {
    await processPostStream(controller, {
      ...baseParams,
      full: "Hello world response",
      appendToContext,
      upsertAssistantMessage,
      setConversationAutoTitle,
      generateFinalTitle,
    });

    expect(upsertAssistantMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: "conv-1",
        userId: "user-1",
        role: "assistant",
        content: "Hello world response",
      })
    );
    expect(appendToContext).toHaveBeenCalledTimes(1);
    expect(generateFinalTitle).toHaveBeenCalledTimes(1);
    expect(setConversationAutoTitle).toHaveBeenCalledWith("user-1", "conv-1", "New Title");
  });

  it("persists empty content with meta.reasoning when content is empty (M-1, M-9, m-16)", async () => {
    await processPostStream(controller, {
      ...baseParams,
      full: "",
      reasoning: "Thought for a while but hit token limit",
      emptyAnswerReason: "length",
      appendToContext,
      upsertAssistantMessage,
      setConversationAutoTitle,
      generateFinalTitle,
    });

    expect(upsertAssistantMessage).toHaveBeenCalledWith({
      conversationId: "conv-1",
      userId: "user-1",
      role: "assistant",
      content: "",
      meta: {
        reasoning: "Thought for a while but hit token limit",
        model: "gemini-3-flash-preview",
        emptyAnswerReason: "length",
      },
    });

    // Invariant: Do NOT append to context when content is empty (m-16)
    expect(appendToContext).not.toHaveBeenCalled();
    // Invariant: Do NOT generate title when content is empty
    expect(generateFinalTitle).not.toHaveBeenCalled();
    expect(setConversationAutoTitle).not.toHaveBeenCalled();
  });

  it("returns early without saving message when both content and reasoning are empty", async () => {
    await processPostStream(controller, {
      ...baseParams,
      full: "   ",
      reasoning: "   ",
      appendToContext,
      upsertAssistantMessage,
      setConversationAutoTitle,
      generateFinalTitle,
    });

    expect(upsertAssistantMessage).not.toHaveBeenCalled();
    expect(appendToContext).not.toHaveBeenCalled();
  });

  it("TC-15d: persists image-only response via Case 1 without appending empty content to context or generating title", async () => {
    const persisted = await processPostStream(controller, {
      ...baseParams,
      full: "",
      reasoning: "",
      hasGeneratedImages: true,
      extraMeta: {
        imageUrl: "https://signed.example/i.png",
        generatedImages: [
          {
            url: "https://signed.example/i.png",
            storagePath: "u/c/g.png",
            prompt: "cat",
            model: "chroma",
          },
        ],
      },
      appendToContext,
      upsertAssistantMessage,
      setConversationAutoTitle,
      generateFinalTitle,
    });
    expect(persisted).toBe(true);
    expect(upsertAssistantMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: "",
        meta: expect.objectContaining({ imageUrl: "https://signed.example/i.png" }),
      })
    );
    expect(appendToContext).not.toHaveBeenCalled();
    expect(generateFinalTitle).not.toHaveBeenCalled();
  });

  it("merges extraMeta (thinkingStats) into persisted assistant message meta (TC-40)", async () => {
    const thinkingStats = {
      tokens: 128,
      durationMs: 4200,
      effort: "low" as const,
      truncated: false,
    };

    await processPostStream(controller, {
      ...baseParams,
      model: "strata-local",
      full: "Final local answer",
      reasoning: "Step by step reasoning",
      extraMeta: { thinkingStats },
      appendToContext,
      upsertAssistantMessage,
      setConversationAutoTitle,
      generateFinalTitle,
    });

    expect(upsertAssistantMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: "conv-1",
        userId: "user-1",
        role: "assistant",
        content: "Final local answer",
        meta: expect.objectContaining({
          reasoning: "Step by step reasoning",
          model: "strata-local",
          thinkingStats,
        }),
      })
    );
  });

  it("TC-W2A-16: persists usageMetadata in Case 1 reasoning-only empty answer", async () => {
    await processPostStream(controller, {
      ...baseParams,
      full: "",
      reasoning: "Only reasoning generated",
      emptyAnswerReason: "length",
      usageMetadata: {
        promptTokenCount: 100,
        candidatesTokenCount: 50,
        thoughtsTokenCount: 50,
        totalTokenCount: 150,
      },
      appendToContext,
      upsertAssistantMessage,
      setConversationAutoTitle,
      generateFinalTitle,
    });

    expect(upsertAssistantMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: "",
        meta: expect.objectContaining({
          reasoning: "Only reasoning generated",
          promptTokenCount: 100,
          candidatesTokenCount: 50,
          thoughtsTokenCount: 50,
          totalTokenCount: 150,
        }),
      })
    );
  });

  it("TC-G4-05 & NP-03: persists cachedContentTokenCount (positive and 0) in normal and reasoning-only branches, omitting when undefined", async () => {
    // 1. Normal branch with positive cachedContentTokenCount
    await processPostStream(controller, {
      ...baseParams,
      full: "Answer with cache hit",
      usageMetadata: {
        promptTokenCount: 5000,
        candidatesTokenCount: 200,
        thoughtsTokenCount: 800,
        cachedContentTokenCount: 4200,
        totalTokenCount: 6000,
      },
      appendToContext,
      upsertAssistantMessage,
      setConversationAutoTitle,
      generateFinalTitle,
    });
    expect(upsertAssistantMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: "Answer with cache hit",
        meta: expect.objectContaining({
          cachedContentTokenCount: 4200,
        }),
      })
    );

    // 2. Reasoning-only branch with 0
    await processPostStream(controller, {
      ...baseParams,
      full: "",
      reasoning: "Thought only",
      usageMetadata: {
        promptTokenCount: 100,
        cachedContentTokenCount: 0,
        totalTokenCount: 100,
      },
      appendToContext,
      upsertAssistantMessage,
      setConversationAutoTitle,
      generateFinalTitle,
    });
    expect(upsertAssistantMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: "",
        meta: expect.objectContaining({
          cachedContentTokenCount: 0,
        }),
      })
    );

    // 3. Normal branch with undefined omits key
    await processPostStream(controller, {
      ...baseParams,
      full: "Answer without cache field",
      usageMetadata: {
        promptTokenCount: 100,
        totalTokenCount: 120,
      },
      appendToContext,
      upsertAssistantMessage,
      setConversationAutoTitle,
      generateFinalTitle,
    });
    const lastMeta = vi.mocked(upsertAssistantMessage).mock.calls.at(-1)?.[0]?.meta ?? {};
    expect(lastMeta).not.toHaveProperty("cachedContentTokenCount");
  });

  describe("mergeUrlContextEntries & processUrlContextMetadata (TC-CL-04)", () => {
    it("preserves initialUrlContext without emitting an overwriting SSE frame when native metadata is null or empty", () => {
      const initial = [
        {
          retrievedUrl: "https://docs.google.com/document/d/1DocId1234567890/edit",
          status: "GOOGLE_DOC_PDF",
        },
      ];

      const resNull = processUrlContextMetadata(controller, null, initial);
      expect(resNull).toEqual(initial);
      expect(controller.enqueue).not.toHaveBeenCalled();

      const resEmpty = processUrlContextMetadata(controller, { urlMetadata: [] }, initial);
      expect(resEmpty).toEqual(initial);
      expect(controller.enqueue).not.toHaveBeenCalled();
    });

    it("merges and deduplicates initial Google Docs entries with native URL metadata while preserving Google Docs status", () => {
      const initial = [
        {
          retrievedUrl: "https://docs.google.com/document/d/1DocId1234567890/edit",
          status: "GOOGLE_DOC_PDF",
        },
      ];

      const merged = processUrlContextMetadata(
        controller,
        {
          urlMetadata: [
            {
              retrievedUrl: "https://docs.google.com/document/d/1DocId1234567890/edit",
              urlRetrievalStatus: "URL_RETRIEVAL_STATUS_ERROR",
            },
            {
              retrievedUrl: "https://example.com/article",
              urlRetrievalStatus: "URL_RETRIEVAL_STATUS_SUCCESS",
            },
          ],
        },
        initial
      );

      expect(merged).toEqual([
        {
          retrievedUrl: "https://docs.google.com/document/d/1DocId1234567890/edit",
          status: "GOOGLE_DOC_PDF",
        },
        {
          retrievedUrl: "https://example.com/article",
          status: "URL_RETRIEVAL_STATUS_SUCCESS",
        },
      ]);
      expect(controller.enqueue).toHaveBeenCalledTimes(1);

      expect(mergeUrlContextEntries(initial, [{ retrievedUrl: "  ", status: "X" }])).toEqual(
        initial
      );
    });
  });
});
