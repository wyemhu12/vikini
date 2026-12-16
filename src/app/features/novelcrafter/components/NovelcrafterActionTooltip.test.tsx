// /app/features/novelcrafter/components/NovelcrafterActionTooltip.test.tsx
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  NovelcrafterActionTooltip,
  NovelcrafterTooltipProvider,
} from "./NovelcrafterActionTooltip";

describe("NovelcrafterActionTooltip (TC-10)", () => {
  it("renders standalone without root Provider, adds zero extra buttons, preserves DOM identity across disabled transitions, and handles empty content", () => {
    const onClick = vi.fn();
    const { container, rerender } = render(
      <NovelcrafterActionTooltip content="Mô tả hành động" disabled={false}>
        <button type="button" onClick={onClick}>
          Chạy thử
        </button>
      </NovelcrafterActionTooltip>
    );

    const btnBefore = screen.getByRole("button", { name: "Chạy thử" });
    expect(container.querySelectorAll("button")).toHaveLength(1);

    fireEvent.mouseEnter(btnBefore);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Mô tả hành động");

    fireEvent.click(btnBefore);
    expect(onClick).toHaveBeenCalledTimes(1);

    // Toggle disabled false -> true -> false: must keep exact same DOM button reference
    rerender(
      <NovelcrafterActionTooltip content="Mô tả hành động" disabled={true}>
        <button type="button" onClick={onClick}>
          Chạy thử
        </button>
      </NovelcrafterActionTooltip>
    );
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(screen.getByRole("button", { name: "Chạy thử" })).toBe(btnBefore);

    rerender(
      <NovelcrafterActionTooltip content="Mô tả hành động" disabled={false}>
        <button type="button" onClick={onClick}>
          Chạy thử
        </button>
      </NovelcrafterActionTooltip>
    );
    expect(screen.getByRole("button", { name: "Chạy thử" })).toBe(btnBefore);

    // Empty / whitespace content bails out without rendering tooltip
    rerender(
      <NovelcrafterTooltipProvider>
        <NovelcrafterActionTooltip content="   ">
          <button type="button">Trống</button>
        </NovelcrafterActionTooltip>
      </NovelcrafterTooltipProvider>
    );
    fireEvent.mouseEnter(screen.getByRole("button", { name: "Trống" }));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
