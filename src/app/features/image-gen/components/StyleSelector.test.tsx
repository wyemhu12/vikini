// src/app/features/image-gen/components/StyleSelector.test.tsx
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import StyleSelector, { STYLE_THUMBNAILS, STYLE_THUMBNAIL_DIMENSIONS } from "./StyleSelector";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("StyleSelector (4B TC-07)", () => {
  it("exposes the selected style with aria-pressed and theme tokens", () => {
    const onSelect = vi.fn();
    const { container } = render(<StyleSelector selectedStyle="anime" onSelect={onSelect} />);

    const anime = screen.getByRole("button", { name: "styleAnime" });
    expect(anime).toHaveAttribute("aria-pressed", "true");
    expect(anime.className).toContain("border-(--accent)");
    const photo = screen.getByRole("button", { name: "stylePhoto" });
    expect(photo).toHaveAttribute("aria-pressed", "false");

    const classes = Array.from(container.querySelectorAll("*")).map(
      (el) => el.getAttribute("class") ?? ""
    );
    expect(
      classes.filter((c) => /(text-\[(10|11)px\]|purple|border-primary|ring-primary)/.test(c))
    ).toEqual([]);

    fireEvent.click(photo);
    expect(onSelect).toHaveBeenCalledWith("photorealistic");
  });

  it("TC-OPT-03: maps all 18 style thumbnails to valid WebP files with zero leftover PNGs", () => {
    expect(STYLE_THUMBNAIL_DIMENSIONS).toEqual({ width: 192, height: 192 });
    const entries = Object.entries(STYLE_THUMBNAILS);
    expect(entries).toHaveLength(18);

    for (const [, url] of entries) {
      expect(url).toMatch(/^\/styles\/style_[a-z0-9_]+\.webp$/);
      const filePath = path.resolve(process.cwd(), "public", url.slice(1));
      expect(fs.existsSync(filePath), `${filePath} must exist`).toBe(true);

      const buf = fs.readFileSync(filePath);
      expect(buf.byteLength).toBeGreaterThan(0);
      expect(buf.byteLength).toBeLessThanOrEqual(50 * 1024);
      expect(buf.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(buf.subarray(8, 12).toString("ascii")).toBe("WEBP");
    }

    const stylesDir = path.resolve(process.cwd(), "public/styles");
    const leftoverPngs = fs.readdirSync(stylesDir).filter((f) => f.endsWith(".png"));
    expect(leftoverPngs).toEqual([]);
  });

  it("TC-OPT-09: renders 18 lazy-loaded style images with dimensions, skeleton lifecycle, and design tokens", () => {
    const { container } = render(<StyleSelector selectedStyle="anime" onSelect={vi.fn()} />);

    const imgs = container.querySelectorAll("img");
    expect(imgs.length).toBe(18);
    expect(screen.getAllByTestId("studio-preview-skeleton")).toHaveLength(18);

    for (const img of Array.from(imgs)) {
      expect(img.getAttribute("src")).toMatch(/^\/styles\/style_[a-z0-9_]+\.webp$/);
      expect(img).toHaveAttribute("alt", "");
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("fetchpriority", "low");
      expect(img).toHaveAttribute("decoding", "async");
      expect(img).toHaveAttribute("width", "192");
      expect(img).toHaveAttribute("height", "192");
      fireEvent.load(img);
    }

    expect(screen.queryByTestId("studio-preview-skeleton")).not.toBeInTheDocument();

    const classes = Array.from(container.querySelectorAll("*")).map(
      (el) => el.getAttribute("class") ?? ""
    );
    expect(
      classes.filter((c) => /(text-\[(10|11)px\]|purple|border-primary|ring-primary)/.test(c))
    ).toEqual([]);
  });
});
