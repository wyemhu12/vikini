// /app/features/gems/components/GemPreview.test.tsx
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { vi as viDict } from "@/lib/utils/translations/vi";
import GemPreview, { type Gem } from "./GemPreview";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) => (viDict as Record<string, string>)[key] ?? key,
  }),
}));

describe("GemPreview", () => {
  const fullGem: Gem = {
    id: "gem-1",
    name: "Story Architect",
    description: "Helps structure chapters",
    instructions: "Always respond with clear beat outlines.",
    icon: "sparkles",
    color: "#6366f1",
    isPremade: true,
  };

  it("TC-M4-01: renders semantic <p> captions with zero bare <label> elements when full fields are provided", () => {
    const { container } = render(<GemPreview gem={fullGem} />);

    expect(container.querySelectorAll("label")).toHaveLength(0);
    expect(screen.getByRole("heading", { level: 2, name: "Story Architect" })).toBeInTheDocument();
    expect(screen.getByText(viDict.premadeGems)).toBeInTheDocument();
    expect(screen.getByText("Helps structure chapters")).toBeInTheDocument();
    expect(screen.getByText("#6366f1")).toBeInTheDocument();
    expect(screen.getByText("Always respond with clear beat outlines.")).toBeInTheDocument();

    const captions = [
      screen.getByText(viDict.gemDescription),
      screen.getByText(viDict.themes),
      screen.getByText(viDict.gemInstructions),
    ];
    for (const caption of captions) {
      expect(caption.tagName).toBe("P");
      expect(caption.className).toContain("text-xs");
      expect(caption.className).toContain("font-semibold");
      expect(caption.className).toContain("text-(--muted)");
    }
  });

  it("TC-M4-01: handles missing optional fields with fallbacks and still renders zero <label> tags", () => {
    const { container } = render(
      <GemPreview
        gem={{
          id: "gem-min",
          name: "Minimal Gem",
        }}
      />
    );

    expect(container.querySelectorAll("label")).toHaveLength(0);
    expect(screen.getByText(viDict.noDescription)).toBeInTheDocument();
    expect(screen.getByText(viDict.noInstructions)).toBeInTheDocument();
    expect(screen.queryByText(viDict.themes)).toBeNull();
  });

  it("TC-M4-01: renders empty DOM when gem is null", () => {
    const { container } = render(<GemPreview gem={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
