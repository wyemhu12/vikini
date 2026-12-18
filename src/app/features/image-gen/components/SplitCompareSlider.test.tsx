// /app/features/image-gen/components/SplitCompareSlider.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SplitCompareSlider } from "./SplitCompareSlider";

describe("SplitCompareSlider (A3-15)", () => {
  it("handles ArrowLeft/ArrowRight/Home/End and stops propagation to avoid triggering lightbox image navigation", () => {
    const parentKeyDown = vi.fn();

    render(
      <div onKeyDown={parentKeyDown}>
        <SplitCompareSlider
          beforeUrl="https://cdn/before.png"
          afterUrl="https://cdn/after.png"
          beforeLabel="Before"
          afterLabel="After"
          alt="Comparison"
        />
      </div>
    );

    const slider = screen.getByRole("slider", { name: "Before / After" });
    expect(slider).toHaveAttribute("aria-valuenow", "50");

    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(slider).toHaveAttribute("aria-valuenow", "45");
    expect(parentKeyDown).not.toHaveBeenCalled();

    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider).toHaveAttribute("aria-valuenow", "50");
    expect(parentKeyDown).not.toHaveBeenCalled();

    fireEvent.keyDown(slider, { key: "Home" });
    expect(slider).toHaveAttribute("aria-valuenow", "0");
    expect(parentKeyDown).not.toHaveBeenCalled();

    fireEvent.keyDown(slider, { key: "End" });
    expect(slider).toHaveAttribute("aria-valuenow", "100");
    expect(parentKeyDown).not.toHaveBeenCalled();
  });
});
