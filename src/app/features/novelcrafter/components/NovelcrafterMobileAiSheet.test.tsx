// /app/features/novelcrafter/components/NovelcrafterMobileAiSheet.test.tsx
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import NovelcrafterMobileAiSheet from "./NovelcrafterMobileAiSheet";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("NovelcrafterMobileAiSheet (TC-P3-10)", () => {
  it("renders Write, Feedback, Brainstorm tabs, First Draft CTA, and Composer for full mobile AI parity", () => {
    const state = createDefaultStoryState();
    const onRunFirstDraft = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <NovelcrafterMobileAiSheet
        open={true}
        onOpenChange={onOpenChange}
        isStreaming={false}
        selection={null}
        selectedModel={state.selectedModel}
        routing={state.routing}
        gems={[]}
        personas={[]}
        openFeedbackCount={2}
        onTriggerStream={vi.fn().mockResolvedValue(undefined)}
        onStopStream={vi.fn()}
        onRunFirstDraft={onRunFirstDraft}
        onRunWrite={vi.fn()}
        onRunFeedback={vi.fn()}
        onRunBrainstorm={vi.fn()}
        onToggleFeedbackGutter={vi.fn()}
        onOpenQuickCheck={vi.fn()}
      />
    );

    expect(screen.getByRole("tab", { name: "novelcrafterSlotWrite" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.getByRole("tab", { name: "novelcrafterSlotFeedback" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "novelcrafterSlotBrainstorm" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "novelcrafterQuickCheckBtn" })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "novelcrafterComposerFormAria" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "novelcrafterDraftChapterBtn" }));
    expect(onRunFirstDraft).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
