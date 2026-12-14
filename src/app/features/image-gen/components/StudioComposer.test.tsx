import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { StudioComposer } from "./StudioComposer";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({ t: (k: string) => k, language: "en" }),
}));

describe("StudioComposer", () => {
  it("greys out NB3 specialized modes when nb3Unlocked=false and enables promptless upscale when unlocked", () => {
    const onModeChange = vi.fn();
    const { rerender } = render(
      <StudioComposer
        mode="create"
        onModeChange={onModeChange}
        model="gemini-nano-banana-2.1"
        nb3Unlocked={false}
        prompt=""
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByRole("tab", { name: "studioModeCreate" })).not.toBeDisabled();
    expect(screen.getByRole("tab", { name: "studioModeEditMask" })).not.toBeDisabled();
    expect(screen.getByRole("tab", { name: "studioModeUpscale" })).toBeDisabled();
    expect(screen.getByRole("tab", { name: "studioModeSvgLayering" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "studioGenerateAction" })).toBeDisabled();

    rerender(
      <StudioComposer
        mode="upscale"
        onModeChange={onModeChange}
        model="gemini-nano-banana-3"
        nb3Unlocked={true}
        prompt=""
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={true}
        sourcePreviewUrl="https://cdn/base.png"
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByRole("tab", { name: "studioModeUpscale" })).not.toBeDisabled();
    // Prompt is optional in upscale mode when active source image exists
    expect(screen.getByRole("button", { name: "studioGenerateAction" })).not.toBeDisabled();
    expect(screen.getByText("0/14 studioRefsCount")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "studioPromptTools" }));
    expect(screen.getByLabelText("studioNegativePrompt")).toBeInTheDocument();
  });

  it("TC-PARITY: renders PDF/Video reference chips, applies reservedSlots, and shows batch upscale queue badge", () => {
    const pdfFile = new File(["%PDF"], "brief.pdf", { type: "application/pdf" });
    const mp4File = new File(["mp4"], "motion.mp4", { type: "video/mp4" });

    const { rerender } = render(
      <StudioComposer
        mode="create"
        onModeChange={vi.fn()}
        model="gemini-nano-banana-3"
        nb3Unlocked={true}
        prompt="Poster"
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[pdfFile, mp4File]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={false}
        reservedSlots={2}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByText("brief.pdf")).toBeInTheDocument();
    expect(screen.getByText("motion.mp4")).toBeInTheDocument();
    expect(screen.getByText("2/12 studioRefsCount")).toBeInTheDocument();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput.accept).toContain("application/pdf");
    expect(fileInput.accept).toContain("video/mp4");

    rerender(
      <StudioComposer
        mode="upscale"
        onModeChange={vi.fn()}
        model="gemini-nano-banana-3"
        nb3Unlocked={true}
        prompt=""
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        isEnhancerOn={false}
        onEnhancerToggle={vi.fn()}
        referenceImages={[
          new File(["a"], "1.png", { type: "image/png" }),
          new File(["b"], "2.png", { type: "image/png" }),
        ]}
        onReferenceImagesChange={vi.fn()}
        hasActiveSourceImage={true}
        sourcePreviewUrl="https://cdn/base.png"
        reservedSlots={1}
        promptHistory={[]}
        onClearHistory={vi.fn()}
        generating={false}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByText("studioBatchUpscaleQueue")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "studioBatchUpscaleAction" })).toBeInTheDocument();
  });
});
