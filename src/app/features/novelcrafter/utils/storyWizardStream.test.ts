// /app/features/novelcrafter/utils/storyWizardStream.test.ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultPromptStudioSettings } from "@/lib/features/novelcrafter/promptStudioSettings";
import { usePromptStudioStore } from "@/lib/features/novelcrafter/promptStudioStore";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { runNovelcrafterWizardStream } from "./storyWizardStream";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

function createSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

describe("storyWizardStream", () => {
  afterEach(() => {
    usePromptStudioStore.setState({ settings: createDefaultPromptStudioSettings() });
    vi.unstubAllGlobals();
  });

  it("streams token events and returns accumulated text with wizardTask in request body", async () => {
    const state = createDefaultStoryState();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        createSseResponse([
          'event: token\ndata: {"t":"<style_dna>"}\n\n',
          'event: token\ndata: {"t":"<summary>Calm voice</summary></style_dna>"}\n\n',
          'event: done\ndata: {"finishReason":"stop"}\n\n',
        ])
      );
    vi.stubGlobal("fetch", fetchMock);

    const seen: string[] = [];
    const output = await runNovelcrafterWizardStream({
      conversationId: VALID_UUID,
      model: state.selectedModel,
      routing: state.routing,
      storyBible: { ...state.storyBible, styleSample: "A".repeat(80) },
      wizardTask: "style_dna",
      onToken: (acc) => seen.push(acc),
    });

    expect(output).toBe("<style_dna><summary>Calm voice</summary></style_dna>");
    expect(seen).toHaveLength(2);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsedBody = JSON.parse(String(init.body));
    expect(parsedBody.wizardTask).toBe("style_dna");
    expect(parsedBody.feature).toBe("bible");
    expect(parsedBody.storyBible.styleSample).toBe("A".repeat(80));
  });

  it("throws descriptive error on HTTP failure and SSE error event", async () => {
    const state = createDefaultStoryState();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Daily limit reached" } }), {
          status: 429,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    await expect(
      runNovelcrafterWizardStream({
        conversationId: VALID_UUID,
        model: state.selectedModel,
        routing: state.routing,
        storyBible: { ...state.storyBible, braindump: "A detective story" },
        wizardTask: "interview",
      })
    ).rejects.toThrow("Daily limit reached");

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          createSseResponse(['event: error\ndata: {"message":"Upstream error"}\n\n'])
        )
    );

    await expect(
      runNovelcrafterWizardStream({
        conversationId: VALID_UUID,
        model: state.selectedModel,
        routing: state.routing,
        storyBible: { ...state.storyBible, braindump: "A detective story" },
        wizardTask: "interview",
      })
    ).rejects.toThrow("Upstream error");
  });

  it("preserves storyBible.braindump in POST body for interview and blueprint wizardTask calls", async () => {
    const state = createDefaultStoryState();
    const idea = "Một thám tử mất trí nhớ ở Đà Lạt.";
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(
          createSseResponse([
            'event: token\ndata: {"t":"ok"}\n\n',
            'event: done\ndata: {"finishReason":"stop"}\n\n',
          ])
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    for (const wizardTask of ["interview", "blueprint"] as const) {
      await runNovelcrafterWizardStream({
        conversationId: VALID_UUID,
        model: state.selectedModel,
        routing: state.routing,
        storyBible: {
          ...state.storyBible,
          braindump: idea,
          braindumpVisibleToAI: false,
          synopsis: "Existing synopsis",
        },
        wizardTask,
        customInstruction: "Target chapter count: 6",
      });
    }

    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 2; i += 1) {
      const [, init] = fetchMock.mock.calls[i] as [string, RequestInit];
      const parsedBody = JSON.parse(String(init.body));
      expect(parsedBody.storyBible.braindump).toBe(idea);
    }
  });

  it("forwards aiOutputLanguage from usePromptStudioStore in POST body", async () => {
    const state = createDefaultStoryState();
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(
          createSseResponse([
            'event: token\ndata: {"t":"ok"}\n\n',
            'event: done\ndata: {"finishReason":"stop"}\n\n',
          ])
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    await runNovelcrafterWizardStream({
      conversationId: VALID_UUID,
      model: state.selectedModel,
      routing: state.routing,
      storyBible: { ...state.storyBible, braindump: "Idea" },
      wizardTask: "interview",
    });
    expect(
      JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body))
        .aiOutputLanguage
    ).toBe("off");

    usePromptStudioStore.getState().setAiOutputLanguage("vi");
    await runNovelcrafterWizardStream({
      conversationId: VALID_UUID,
      model: state.selectedModel,
      routing: state.routing,
      storyBible: { ...state.storyBible, braindump: "Idea" },
      wizardTask: "blueprint",
    });
    expect(
      JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body))
        .aiOutputLanguage
    ).toBe("vi");
  });

  it("TC-D3-06: streams thinking events to onThinking separately from onToken and returned string", async () => {
    const state = createDefaultStoryState();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          createSseResponse([
            'event: thinking\ndata: {"t":"Plan 1. "}\n\n',
            'event: thinking\ndata: {"t":"Plan 2."}\n\n',
            'event: token\ndata: {"t":"<story_blueprint>"}\n\n',
            'event: token\ndata: {"t":"</story_blueprint>"}\n\n',
            'event: done\ndata: {"finishReason":"stop"}\n\n',
          ])
        )
    );

    const thinkingSeen: string[] = [];
    const tokensSeen: string[] = [];
    const output = await runNovelcrafterWizardStream({
      conversationId: VALID_UUID,
      model: state.selectedModel,
      routing: state.routing,
      storyBible: { ...state.storyBible, braindump: "Idea" },
      wizardTask: "blueprint",
      onThinking: (acc) => thinkingSeen.push(acc),
      onToken: (acc) => tokensSeen.push(acc),
    });

    expect(thinkingSeen).toEqual(["Plan 1. ", "Plan 1. Plan 2."]);
    expect(tokensSeen).toEqual(["<story_blueprint>", "<story_blueprint></story_blueprint>"]);
    expect(output).toBe("<story_blueprint></story_blueprint>");
    expect(output).not.toContain("Plan 1");
  });
});
