// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  resolveRoutingMock: vi.fn(),
  streamGeminiMock: vi.fn(),
  streamOpenAIMock: vi.fn(),
}));

vi.mock("./streamRouting.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./streamRouting.server")>();
  return {
    ...actual,
    resolveNovelcrafterRouting: hoisted.resolveRoutingMock,
  };
});

vi.mock("./streamProviders.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./streamProviders.server")>();
  return {
    ...actual,
    streamGeminiProvider: hoisted.streamGeminiMock,
    streamAnthropicProvider: vi.fn(),
    streamOpenAICompatibleProvider: hoisted.streamOpenAIMock,
  };
});

vi.mock("./novelcrafterStrataProvider.server", () => ({
  streamStrataProvider: vi.fn(),
}));

import { createDefaultStoryState } from "./storySchemas";
import { runWorkshopChatStream } from "./workshopChat.server";

describe("workshopChat.server (TC-05)", () => {
  beforeEach(() => {
    hoisted.resolveRoutingMock.mockReset();
    hoisted.streamGeminiMock.mockReset();
    hoisted.streamOpenAIMock.mockReset();
    hoisted.resolveRoutingMock.mockResolvedValue({
      systemInstruction: "Sys",
      gemName: null,
      personaName: null,
    });
  });

  it("routes through brainstorm slot, emits meta -> token -> done SSE, and releases quota on abort", async () => {
    hoisted.streamGeminiMock.mockImplementation(
      async (_m: string, _sys: string, _p: string, emit: (t: "token", c: string) => void) => {
        emit("token", "Ý tưởng ");
        emit("token", "mới.");
        return "stop";
      }
    );

    const state = createDefaultStoryState("Chương 1");
    const onFirst = vi.fn();
    const onComplete = vi.fn();

    const stream = runWorkshopChatStream({
      userId: "u-1",
      request: {
        conversationId: "123e4567-e89b-12d3-a456-426614174000",
        model: "gemini-2.5-flash",
        routing: state.routing,
        messages: [{ role: "user", content: "Gợi ý" }],
        storyBible: state.storyBible,
        activeChapterId: "ch-1",
        chapterIdsOrder: ["ch-1"],
        chapterTitle: "Ch 1",
        chapterProse: "",
        chapterScenes: "",
        previousChapterSummaries: "",
        fullOutlineText: "",
        contextSelection: {
          includeCurrentChapter: true,
          includePreviousSummaries: false,
          includeFullOutline: false,
          selectedCodexIds: [],
        },
      },
      onFirstModelOutput: onFirst,
      onStreamComplete: onComplete,
    });

    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let full = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      full += decoder.decode(value, { stream: true });
    }

    expect(hoisted.resolveRoutingMock).toHaveBeenCalledWith("u-1", "brainstorm", state.routing);
    expect(full).toContain("event: meta");
    expect(full).toContain("event: token");
    expect(full).toContain("event: done");
    expect(onFirst).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("Phase 8B BYOK: forwards geminiApiKey to streamGeminiProvider and redacts AIza secrets in SSE error", async () => {
    hoisted.streamGeminiMock.mockRejectedValueOnce(
      new Error("Bad key AIzaSyWorkshopStreamLeak12345")
    );
    const state = createDefaultStoryState("Chương 1");
    const stream = runWorkshopChatStream({
      userId: "u-1",
      geminiApiKey: "AIzaSyWorkshopByokKey12345",
      request: {
        conversationId: "123e4567-e89b-12d3-a456-426614174000",
        model: "gemini-4-hydrogen",
        routing: state.routing,
        messages: [{ role: "user", content: "Gợi ý" }],
        storyBible: state.storyBible,
        activeChapterId: "ch-1",
        chapterIdsOrder: ["ch-1"],
        chapterTitle: "Ch 1",
        chapterProse: "",
        chapterScenes: "",
        previousChapterSummaries: "",
        fullOutlineText: "",
        contextSelection: {
          includeCurrentChapter: true,
          includePreviousSummaries: false,
          includeFullOutline: false,
          selectedCodexIds: [],
        },
      },
    });
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let full = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      full += decoder.decode(value, { stream: true });
    }
    expect(hoisted.streamGeminiMock).toHaveBeenCalledWith(
      "gemini-4-hydrogen",
      "Sys",
      expect.any(String),
      expect.any(Function),
      expect.any(AbortSignal),
      {
        geminiApiKey: "AIzaSyWorkshopByokKey12345",
        messages: [
          expect.objectContaining({
            role: "user",
            content: expect.stringContaining("<author_message>"),
          }),
        ],
      }
    );
    expect(full).toContain("event: error");
    expect(full).not.toContain("AIzaSyWorkshopStreamLeak12345");
    expect(full).toContain("An error occurred");
  });

  it("TC-07 (AF-07 fake timers): emits STREAM_TIMEOUT and invokes onStreamComplete once when Workshop Chat stalls", async () => {
    vi.useFakeTimers();
    try {
      const onComplete = vi.fn();
      hoisted.streamGeminiMock.mockImplementationOnce(
        async (_m: string, _sys: string, _p: string, _emit: unknown, signal?: AbortSignal) => {
          await new Promise<void>((resolve) => {
            signal?.addEventListener("abort", () => resolve(), { once: true });
          });
          return "stop";
        }
      );
      const state = createDefaultStoryState("Chương 1");
      const stream = runWorkshopChatStream({
        userId: "u-1",
        onStreamComplete: onComplete,
        request: {
          conversationId: "123e4567-e89b-12d3-a456-426614174000",
          model: "gemini-2.5-flash",
          routing: state.routing,
          messages: [{ role: "user", content: "Gợi ý" }],
          storyBible: state.storyBible,
          activeChapterId: "ch-1",
          chapterIdsOrder: ["ch-1"],
          chapterTitle: "Ch 1",
          chapterProse: "",
          chapterScenes: "",
          previousChapterSummaries: "",
          fullOutlineText: "",
          contextSelection: {
            includeCurrentChapter: true,
            includePreviousSummaries: false,
            includeFullOutline: false,
            selectedCodexIds: [],
          },
        },
      });
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      const readAll = (async () => {
        let out = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          out += decoder.decode(value, { stream: true });
        }
        return out;
      })();
      await vi.advanceTimersByTimeAsync(180_500);
      const full = await readAll;
      expect(full).toContain("event: error");
      expect(full).toContain('"code":"STREAM_TIMEOUT"');
      expect(full).not.toContain("event: done");
      expect(onComplete).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("TC-VN-11: routes venice-uncensored-1-2 through streamOpenAICompatibleProvider and maps VENICE_* errors", async () => {
    hoisted.streamOpenAIMock.mockRejectedValueOnce({ status: 402, message: "No credits" });
    const state = createDefaultStoryState("Chương 1");
    const stream = runWorkshopChatStream({
      userId: "u-1",
      request: {
        conversationId: "123e4567-e89b-12d3-a456-426614174000",
        model: "venice-uncensored-1-2",
        routing: state.routing,
        messages: [
          { role: "user", content: "Chào" },
          { role: "assistant", content: "Chào bạn" },
          { role: "user", content: "Gợi ý cảnh mới" },
        ],
        storyBible: state.storyBible,
        activeChapterId: "ch-1",
        chapterIdsOrder: ["ch-1"],
        chapterTitle: "Ch 1",
        chapterProse: "",
        chapterScenes: "",
        previousChapterSummaries: "",
        fullOutlineText: "",
        contextSelection: {
          includeCurrentChapter: true,
          includePreviousSummaries: false,
          includeFullOutline: false,
          selectedCodexIds: [],
        },
      },
    });
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let out = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      out += decoder.decode(value, { stream: true });
    }
    expect(hoisted.streamOpenAIMock).toHaveBeenCalledWith(
      "venice",
      "venice-uncensored-1-2",
      expect.any(String),
      expect.any(String),
      expect.any(Function),
      expect.any(Object),
      expect.objectContaining({
        temperature: 0.8,
        messages: expect.any(Array),
      })
    );
    expect(out).toContain("VENICE_INSUFFICIENT_CREDITS");
  });
});
