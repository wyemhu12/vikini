// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  streamGeminiMock: vi.fn(),
  streamAnthropicMock: vi.fn(),
  streamOpenAICompatMock: vi.fn(),
  streamStrataMock: vi.fn(),
}));

vi.mock("./streamProviders.server", () => ({
  streamGeminiProvider: hoisted.streamGeminiMock,
  streamAnthropicProvider: hoisted.streamAnthropicMock,
  streamOpenAICompatibleProvider: hoisted.streamOpenAICompatMock,
}));

vi.mock("./novelcrafterStrataProvider.server", () => ({
  streamStrataProvider: hoisted.streamStrataMock,
}));

import { collectNovelcrafterText } from "./collectNovelcrafterText.server";

describe("collectNovelcrafterText.server", () => {
  beforeEach(() => {
    hoisted.streamGeminiMock.mockReset();
    hoisted.streamAnthropicMock.mockReset();
    hoisted.streamOpenAICompatMock.mockReset();
    hoisted.streamStrataMock.mockReset();
  });

  it("collects only token chunks (ignoring thinking) from Gemini and respects maxCollectedChars", async () => {
    hoisted.streamGeminiMock.mockImplementation(
      async (
        _model: string,
        _sys: string,
        _prompt: string,
        emit: (t: "thinking" | "token", content: string) => void
      ) => {
        emit("thinking", "Internal reasoning");
        emit("token", "Hello ");
        emit("token", "world!");
        return "stop";
      }
    );

    const res = await collectNovelcrafterText({
      model: "gemini-2.5-flash",
      systemInstruction: "sys",
      userPrompt: "prompt",
      maxCollectedChars: 8,
    });
    expect(res.text).toBe("Hello wo");
    expect(res.finishReason).toBe("length");
  });

  it("routes local Strata models through streamStrataProvider", async () => {
    hoisted.streamStrataMock.mockImplementation(
      async (opts: { emitModelOutput: (t: "thinking" | "token", c: string) => void }) => {
        opts.emitModelOutput("token", '{"ok":true}');
        return "stop";
      }
    );
    const res = await collectNovelcrafterText({
      model: "strata-local",
      systemInstruction: "sys",
      userPrompt: "prompt",
    });
    expect(res.text).toBe('{"ok":true}');
  });

  it("forwards responseMimeType only to Gemini and turns off Strata thinking in minimal mode", async () => {
    hoisted.streamGeminiMock.mockResolvedValueOnce("stop");
    await collectNovelcrafterText({
      model: "gemini-4-hydrogen",
      systemInstruction: "sys",
      userPrompt: "prompt",
      thinkingMode: "minimal",
      responseMimeType: "application/json",
      maxOutputTokens: 4096,
    });
    expect(hoisted.streamGeminiMock).toHaveBeenCalledWith(
      "gemini-4-hydrogen",
      "sys",
      "prompt",
      expect.any(Function),
      expect.any(AbortSignal),
      { thinkingMode: "minimal", responseMimeType: "application/json", maxOutputTokens: 4096 }
    );

    hoisted.streamStrataMock.mockResolvedValueOnce("stop");
    await collectNovelcrafterText({
      model: "strata-local",
      systemInstruction: "sys",
      userPrompt: "prompt",
      thinkingMode: "minimal",
      responseMimeType: "application/json",
      maxOutputTokens: 4096,
    });
    expect(hoisted.streamStrataMock).toHaveBeenCalledWith(
      expect.objectContaining({
        thinkingLevel: "off",
        sampling: { mode: "default" },
      })
    );
  });

  it("TC-W2-09 (Loại C): aborts upstream signal on char cap and returns finishReason='length', while rethrowing caller aborts", async () => {
    let observedSignal: AbortSignal | undefined;
    hoisted.streamGeminiMock.mockImplementationOnce(
      async (
        _model: string,
        _sys: string,
        _prompt: string,
        emit: (t: "thinking" | "token", content: string) => void,
        signal?: AbortSignal
      ) => {
        observedSignal = signal;
        emit("token", "1234567890");
        if (signal?.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        return "stop";
      }
    );

    const capped = await collectNovelcrafterText({
      model: "gemini-2.5-flash",
      systemInstruction: "sys",
      userPrompt: "prompt",
      maxCollectedChars: 5,
    });
    expect(observedSignal?.aborted).toBe(true);
    expect(capped.text).toBe("12345");
    expect(capped.finishReason).toBe("length");

    const callerController = new AbortController();
    hoisted.streamGeminiMock.mockImplementationOnce(async () => {
      callerController.abort();
      throw new DOMException("Caller aborted", "AbortError");
    });
    await expect(
      collectNovelcrafterText({
        model: "gemini-2.5-flash",
        systemInstruction: "sys",
        userPrompt: "prompt",
        signal: callerController.signal,
      })
    ).rejects.toThrow("Caller aborted");
  });

  it("Phase 8B BYOK: forwards geminiApiKey strictly to Gemini provider branch", async () => {
    hoisted.streamGeminiMock.mockResolvedValueOnce("stop");
    await collectNovelcrafterText({
      model: "gemini-4-hydrogen",
      systemInstruction: "sys",
      userPrompt: "prompt",
      geminiApiKey: "AIzaSyCollectorByok12345",
    });
    expect(hoisted.streamGeminiMock).toHaveBeenCalledWith(
      "gemini-4-hydrogen",
      "sys",
      "prompt",
      expect.any(Function),
      expect.any(AbortSignal),
      { geminiApiKey: "AIzaSyCollectorByok12345" }
    );

    hoisted.streamOpenAICompatMock.mockResolvedValueOnce("stop");
    await collectNovelcrafterText({
      model: "openai/gpt-oss-120b",
      systemInstruction: "sys",
      userPrompt: "prompt",
      geminiApiKey: "AIzaSyShouldNotLeak12345",
    });
    expect(hoisted.streamOpenAICompatMock.mock.calls[0][6]).toBeUndefined();
  });
});
