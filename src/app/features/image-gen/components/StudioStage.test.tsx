import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { StudioStage } from "./StudioStage";
import type { StudioImageRecord } from "@/types/image-gen";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({ t: (k: string) => k, language: "en" }),
}));

const noopMaskController = {
  tool: "brush" as const,
  setTool: vi.fn(),
  brushSizePx: 24,
  setBrushSizePx: vi.fn(),
  snapshot: { strokes: [], inverted: false },
  canUndo: false,
  canRedo: false,
  hasMask: false,
  addStroke: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
  invertMask: vi.fn(),
  clearMask: vi.fn(),
  exportBinaryMaskFile: vi.fn(async () => null),
};

describe("StudioStage", () => {
  it("renders starter templates when empty and loading indicator when generating", () => {
    const onSelectTemplate = vi.fn();
    const { rerender } = render(
      <StudioStage
        images={[]}
        activeImage={null}
        mode="create"
        nb3Unlocked={false}
        generating={false}
        generatingLabel={null}
        maskController={noopMaskController}
        maskActive={false}
        onToggleMaskActive={vi.fn()}
        onMaskDimensionsReady={vi.fn()}
        onSelectImage={vi.fn()}
        onOpenLightbox={vi.fn()}
        onSelectTemplate={onSelectTemplate}
        onSendToMode={vi.fn()}
        onVariation={vi.fn()}
        onToggleFavorite={vi.fn()}
        onDeleteRequest={vi.fn()}
      />
    );
    expect(screen.getByText("studioEmptyTitle")).toBeInTheDocument();

    rerender(
      <StudioStage
        images={[]}
        activeImage={null}
        mode="create"
        nb3Unlocked={true}
        generating={true}
        generatingLabel="Generating (5s)"
        maskController={noopMaskController}
        maskActive={false}
        onToggleMaskActive={vi.fn()}
        onMaskDimensionsReady={vi.fn()}
        onSelectImage={vi.fn()}
        onOpenLightbox={vi.fn()}
        onSelectTemplate={onSelectTemplate}
        onSendToMode={vi.fn()}
        onVariation={vi.fn()}
        onToggleFavorite={vi.fn()}
        onDeleteRequest={vi.fn()}
      />
    );
    expect(screen.getByText("Generating (5s)")).toBeInTheDocument();
  });

  it("disables NB3-only stage handoff buttons for Basic without BYOK and renders layers viewer", () => {
    const active: StudioImageRecord = {
      id: "m1",
      url: "https://cdn/composite.png",
      prompt: "Decomposed product",
      model: "gemini-nano-banana-3",
      storagePath: "u/c/gen-1.png",
      layers: [
        {
          index: 0,
          label: "Foreground",
          isBackground: false,
          storagePath: "u/c/l0.png",
          url: "https://cdn/l0.png",
        },
        {
          index: 1,
          label: "Background",
          isBackground: true,
          storagePath: "u/c/l1.png",
          url: "https://cdn/l1.png",
        },
      ],
    };

    render(
      <StudioStage
        images={[active]}
        activeImage={active}
        mode="create"
        nb3Unlocked={false}
        generating={false}
        generatingLabel={null}
        maskController={noopMaskController}
        maskActive={false}
        onToggleMaskActive={vi.fn()}
        onMaskDimensionsReady={vi.fn()}
        onSelectImage={vi.fn()}
        onOpenLightbox={vi.fn()}
        onSelectTemplate={vi.fn()}
        onSendToMode={vi.fn()}
        onVariation={vi.fn()}
        onToggleFavorite={vi.fn()}
        onDeleteRequest={vi.fn()}
      />
    );

    expect(screen.getByText("Foreground")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "studioModeUpscale" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "studioModeLayers" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "studioModePerception" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "studioEdit" })).not.toBeDisabled();
  });

  it("toggles SplitCompareSlider when sourceAsset and url are both present", () => {
    const active: StudioImageRecord = {
      id: "m2",
      url: "https://cdn/upscaled.png",
      prompt: "4K upscale",
      model: "gemini-nano-banana-3",
      storagePath: "u/c/gen-2.png",
      sourceAsset: { storagePath: "u/c/gen-1.png", url: "https://cdn/orig.png" },
    };

    render(
      <StudioStage
        images={[active]}
        activeImage={active}
        mode="upscale"
        nb3Unlocked={true}
        generating={false}
        generatingLabel={null}
        maskController={noopMaskController}
        maskActive={false}
        onToggleMaskActive={vi.fn()}
        onMaskDimensionsReady={vi.fn()}
        onSelectImage={vi.fn()}
        onOpenLightbox={vi.fn()}
        onSelectTemplate={vi.fn()}
        onSendToMode={vi.fn()}
        onVariation={vi.fn()}
        onToggleFavorite={vi.fn()}
        onDeleteRequest={vi.fn()}
      />
    );

    const compareBtn = screen.getByRole("button", { name: "studioCompareSplit" });
    fireEvent.click(compareBtn);
    expect(screen.getByRole("slider")).toBeInTheDocument();
  });
});
