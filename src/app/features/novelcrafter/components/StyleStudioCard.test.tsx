// /app/features/novelcrafter/components/StyleStudioCard.test.tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import StyleStudioCard from "./StyleStudioCard";

const { runWizardStreamMock } = vi.hoisted(() => ({
  runWizardStreamMock: vi.fn(),
}));

vi.mock("../utils/storyWizardStream", () => ({
  runNovelcrafterWizardStream: runWizardStreamMock,
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) => key,
  }),
}));

describe("StyleStudioCard", () => {
  beforeEach(() => {
    runWizardStreamMock.mockReset();
  });

  it("switches style mode tabs, selects a featured preset, and toggles Anti-AI-Slop", () => {
    const onUpdate = vi.fn();
    const state = createDefaultStoryState();
    render(
      <StyleStudioCard
        storyBible={{
          ...state.storyBible,
          styleMode: "featured",
          stylePresetId: "modern_viet_literary",
        }}
        onUpdateStoryBible={onUpdate}
        conversationId="11111111-1111-4111-8111-111111111111"
        selectedModel="gemini-4-neon"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /ncStylePresetNoirTitle/i }));
    expect(onUpdate).toHaveBeenCalledWith({
      styleMode: "featured",
      stylePresetId: "noir_thriller",
    });

    fireEvent.click(screen.getByRole("button", { name: /ncStyleAntiSlopOn/i }));
    expect(onUpdate).toHaveBeenCalledWith({ antiAiSlop: false });

    fireEvent.click(screen.getByRole("tab", { name: "ncStyleTabMatch" }));
    expect(onUpdate).toHaveBeenCalledWith({ styleMode: "match" });
  });

  it("disables Style DNA analyze button below 50 chars and extracts DNA on valid sample", async () => {
    runWizardStreamMock.mockResolvedValueOnce(
      "<style_dna><summary>Crisp cadence</summary><tags>Ngắn | Lạnh</tags><rules>- Sparse adjectives.</rules></style_dna>"
    );
    const onUpdate = vi.fn();
    const state = createDefaultStoryState();
    const validSample =
      "Mưa rơi trên phố vắng, anh đứng yên trước cửa gỗ cũ và lắng nghe tiếng đồng hồ vọng lại.";

    const { rerender } = render(
      <StyleStudioCard
        storyBible={{ ...state.storyBible, styleMode: "match", styleSample: "Quá ngắn" }}
        onUpdateStoryBible={onUpdate}
        conversationId="11111111-1111-4111-8111-111111111111"
        selectedModel="gemini-4-neon"
      />
    );

    expect(screen.getByRole("button", { name: /ncStyleAnalyzeBtn/i })).toBeDisabled();

    rerender(
      <StyleStudioCard
        storyBible={{ ...state.storyBible, styleMode: "match", styleSample: validSample }}
        onUpdateStoryBible={onUpdate}
        conversationId="11111111-1111-4111-8111-111111111111"
        selectedModel="gemini-4-neon"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /ncStyleAnalyzeBtn/i }));
    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          styleMode: "match",
          styleDna: expect.stringContaining("Crisp cadence"),
        })
      );
    });
  });
});
