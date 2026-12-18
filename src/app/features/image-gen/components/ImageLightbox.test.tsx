import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import ImageLightbox from "./ImageLightbox";
import type { StudioImageRecord as GeneratedImage } from "@/types/image-gen";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    t: (k: string) => k,
    language: "vi",
  }),
}));

const images: GeneratedImage[] = [
  { id: "i1", url: "https://example.com/1.png", prompt: "First", model: "flash" },
  { id: "i2", url: "https://example.com/2.png", prompt: "Second", model: "pro" },
];

describe("image-gen/ImageLightbox (TC-W3-05, WP-4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders Radix Dialog with bilingual labels, --on-accent badges, navigation, Escape and backdrop click", () => {
    const onClose = vi.fn();
    const onNavigate = vi.fn();
    render(
      <ImageLightbox
        images={images}
        currentIndex={0}
        onClose={onClose}
        onNavigate={onNavigate}
        onRemix={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();

    const nextBtn = screen.getByRole("button", { name: "nextImage" });
    fireEvent.click(nextBtn);
    expect(onNavigate).toHaveBeenCalledWith(1);

    for (const label of [
      "studioZoomOut",
      "studioZoomIn",
      "close",
      "studioEdit",
      "studioDownload",
    ]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }

    const reuseBtn = screen.getByRole("button", { name: /studioReuse/i });
    expect(reuseBtn.className).toContain("text-(--on-accent)");

    // Backdrop click closes
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Escape closes
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("TC-W3-03 (A3-12): separates framer-motion wrapper from [data-testid='lightbox-zoom-layer'] and retains zoom transform", () => {
    render(
      <ImageLightbox
        images={images}
        currentIndex={0}
        onClose={vi.fn()}
        onNavigate={vi.fn()}
        onRemix={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const zoomLayer = screen.getByTestId("lightbox-zoom-layer");
    expect(zoomLayer).toBeInTheDocument();
    expect(zoomLayer.style.transform).toContain("scale(1)");

    fireEvent.click(screen.getByRole("button", { name: "studioZoomIn" }));
    expect(zoomLayer.style.transform).toContain("scale(1.25)");
    expect(zoomLayer.parentElement).not.toBeNull();
    expect(zoomLayer.parentElement?.style.transform).not.toContain("scale(1.25)");
  });
});
