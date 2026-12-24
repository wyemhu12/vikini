import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UncensoredPromptGuideSheet } from "./UncensoredPromptGuideSheet";

const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) => key,
  }),
}));

describe("UncensoredPromptGuideSheet (TC-UPG-04)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders null for all Gemini Nano Banana models", () => {
    for (const model of [
      "gemini-nano-banana-3",
      "gemini-nano-banana-2.1",
      "gemini-3.1-flash-image",
    ] as const) {
      const { container, unmount } = render(
        <UncensoredPromptGuideSheet model={model} prompt="" onPromptChange={vi.fn()} />
      );
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("opens sheet on qwen-image-3-uncensored, toggles keywords, switches tabs, applies sample with ratio, and copies sample", async () => {
    const user = userEvent.setup();
    const onPromptChange = vi.fn();
    const onAspectRatioChange = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <UncensoredPromptGuideSheet
        model="qwen-image-3-uncensored"
        prompt="Portrait"
        onPromptChange={onPromptChange}
        onAspectRatioChange={onAspectRatioChange}
      />
    );

    await user.click(screen.getByRole("button", { name: "uncensoredGuideTrigger" }));
    expect(screen.getByText("uncensoredGuideTitleQwenImage3")).toBeInTheDocument();

    const keywordsTab = screen.getByRole("tab", { name: "uncensoredGuideTabKeywords" });
    const keywordsPanel = screen.getByRole("tabpanel");
    expect(keywordsTab).toHaveAttribute("aria-controls", keywordsPanel.id);
    expect(keywordsPanel).toHaveAttribute("aria-labelledby", keywordsTab.id);

    await user.click(screen.getByRole("button", { name: /\+ shot on 35mm film/i }));
    expect(onPromptChange).toHaveBeenCalledWith("Portrait, shot on 35mm film");

    const guideTab = screen.getByRole("tab", { name: "uncensoredGuideTabGuide" });
    await user.click(guideTab);
    const guidePanel = screen.getByRole("tabpanel");
    expect(guideTab).toHaveAttribute("aria-controls", guidePanel.id);
    expect(guidePanel).toHaveAttribute("aria-labelledby", guideTab.id);
    expect(screen.getByText("uncensoredGuideFormulaQwenImage3")).toBeInTheDocument();
    expect(screen.getByText("uncensoredGuideAvoidQwenImage3")).toBeInTheDocument();

    const samplesTab = screen.getByRole("tab", { name: "uncensoredGuideTabSamples" });
    await user.click(samplesTab);
    const samplesPanel = screen.getByRole("tabpanel");
    expect(samplesTab).toHaveAttribute("aria-controls", samplesPanel.id);
    expect(samplesPanel).toHaveAttribute("aria-labelledby", samplesTab.id);
    const copyBtns = screen.getAllByRole("button", { name: "copy" });
    await user.click(copyBtns[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(mockToastSuccess).toHaveBeenCalledWith("uncensoredGuideCopied");

    const useBtns = screen.getAllByRole("button", { name: "uncensoredGuideUseSample" });
    fireEvent.click(useBtns[0]);
    expect(onAspectRatioChange).toHaveBeenCalledWith("16:9");
    expect(mockToastSuccess).toHaveBeenCalledWith("uncensoredGuideSampleApplied");
  });

  it("shows toast.error when adding keyword would exceed maxPromptChars", async () => {
    const user = userEvent.setup();
    const onPromptChange = vi.fn();
    render(
      <UncensoredPromptGuideSheet
        model="chroma"
        prompt={"x".repeat(1498)}
        onPromptChange={onPromptChange}
        maxPromptChars={1500}
      />
    );

    await user.click(screen.getByRole("button", { name: "uncensoredGuideTrigger" }));
    await user.click(screen.getByRole("button", { name: /\+ wide establishing shot/i }));
    expect(mockToastError).toHaveBeenCalledWith("studioPromptMaxCharsExceeded");
    expect(onPromptChange).not.toHaveBeenCalled();
  });

  it("opens tailored prompt guide sheet for Venice AI lustify-v8", async () => {
    const user = userEvent.setup();
    render(
      <UncensoredPromptGuideSheet
        model="lustify-v8"
        prompt=""
        onPromptChange={vi.fn()}
        onAspectRatioChange={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "uncensoredGuideTrigger" }));
    expect(screen.getByText("uncensoredGuideTitleLustify")).toBeInTheDocument();
  });
});
