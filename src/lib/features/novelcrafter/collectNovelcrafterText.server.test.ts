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
    expect(res.finishReason).toBe("stop");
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
      undefined,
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
});
