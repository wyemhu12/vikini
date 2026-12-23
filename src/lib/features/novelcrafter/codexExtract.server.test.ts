// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  collectMock: vi.fn(),
}));

vi.mock("./collectNovelcrafterText.server", () => ({
  collectNovelcrafterText: hoisted.collectMock,
}));

import {
  CODEX_EXTRACT_SYSTEM_PROMPT,
  MAX_CODEX_EXTRACT_INPUT_CHARS,
  runCodexAutoExtract,
} from "./codexExtract.server";

describe("codexExtract.server (TC-04)", () => {
  beforeEach(() => {
    hoisted.collectMock.mockReset();
  });

  it("caps analyzed input at 48,000 chars, escapes XML, uses dedicated JSON prompt, and strips beat blocks", async () => {
    hoisted.collectMock.mockResolvedValue({
      text: '{"newEntries":[{"category":"location","name":"Đình Cổ","role":"Temple","summary":"Old shrine","description":"Stone courtyard"}],"updates":[]}',
      model: "gemini-2.5-flash",
      routedModel: "gemini-2.5-flash",
      finishReason: "stop",
    });

    const res = await runCodexAutoExtract({
      conversationId: "123e4567-e89b-12d3-a456-426614174000",
      model: "gemini-2.5-flash",
      scope: "story",
      chapters: [
        {
          id: "ch-1",
          title: "Ch <1>",
          content: `:::nc-beat\nHidden beat\n:::\n\n${"A".repeat(48_050)}`,
        },
        {
          id: "ch-2",
          title: "Ch 2",
          content: "Overflow chapter",
        },
      ],
      existingEntries: [],
    });

    expect(hoisted.collectMock).toHaveBeenCalledTimes(1);
    const call = hoisted.collectMock.mock.calls[0][0];
    expect(call.systemInstruction).toBe(CODEX_EXTRACT_SYSTEM_PROMPT);
    expect(call.userPrompt).toContain("&lt;1&gt;");
    expect(call.userPrompt).not.toContain("Hidden beat");
    expect(res.analyzedChars).toBe(MAX_CODEX_EXTRACT_INPUT_CHARS);
    expect(res.truncatedChaptersCount).toBe(2);
    expect(res.proposals.newEntries[0].name).toBe("Đình Cổ");
    expect(call.responseMimeType).toBe("application/json");
    expect(call.thinkingMode).toBe("minimal");
    expect(call.signal).toBeInstanceOf(AbortSignal);
  });

  it("TC-W2-07: maps invalid JSON from LLM to AppError 502 CODEX_EXTRACT_INVALID_JSON", async () => {
    hoisted.collectMock.mockResolvedValueOnce({
      text: "{bad json",
      model: "gemini-2.5-flash",
      routedModel: "gemini-2.5-flash",
      finishReason: "stop",
    });

    await expect(
      runCodexAutoExtract({
        conversationId: "123e4567-e89b-12d3-a456-426614174000",
        model: "gemini-2.5-flash",
        scope: "chapter",
        chapters: [{ id: "ch-1", title: "Ch 1", content: "Minh entered the courtyard." }],
        existingEntries: [],
      })
    ).rejects.toMatchObject({
      statusCode: 502,
      code: "CODEX_EXTRACT_INVALID_JSON",
    });
  });

  it("Phase 8B BYOK: forwards options.geminiApiKey to collectNovelcrafterText", async () => {
    hoisted.collectMock.mockResolvedValueOnce({
      text: '{"newEntries":[],"updates":[]}',
      model: "gemini-4-hydrogen",
      routedModel: "gemini-4-hydrogen",
      finishReason: "stop",
    });
    await runCodexAutoExtract(
      {
        conversationId: "123e4567-e89b-12d3-a456-426614174000",
        model: "gemini-4-hydrogen",
        scope: "chapter",
        chapters: [{ id: "ch-1", title: "Ch 1", content: "Minh entered the courtyard." }],
        existingEntries: [],
      },
      undefined,
      { geminiApiKey: "AIzaSyCodexByok1234567890" }
    );
    expect(hoisted.collectMock).toHaveBeenCalledWith(
      expect.objectContaining({ geminiApiKey: "AIzaSyCodexByok1234567890" })
    );
  });
});
