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
  hasMarkupStroke: false,
  addStroke: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
  invertMask: vi.fn(),
  clearMask: vi.fn(),
  exportBinaryMaskFile: vi.fn(async () => null),
  exportVisualMarkupFile: vi.fn(async () => new File(["mk"], "mk.png", { type: "image/png" })),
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

  it("TC-OPT-08: renders 6 starter template WebP images with eager priority, dimensions, and skeleton lifecycle", () => {
    const { container } = render(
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
        onSelectTemplate={vi.fn()}
        onSendToMode={vi.fn()}
        onVariation={vi.fn()}
        onToggleFavorite={vi.fn()}
        onDeleteRequest={vi.fn()}
      />
    );

    const imgs = container.querySelectorAll("img");
    expect(imgs.length).toBe(6);
    expect(screen.getAllByTestId("studio-preview-skeleton")).toHaveLength(6);

    for (const img of Array.from(imgs)) {
      expect(img.getAttribute("src")).toMatch(/^\/templates\/.*\.webp$/);
      expect(img).toHaveAttribute("loading", "eager");
      expect(img).toHaveAttribute("fetchpriority", "high");
      expect(img).toHaveAttribute("decoding", "async");
      expect(img).toHaveAttribute("width", "512");
      expect(img).toHaveAttribute("height", "384");
      expect(img.parentElement?.className).not.toContain("bg-(--bg)");
      fireEvent.load(img);
    }

    expect(screen.queryByTestId("studio-preview-skeleton")).not.toBeInTheDocument();
  });

  it("TC-PARITY: renders EditThreadBar + Draw Markup overlay in visual_markup_cutout mode", () => {
    const rootImg: StudioImageRecord = {
      id: "m-root",
      url: "https://cdn/root.png",
      prompt: "Root",
      storagePath: "u/c/root.png",
      model: "gemini-nano-banana-3",
    };
    const childImg: StudioImageRecord = {
      id: "m-edit1",
      url: "https://cdn/edit1.png",
      prompt: "Edit 1",
      storagePath: "u/c/edit1.png",
      parentMessageId: "m-root",
      model: "gemini-nano-banana-3",
    };
    const onToggleMarkupActive = vi.fn();

    render(
      <StudioStage
        images={[childImg, rootImg]}
        activeImage={childImg}
        mode="layers"
        layersPreset="visual_markup_cutout"
        nb3Unlocked={true}
        generating={false}
        generatingLabel={null}
        maskController={noopMaskController}
        maskActive={false}
        markupActive={true}
        onToggleMaskActive={vi.fn()}
        onToggleMarkupActive={onToggleMarkupActive}
        onMaskDimensionsReady={vi.fn()}
        editLineage={{
          chain: [
            { image: rootImg, depth: 0, isCurrent: false },
            { image: childImg, depth: 1, isCurrent: true },
          ],
          childBranches: [],
        }}
        onSelectImage={vi.fn()}
        onOpenLightbox={vi.fn()}
        onSelectTemplate={vi.fn()}
        onSendToMode={vi.fn()}
        onVariation={vi.fn()}
        onToggleFavorite={vi.fn()}
        onDeleteRequest={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "studioThreadOriginal" })).toBeInTheDocument();
    const drawMarkupBtn = screen.getByRole("button", { name: "studioDrawMarkup" });
    fireEvent.click(drawMarkupBtn);
    expect(onToggleMarkupActive).toHaveBeenCalledOnce();
    // In markup mode, Invert Mask button is hidden while Brush & Eraser remain visible
    expect(screen.getByText("studioMarkupHint")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "studioMaskInvert" })).not.toBeInTheDocument();
  });

  it("TC-A3-05: displays sourceHandoff image instead of old activeImage when activeImage is null or stale", () => {
    const staleActive: StudioImageRecord = {
      id: "m-old",
      url: "https://cdn/old.png",
      prompt: "Old image",
      storagePath: "u/c/old.png",
      model: "gemini-nano-banana-3",
    };

    const { container } = render(
      <StudioStage
        images={[staleActive]}
        activeImage={staleActive}
        sourceHandoff={{
          storagePath: "u/c/handoff.png",
          url: "https://cdn/handoff.png",
        }}
        mode="edit_mask"
        nb3Unlocked={true}
        generating={false}
        generatingLabel={null}
        maskController={noopMaskController}
        maskActive={true}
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

    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("src")).toBe("https://cdn/handoff.png");
  });

  it("TC-W3-02 (A3-11): enables SplitCompareSlider by default on perception images, allows toggling off/on, and resets on new image", () => {
    const p1: StudioImageRecord = {
      id: "perc-1",
      url: "https://cdn/perc-1.png",
      prompt: "Focus depth",
      model: "gemini-nano-banana-3",
      studioMode: "perception",
      storagePath: "u/c/perc-1.png",
      sourceAsset: { storagePath: "u/c/orig-1.png", url: "https://cdn/orig-1.png" },
    };
    const p2: StudioImageRecord = {
      id: "perc-2",
      url: "https://cdn/perc-2.png",
      prompt: "Relight",
      model: "gemini-nano-banana-3",
      studioMode: "perception",
      storagePath: "u/c/perc-2.png",
      sourceAsset: { storagePath: "u/c/orig-2.png", url: "https://cdn/orig-2.png" },
    };

    const { rerender } = render(
      <StudioStage
        images={[p1, p2]}
        activeImage={p1}
        mode="perception"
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

    expect(screen.getByRole("slider")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "studioCompareSplit" }));
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "studioCompareSplit" }));
    expect(screen.getByRole("slider")).toBeInTheDocument();

    // Toggling off p1 then switching to p2 resets back to default enabled
    fireEvent.click(screen.getByRole("button", { name: "studioCompareSplit" }));
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    rerender(
      <StudioStage
        images={[p1, p2]}
        activeImage={p2}
        mode="perception"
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
    expect(screen.getByRole("slider")).toBeInTheDocument();
  });
});
