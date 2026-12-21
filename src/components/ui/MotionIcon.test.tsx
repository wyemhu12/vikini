import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { CopyIconMorph, IconSwap, type IconSwapVariant } from "./MotionIcon";

const originalMatchMedia = window.matchMedia;

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? matches : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("MotionIcon", () => {
  afterEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: originalMatchMedia,
    });
  });

  describe("IconSwap", () => {
    it.each<IconSwapVariant>(["pop", "check", "slide"])(
      "renders active state child with aria-hidden wrapper and swaps for variant '%s'",
      (variant) => {
        const { container, rerender } = render(
          <IconSwap stateKey="state-a" variant={variant} className="custom-wrap">
            <span data-testid="icon-a">A</span>
          </IconSwap>
        );

        const wrapper = container.firstElementChild;
        expect(wrapper).toHaveAttribute("aria-hidden", "true");
        expect(wrapper).toHaveClass("custom-wrap");
        expect(screen.getByTestId("icon-a")).toBeInTheDocument();

        rerender(
          <IconSwap stateKey="state-b" variant={variant} className="custom-wrap">
            <span data-testid="icon-b">B</span>
          </IconSwap>
        );

        expect(screen.getByTestId("icon-b")).toBeInTheDocument();
      }
    );

    it("renders and swaps cleanly when prefers-reduced-motion is enabled", () => {
      mockReducedMotion(true);

      const { rerender } = render(
        <IconSwap stateKey="idle" variant="check">
          <span data-testid="idle-icon">Idle</span>
        </IconSwap>
      );

      expect(screen.getByTestId("idle-icon")).toBeInTheDocument();

      rerender(
        <IconSwap stateKey="active" variant="check">
          <span data-testid="active-icon">Active</span>
        </IconSwap>
      );

      expect(screen.getByTestId("active-icon")).toBeInTheDocument();
    });
  });

  describe("CopyIconMorph", () => {
    it("renders copy icon first and morphs to check icon with semantic success color", () => {
      const { container, rerender } = render(
        <CopyIconMorph copied={false} className="h-3.5 w-3.5" copyClassName="text-(--muted)" />
      );

      const copySvg = container.querySelector("svg");
      expect(copySvg).toBeInTheDocument();
      expect(copySvg).toHaveClass("h-3.5", "w-3.5", "text-(--muted)");

      rerender(
        <CopyIconMorph
          copied={true}
          className="h-3.5 w-3.5"
          copyClassName="text-(--muted)"
          checkClassName="text-(--success)"
        />
      );

      const svgs = Array.from(container.querySelectorAll("svg"));
      const checkSvg = svgs.find((svg) => svg.classList.contains("text-(--success)"));
      expect(checkSvg).toBeInTheDocument();
      expect(checkSvg).toHaveClass("h-3.5", "w-3.5");
    });

    it("honors a custom checkClassName override", () => {
      const { container } = render(
        <CopyIconMorph copied={true} checkClassName="text-(--accent)" />
      );

      const svg = container.querySelector("svg");
      expect(svg).toBeInTheDocument();
      expect(svg).toHaveClass("w-4", "h-4", "text-(--accent)");
    });
  });
});
