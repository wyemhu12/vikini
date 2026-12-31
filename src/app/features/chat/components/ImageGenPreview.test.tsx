import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ImageGenPreview, { resolveImageAspectClass } from "./ImageGenPreview";

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

const mockImageLightboxProps = vi.fn();
vi.mock("./ImageLightbox", () => ({
  default: (props: Record<string, unknown>) => {
    mockImageLightboxProps(props);
    return null;
  },
}));

describe("ImageGenPreview (D4-F05)", () => {
  it("maps supported aspect ratios statically and falls back to aspect-square", () => {
    expect(resolveImageAspectClass("1:1")).toBe("aspect-square");
    expect(resolveImageAspectClass("16:9")).toBe("aspect-video");
    expect(resolveImageAspectClass("9:16")).toBe("aspect-[9/16]");
    expect(resolveImageAspectClass("4:3")).toBe("aspect-[4/3]");
    expect(resolveImageAspectClass("3:4")).toBe("aspect-[3/4]");
    expect(resolveImageAspectClass("3:2")).toBe("aspect-[3/2]");
    expect(resolveImageAspectClass("2:3")).toBe("aspect-[2/3]");
    expect(resolveImageAspectClass("4:5")).toBe("aspect-[4/5]");
    expect(resolveImageAspectClass("5:4")).toBe("aspect-[5/4]");
    expect(resolveImageAspectClass("21:9")).toBe("aspect-[21/9]");
    expect(resolveImageAspectClass(undefined)).toBe("aspect-square");
    expect(resolveImageAspectClass("invalid")).toBe("aspect-square");
  });

  it("locks card width, button aspect-ratio, and img fill without inline styles", () => {
    const { container } = render(
      <ImageGenPreview
        message={{
          id: "m-img-1",
          role: "assistant",
          content: "",
          meta: {
            type: "image_gen",
            prompt: "Wide mountain landscape",
            attachment: { url: "https://signed.example/wide.png" },
            originalOptions: { aspectRatio: "16:9" },
          },
        }}
      />
    );

    const card = container.firstElementChild as HTMLElement;
    expect(card).toHaveClass("w-full", "max-w-sm");
    expect(card.getAttribute("style")).toBeNull();

    const trigger = screen.getByRole("button", { name: "imageFullscreen" });
    expect(trigger).toHaveClass("aspect-video");
    expect(trigger.getAttribute("style")).toBeNull();

    const img = screen.getByRole("img", { name: "Wide mountain landscape" });
    expect(img).toHaveClass("w-full", "h-full", "object-cover");
    expect(img).not.toHaveClass("h-auto");
    expect(img.getAttribute("style")).toBeNull();
  });

  it("renders translated enhancer badge label when enhancer is enabled", () => {
    render(
      <ImageGenPreview
        message={{
          id: "m-img-2",
          role: "assistant",
          content: "",
          meta: {
            type: "image_gen",
            prompt: "Neon street",
            attachment: { url: "https://signed.example/neon.png" },
            originalOptions: { enhancer: true },
          },
        }}
      />
    );

    expect(screen.getByText("imageEnhancerMagic")).toBeInTheDocument();
  });

  it("MINOR-07: passes translated imagePreviewTitle fallback as ImageLightbox imageAlt when prompt is empty", () => {
    mockImageLightboxProps.mockClear();
    render(
      <ImageGenPreview
        message={{
          id: "m-img-3",
          role: "assistant",
          content: "",
          meta: {
            type: "image_gen",
            prompt: "",
            attachment: { url: "https://signed.example/no-prompt.png" },
          },
        }}
      />
    );

    expect(mockImageLightboxProps).toHaveBeenCalledWith(
      expect.objectContaining({ imageAlt: "imagePreviewTitle" })
    );
  });
});
