// /app/features/novelcrafter/components/ManuscriptTypographyMenu.test.tsx
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ManuscriptTypographyMenu from "./ManuscriptTypographyMenu";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("ManuscriptTypographyMenu", () => {
  it("TC-P1-14: uses role=radio with aria-checked in radiogroups and aria-pressed + focus ring on quick-size controls", () => {
    const onChangeTypography = vi.fn();
    render(
      <ManuscriptTypographyMenu
        typography={{
          fontFamily: "serif",
          fontSize: "md",
          lineHeight: "normal",
          paragraphIndent: false,
          typewriterScroll: false,
          activeParagraphFocus: false,
        }}
        onChangeTypography={onChangeTypography}
      />
    );

    fireEvent.click(screen.getByTestId("manuscript-typography-trigger"));

    const groups = screen.getAllByRole("radiogroup");
    expect(groups).toHaveLength(3);

    const fontRadios = within(groups[0]).getAllByRole("radio");
    expect(fontRadios).toHaveLength(3);
    expect(fontRadios[0]).toHaveAttribute("aria-checked", "true");
    expect(fontRadios[1]).toHaveAttribute("aria-checked", "false");

    const sizeRadios = within(groups[1]).getAllByRole("radio");
    expect(sizeRadios).toHaveLength(4);
    expect(sizeRadios[1]).toHaveAttribute("aria-checked", "true");

    const lineRadios = within(groups[2]).getAllByRole("radio");
    expect(lineRadios).toHaveLength(3);
    expect(lineRadios[1]).toHaveAttribute("aria-checked", "true");

    fireEvent.click(fontRadios[2]);
    expect(onChangeTypography).toHaveBeenCalledWith({ fontFamily: "mono" });

    const quickSmBtn = screen.getByTitle("novelcrafterTypographySizeLabel: SM");
    const quickMdBtn = screen.getByTitle("novelcrafterTypographySizeLabel: MD");
    expect(quickSmBtn).toHaveAttribute("aria-pressed", "false");
    expect(quickMdBtn).toHaveAttribute("aria-pressed", "true");
    expect(quickMdBtn.className).toContain("focus-visible:ring-(--ring)");
  });
});
