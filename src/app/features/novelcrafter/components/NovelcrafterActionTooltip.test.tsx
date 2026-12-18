// /app/features/novelcrafter/components/NovelcrafterActionTooltip.test.tsx
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NovelcrafterActionTooltip,
  NovelcrafterTooltipProvider,
} from "./NovelcrafterActionTooltip";

describe("NovelcrafterActionTooltip (TC-10, TC-W3-08 Loại C)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("respects delayDuration={150} on hover, opens immediately on focus, closes cleanly when disabled (even nested asChild), and handles empty content", () => {
    vi.useFakeTimers();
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

    // Pointer move waits delayDuration=150ms (NP-W3-03)
    fireEvent.pointerMove(btnBefore);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(110);
    });
    expect(screen.getByRole("tooltip")).toHaveTextContent("Mô tả hành động");

    fireEvent.click(btnBefore);
    expect(onClick).toHaveBeenCalledTimes(1);

    // Toggle child button disabled without mouseLeave -> closes tooltip immediately & keeps DOM node
    rerender(
      <NovelcrafterActionTooltip content="Mô tả hành động" disabled={false}>
        <button type="button" onClick={onClick} disabled={true}>
          Chạy thử
        </button>
      </NovelcrafterActionTooltip>
    );
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(screen.getByRole("button", { name: "Chạy thử" })).toBe(btnBefore);

    // Re-enable -> focus opens immediately
    rerender(
      <NovelcrafterActionTooltip content="Mô tả hành động" disabled={false}>
        <button type="button" onClick={onClick} disabled={false}>
          Chạy thử
        </button>
      </NovelcrafterActionTooltip>
    );
    fireEvent.focus(btnBefore);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Mô tả hành động");

    // Empty / whitespace content bails out without rendering tooltip
    rerender(
      <NovelcrafterTooltipProvider>
        <NovelcrafterActionTooltip content="   ">
          <button type="button">Trống</button>
        </NovelcrafterActionTooltip>
      </NovelcrafterTooltipProvider>
    );
    fireEvent.focus(screen.getByRole("button", { name: "Trống" }));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
