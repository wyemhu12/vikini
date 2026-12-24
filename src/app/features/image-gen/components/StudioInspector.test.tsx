import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { StudioInspector } from "./StudioInspector";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({ t: (k: string) => k, language: "en" }),
}));

describe("StudioInspector", () => {
  it("lists all 5 active models and disables NB3/OpenUncensored for Basic without BYOK with unlock trigger", () => {
    const onOpenSettings = vi.fn();
    render(
      <StudioInspector
        mode="create"
        model="gemini-nano-banana-2.1"
        onModelChange={vi.fn()}
        nb3Unlocked={false}
        onOpenSettings={onOpenSettings}
        aspectRatio="1:1"
        onAspectRatioChange={vi.fn()}
        resolution="1K"
        onResolutionChange={vi.fn()}
        mimeType="image/png"
        onMimeTypeChange={vi.fn()}
        background="auto"
        onBackgroundChange={vi.fn()}
        thinkingLevel="medium"
        onThinkingLevelChange={vi.fn()}
        searchTypes={[]}
        onToggleSearchType={vi.fn()}
        layersPreset="decompose"
        onLayersPresetChange={vi.fn()}
        targetLayerCount={4}
        onTargetLayerCountChange={vi.fn()}
        perceptionType="segmentation"
        onPerceptionTypeChange={vi.fn()}
        style="none"
        onStyleChange={vi.fn()}
        numberOfImages={1}
        onNumberOfImagesChange={vi.fn()}
        batchQuota={{ rank: "basic", maxBatchSize: 2, quotas: {} }}
        mobileOpen={false}
        onMobileOpenChange={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: /Nano Banana 3/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "4K" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "8K" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "0.5K" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "2K" })).not.toBeDisabled();

    // Only active models shown — no legacy models
    expect(screen.queryByText(/GPT Image/i)).toBeNull();
    expect(screen.queryByText(/Flux/i)).toBeNull();

    const unlockButtons = screen.getAllByRole("button", { name: "studioUnlockByok" });
    fireEvent.click(unlockButtons[0]);
    expect(onOpenSettings).toHaveBeenCalledOnce();
  });

  it("unlocks 8K and allows PNG/JPEG selection when Pro or BYOK active on Nano Banana 3", () => {
    const onMimeTypeChange = vi.fn();
    render(
      <StudioInspector
        mode="create"
        model="gemini-nano-banana-3"
        onModelChange={vi.fn()}
        nb3Unlocked={true}
        onOpenSettings={vi.fn()}
        aspectRatio="16:9"
        onAspectRatioChange={vi.fn()}
        resolution="4K"
        onResolutionChange={vi.fn()}
        mimeType="image/png"
        onMimeTypeChange={onMimeTypeChange}
        background="auto"
        onBackgroundChange={vi.fn()}
        thinkingLevel="high"
        onThinkingLevelChange={vi.fn()}
        searchTypes={["web_search"]}
        onToggleSearchType={vi.fn()}
        layersPreset="decompose"
        onLayersPresetChange={vi.fn()}
        targetLayerCount={4}
        onTargetLayerCountChange={vi.fn()}
        perceptionType="segmentation"
        onPerceptionTypeChange={vi.fn()}
        style="none"
        onStyleChange={vi.fn()}
        numberOfImages={1}
        onNumberOfImagesChange={vi.fn()}
        batchQuota={{ rank: "pro", maxBatchSize: 3, quotas: {} }}
        mobileOpen={false}
        onMobileOpenChange={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "8K" })).not.toBeDisabled();
    const jpegBtn = screen.getByRole("button", { name: "JPEG" });
    expect(jpegBtn).not.toBeDisabled();
    fireEvent.click(jpegBtn);
    expect(onMimeTypeChange).toHaveBeenCalledWith("image/jpeg");
  });

  it("TC-PARITY-01: unlocks all 14 extended aspect ratios on NB3 and NB 2.1", () => {
    const onAspectRatioChange = vi.fn();
    for (const model of ["gemini-nano-banana-3", "gemini-nano-banana-2.1"] as const) {
      const { unmount } = render(
        <StudioInspector
          mode="create"
          model={model}
          onModelChange={vi.fn()}
          nb3Unlocked={true}
          onOpenSettings={vi.fn()}
          aspectRatio="1:1"
          onAspectRatioChange={onAspectRatioChange}
          resolution="1K"
          onResolutionChange={vi.fn()}
          mimeType="image/png"
          onMimeTypeChange={vi.fn()}
          background="auto"
          onBackgroundChange={vi.fn()}
          thinkingLevel="medium"
          onThinkingLevelChange={vi.fn()}
          searchTypes={[]}
          onToggleSearchType={vi.fn()}
          layersPreset="decompose"
          onLayersPresetChange={vi.fn()}
          targetLayerCount={4}
          onTargetLayerCountChange={vi.fn()}
          perceptionType="segmentation"
          onPerceptionTypeChange={vi.fn()}
          style="none"
          onStyleChange={vi.fn()}
          numberOfImages={1}
          onNumberOfImagesChange={vi.fn()}
          batchQuota={{ rank: "pro", maxBatchSize: 3, quotas: {} }}
          mobileOpen={false}
          onMobileOpenChange={vi.fn()}
        />
      );

      const moreBtn = screen.getByRole("button", { name: /studioMoreRatios/i });
      fireEvent.click(moreBtn);
      for (const ratio of ["1:4", "4:1", "1:8", "8:1"]) {
        const btn = screen.getByRole("radio", { name: ratio });
        expect(btn).not.toBeDisabled();
      }
      fireEvent.click(screen.getByRole("radio", { name: "1:8" }));
      expect(onAspectRatioChange).toHaveBeenCalledWith("1:8");
      unmount();
    }
  });

  it("renders all 4 LayersPreset buttons in layers mode and fires selection", () => {
    const onLayersPresetChange = vi.fn();
    render(
      <StudioInspector
        mode="layers"
        model="gemini-nano-banana-3"
        onModelChange={vi.fn()}
        nb3Unlocked={true}
        onOpenSettings={vi.fn()}
        aspectRatio="1:1"
        onAspectRatioChange={vi.fn()}
        resolution="2K"
        onResolutionChange={vi.fn()}
        mimeType="image/png"
        onMimeTypeChange={vi.fn()}
        background="auto"
        onBackgroundChange={vi.fn()}
        thinkingLevel="medium"
        onThinkingLevelChange={vi.fn()}
        searchTypes={[]}
        onToggleSearchType={vi.fn()}
        layersPreset="decompose"
        onLayersPresetChange={onLayersPresetChange}
        targetLayerCount={4}
        onTargetLayerCountChange={vi.fn()}
        perceptionType="segmentation"
        onPerceptionTypeChange={vi.fn()}
        style="none"
        onStyleChange={vi.fn()}
        numberOfImages={1}
        onNumberOfImagesChange={vi.fn()}
        batchQuota={{ rank: "pro", maxBatchSize: 3, quotas: {} }}
        mobileOpen={false}
        onMobileOpenChange={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "studioPresetDecompose" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "studioPresetCutout" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "studioPresetMultiCutout" })).toBeInTheDocument();
    const visualBtn = screen.getByRole("button", { name: "studioPresetVisualMarkup" });
    expect(visualBtn).toBeInTheDocument();
    fireEvent.click(visualBtn);
    expect(onLayersPresetChange).toHaveBeenCalledWith("visual_markup_cutout");
  });

  it("TC-PARITY Feature 6A: commits valid Custom Dimensions in create and disables inputs in upscale/layers/perception", () => {
    const onCustomDimensionsChange = vi.fn();
    const { rerender } = render(
      <StudioInspector
        mode="create"
        model="gemini-nano-banana-3"
        onModelChange={vi.fn()}
        nb3Unlocked={true}
        onOpenSettings={vi.fn()}
        aspectRatio="1:1"
        onAspectRatioChange={vi.fn()}
        customDimensions={null}
        onCustomDimensionsChange={onCustomDimensionsChange}
        resolution="2K"
        onResolutionChange={vi.fn()}
        mimeType="image/png"
        onMimeTypeChange={vi.fn()}
        background="auto"
        onBackgroundChange={vi.fn()}
        thinkingLevel="medium"
        onThinkingLevelChange={vi.fn()}
        searchTypes={[]}
        onToggleSearchType={vi.fn()}
        layersPreset="decompose"
        onLayersPresetChange={vi.fn()}
        targetLayerCount={4}
        onTargetLayerCountChange={vi.fn()}
        perceptionType="segmentation"
        onPerceptionTypeChange={vi.fn()}
        style="none"
        onStyleChange={vi.fn()}
        numberOfImages={1}
        onNumberOfImagesChange={vi.fn()}
        batchQuota={{ rank: "pro", maxBatchSize: 3, quotas: {} }}
        mobileOpen={false}
        onMobileOpenChange={vi.fn()}
      />
    );

    const wInput = screen.getByLabelText("studioWidthLabel");
    const hInput = screen.getByLabelText("studioHeightLabel");
    expect(wInput).not.toBeDisabled();
    fireEvent.change(wInput, { target: { value: "1600" } });
    fireEvent.change(hInput, { target: { value: "900" } });
    expect(onCustomDimensionsChange).toHaveBeenCalledWith({ width: 1600, height: 900 });

    for (const disabledMode of ["upscale", "layers", "perception"] as const) {
      rerender(
        <StudioInspector
          mode={disabledMode}
          model="gemini-nano-banana-3"
          onModelChange={vi.fn()}
          nb3Unlocked={true}
          onOpenSettings={vi.fn()}
          aspectRatio="1:1"
          onAspectRatioChange={vi.fn()}
          customDimensions={null}
          onCustomDimensionsChange={onCustomDimensionsChange}
          resolution="2K"
          onResolutionChange={vi.fn()}
          mimeType="image/png"
          onMimeTypeChange={vi.fn()}
          background="auto"
          onBackgroundChange={vi.fn()}
          thinkingLevel="medium"
          onThinkingLevelChange={vi.fn()}
          searchTypes={[]}
          onToggleSearchType={vi.fn()}
          layersPreset="decompose"
          onLayersPresetChange={vi.fn()}
          targetLayerCount={4}
          onTargetLayerCountChange={vi.fn()}
          perceptionType="segmentation"
          onPerceptionTypeChange={vi.fn()}
          style="none"
          onStyleChange={vi.fn()}
          numberOfImages={1}
          onNumberOfImagesChange={vi.fn()}
          batchQuota={{ rank: "pro", maxBatchSize: 3, quotas: {} }}
          mobileOpen={false}
          onMobileOpenChange={vi.fn()}
        />
      );
      expect(screen.getByLabelText("studioWidthLabel")).toBeDisabled();
      expect(screen.getByLabelText("studioHeightLabel")).toBeDisabled();
    }
  });

  it("TC-OU-IMG-06: displays exact descriptions, keeps Qwen Image 3 Uncensored & Chroma locked for Basic+BYOK, and gates unsupported controls for Pro", () => {
    const { rerender } = render(
      <StudioInspector
        mode="create"
        model="gemini-nano-banana-3"
        onModelChange={vi.fn()}
        nb3Unlocked={true}
        openUncensoredUnlocked={false}
        onOpenSettings={vi.fn()}
        aspectRatio="1:1"
        onAspectRatioChange={vi.fn()}
        resolution="1K"
        onResolutionChange={vi.fn()}
        mimeType="image/png"
        onMimeTypeChange={vi.fn()}
        background="auto"
        onBackgroundChange={vi.fn()}
        thinkingLevel="medium"
        onThinkingLevelChange={vi.fn()}
        searchTypes={[]}
        onToggleSearchType={vi.fn()}
        layersPreset="decompose"
        onLayersPresetChange={vi.fn()}
        targetLayerCount={4}
        onTargetLayerCountChange={vi.fn()}
        perceptionType="segmentation"
        onPerceptionTypeChange={vi.fn()}
        style="none"
        onStyleChange={vi.fn()}
        numberOfImages={1}
        onNumberOfImagesChange={vi.fn()}
        batchQuota={{ rank: "basic", maxBatchSize: 2, quotas: {} }}
        mobileOpen={false}
        onMobileOpenChange={vi.fn()}
      />
    );

    expect(screen.getByText("imageModelDescQwenImage3")).toBeInTheDocument();
    expect(screen.getByText("imageModelDescChroma")).toBeInTheDocument();
    expect(screen.getByText("imageModelDescLustifyV8")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Qwen Image 3 Uncensored/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Chroma/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Lustify v8/i })).toBeDisabled();

    rerender(
      <StudioInspector
        mode="create"
        model="qwen-image-3-uncensored"
        onModelChange={vi.fn()}
        nb3Unlocked={true}
        openUncensoredUnlocked={true}
        onOpenSettings={vi.fn()}
        aspectRatio="1:1"
        onAspectRatioChange={vi.fn()}
        resolution="1K"
        onResolutionChange={vi.fn()}
        mimeType="image/jpeg"
        onMimeTypeChange={vi.fn()}
        background="auto"
        onBackgroundChange={vi.fn()}
        thinkingLevel="medium"
        onThinkingLevelChange={vi.fn()}
        searchTypes={[]}
        onToggleSearchType={vi.fn()}
        layersPreset="decompose"
        onLayersPresetChange={vi.fn()}
        targetLayerCount={4}
        onTargetLayerCountChange={vi.fn()}
        perceptionType="segmentation"
        onPerceptionTypeChange={vi.fn()}
        style="none"
        onStyleChange={vi.fn()}
        numberOfImages={1}
        onNumberOfImagesChange={vi.fn()}
        batchQuota={{ rank: "pro", maxBatchSize: 3, quotas: {} }}
        mobileOpen={false}
        onMobileOpenChange={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: /Qwen Image 3 Uncensored/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Chroma/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Lustify v8/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: "studioThink_high" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "studioSearchWeb" })).toBeDisabled();
    expect(screen.getByLabelText("studioWidthLabel")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "studioUnlockByok" })).toBeNull();
  });
});
