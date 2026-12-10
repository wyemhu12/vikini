import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { StudioInspector } from "./StudioInspector";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({ t: (k: string) => k, language: "en" }),
}));

describe("StudioInspector", () => {
  it("lists only 3 active models and disables NB3/4K/8K for Basic without BYOK with unlock trigger", () => {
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
});
