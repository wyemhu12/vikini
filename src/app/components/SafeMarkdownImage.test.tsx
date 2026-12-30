import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SafeMarkdownImage } from "./SafeMarkdownImage";

vi.mock("@/app/features/chat/hooks/useLanguage", () => ({
  useLanguage: () => ({ t: (key: string) => key, language: "en" }),
}));

describe("SafeMarkdownImage (D2-F03 / NP-09)", () => {
  it("renders allowlisted Supabase, relative, and raster base64 data URIs as <img>", () => {
    const { container, rerender } = render(
      <SafeMarkdownImage
        src="https://otqhztwogsvsfeuwhrom.supabase.co/storage/v1/object/a.png"
        alt="Supabase img"
      />
    );
    expect(container.querySelector("img")).toHaveAttribute("alt", "Supabase img");

    rerender(<SafeMarkdownImage src="/features/demo.png" alt="Local img" />);
    expect(container.querySelector("img")).toHaveAttribute("src", "/features/demo.png");

    rerender(<SafeMarkdownImage src="data:image/png;base64,iVBORw0KGgo=" alt="Data img" />);
    expect(container.querySelector("img")).toHaveAttribute("alt", "Data img");
  });

  it("converts arbitrary external https URLs into safe click-to-open links without rendering <img>", () => {
    const { container } = render(
      <SafeMarkdownImage src="https://attacker.example/px?d=secret" alt="Pixel" />
    );
    expect(container.querySelector("img")).toBeNull();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "https://attacker.example/px?d=secret");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent("markdownOpenExternalImage: Pixel");
  });

  it("renders non-clickable static badge (no <img> and no <a>) for dangerous or backslash-bypass URLs", () => {
    const dangerousUrls = [
      "/\\attacker.com/px?d=secret",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "javascript:alert(1)",
      "//evil.com/a.png",
    ];
    for (const bad of dangerousUrls) {
      const { container, unmount } = render(<SafeMarkdownImage src={bad} alt="Bad" />);
      expect(container.querySelector("img")).toBeNull();
      expect(container.querySelector("a")).toBeNull();
      expect(container.textContent).toContain("markdownExternalImageBlocked");
      unmount();
    }
  });
});
