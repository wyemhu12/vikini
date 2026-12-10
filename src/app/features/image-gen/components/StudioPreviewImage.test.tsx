import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { StudioPreviewImage } from "./StudioPreviewImage";

describe("StudioPreviewImage (TC-OPT-04..07)", () => {
  afterEach(() => {
    cleanup();
  });

  it("TC-OPT-04: renders wrapper, skeleton while loading, optimized attributes, and transitions to opacity-100 on load", () => {
    const { container, rerender } = render(
      <StudioPreviewImage
        src="/templates/template_anime.webp"
        alt="Anime"
        width={512}
        height={384}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        containerClassName="aspect-4/3 w-full bg-(--surface)"
      />
    );

    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain("relative");
    expect(wrapper.className).toContain("overflow-hidden");

    const skeleton = screen.getByTestId("studio-preview-skeleton");
    expect(skeleton).toBeInTheDocument();

    const img = screen.getByAltText("Anime") as HTMLImageElement;
    expect(img).toHaveAttribute("width", "512");
    expect(img).toHaveAttribute("height", "384");
    expect(img).toHaveAttribute("loading", "eager");
    expect(img).toHaveAttribute("decoding", "async");
    expect(img).toHaveAttribute("fetchpriority", "high");
    expect(img.className).toContain("opacity-0");

    fireEvent.load(img);
    expect(screen.queryByTestId("studio-preview-skeleton")).not.toBeInTheDocument();
    expect(img.className).toContain("opacity-100");

    // Verify Tailwind merge resolves relative vs absolute when StyleSelector passes absolute inset-0
    rerender(
      <StudioPreviewImage
        src="/styles/style_anime.webp"
        alt=""
        width={192}
        height={192}
        containerClassName="absolute inset-0 h-full w-full bg-(--surface)"
      />
    );
    const mergedWrapper = container.firstElementChild as HTMLElement;
    expect(mergedWrapper.className).toContain("absolute");
    expect(mergedWrapper.className).not.toContain("relative");
  });

  it("TC-OPT-05: immediately marks image loaded when already cached (complete=true, naturalWidth>0)", () => {
    const originalComplete = Object.getOwnPropertyDescriptor(
      HTMLImageElement.prototype,
      "complete"
    );
    const originalNaturalWidth = Object.getOwnPropertyDescriptor(
      HTMLImageElement.prototype,
      "naturalWidth"
    );

    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => true,
    });
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", {
      configurable: true,
      get: () => 512,
    });

    try {
      render(
        <StudioPreviewImage
          src="/templates/template_clay.webp"
          alt="Clay"
          width={512}
          height={384}
        />
      );

      expect(screen.queryByTestId("studio-preview-skeleton")).not.toBeInTheDocument();
      const img = screen.getByAltText("Clay");
      expect(img.className).toContain("opacity-100");
    } finally {
      if (originalComplete) {
        Object.defineProperty(HTMLImageElement.prototype, "complete", originalComplete);
      } else {
        delete (HTMLImageElement.prototype as { complete?: unknown }).complete;
      }
      if (originalNaturalWidth) {
        Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", originalNaturalWidth);
      } else {
        delete (HTMLImageElement.prototype as { naturalWidth?: unknown }).naturalWidth;
      }
    }
  });

  it("TC-OPT-06: resets to skeleton and opacity-0 when src changes dynamically", () => {
    const { rerender } = render(
      <StudioPreviewImage
        src="/templates/template_anime.webp"
        alt="Preview"
        width={512}
        height={384}
      />
    );

    const imgA = screen.getByAltText("Preview");
    fireEvent.load(imgA);
    expect(screen.queryByTestId("studio-preview-skeleton")).not.toBeInTheDocument();
    expect(imgA.className).toContain("opacity-100");

    rerender(
      <StudioPreviewImage
        src="/templates/template_neon.webp"
        alt="Preview"
        width={512}
        height={384}
      />
    );

    expect(screen.getByTestId("studio-preview-skeleton")).toBeInTheDocument();
    const imgB = screen.getByAltText("Preview");
    expect(imgB.className).toContain("opacity-0");

    fireEvent.load(imgB);
    expect(screen.queryByTestId("studio-preview-skeleton")).not.toBeInTheDocument();
    expect(imgB.className).toContain("opacity-100");
  });

  it("TC-OPT-07: shows token-compliant fallback and hides img on error (and when complete=true, naturalWidth=0)", () => {
    const { rerender } = render(
      <StudioPreviewImage
        src="/templates/broken.webp"
        alt="Broken"
        width={512}
        height={384}
        showErrorIcon
      />
    );

    const img = screen.getByAltText("Broken");
    fireEvent.error(img);

    expect(screen.queryByTestId("studio-preview-skeleton")).not.toBeInTheDocument();
    expect(screen.queryByAltText("Broken")).not.toBeInTheDocument();

    const fallback = screen.getByTestId("studio-preview-fallback");
    expect(fallback.className).toContain("absolute");
    expect(fallback.className).toContain("inset-0");
    expect(fallback.className).toContain("bg-(--raised)");

    const icon = fallback.querySelector("svg");
    expect(icon).toBeInTheDocument();
    expect(icon).toHaveAttribute("aria-hidden", "true");
    const iconClass = icon?.getAttribute("class") ?? "";
    expect(iconClass).toContain("text-(--muted)");
    expect(iconClass).not.toContain("text-(--faint)");

    // When showErrorIcon is false, icon should not render
    rerender(
      <StudioPreviewImage
        src="/styles/broken_style.webp"
        alt="Broken Style"
        width={192}
        height={192}
        showErrorIcon={false}
      />
    );
    fireEvent.error(screen.getByAltText("Broken Style"));
    const fallbackNoIcon = screen.getByTestId("studio-preview-fallback");
    expect(fallbackNoIcon.querySelector("svg")).not.toBeInTheDocument();

    // Cached broken image case: complete = true, naturalWidth = 0
    const originalComplete = Object.getOwnPropertyDescriptor(
      HTMLImageElement.prototype,
      "complete"
    );
    const originalNaturalWidth = Object.getOwnPropertyDescriptor(
      HTMLImageElement.prototype,
      "naturalWidth"
    );
    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => true,
    });
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", {
      configurable: true,
      get: () => 0,
    });

    try {
      rerender(
        <StudioPreviewImage
          src="/templates/cached_broken.webp"
          alt="Cached Broken"
          width={512}
          height={384}
          showErrorIcon
        />
      );
      expect(screen.queryByTestId("studio-preview-skeleton")).not.toBeInTheDocument();
      expect(screen.queryByAltText("Cached Broken")).not.toBeInTheDocument();
      expect(screen.getByTestId("studio-preview-fallback")).toBeInTheDocument();
    } finally {
      if (originalComplete) {
        Object.defineProperty(HTMLImageElement.prototype, "complete", originalComplete);
      } else {
        delete (HTMLImageElement.prototype as { complete?: unknown }).complete;
      }
      if (originalNaturalWidth) {
        Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", originalNaturalWidth);
      } else {
        delete (HTMLImageElement.prototype as { naturalWidth?: unknown }).naturalWidth;
      }
    }
  });
});
