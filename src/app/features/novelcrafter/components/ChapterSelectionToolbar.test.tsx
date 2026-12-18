// /app/features/novelcrafter/components/ChapterSelectionToolbar.test.tsx
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ChapterSelectionToolbar from "./ChapterSelectionToolbar";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("ChapterSelectionToolbar (TC-P3-06)", () => {
  it("opens Describe 6 senses dropdown (All + sight/sound/smell/taste/touch/metaphor) and forwards selected sense array", async () => {
    const onDescribe = vi.fn();
    render(
      <ChapterSelectionToolbar
        placement="docked-bottom"
        onRewrite={vi.fn()}
        onDescribe={onDescribe}
        onExpand={vi.fn()}
        onFeedback={vi.fn()}
        quickEdit={{
          open: false,
          prompt: "",
          onToggle: vi.fn(),
          onChangePrompt: vi.fn(),
          onSubmit: vi.fn(),
        }}
      />
    );

    fireEvent.pointerDown(screen.getByTestId("describe-senses-trigger"), {
      button: 0,
      ctrlKey: false,
    });

    const sightItem = await screen.findByRole("menuitem", { name: "novelcrafterDescribeSight" });
    expect(screen.getByRole("menuitem", { name: "novelcrafterDescribeSound" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "novelcrafterDescribeSmell" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "novelcrafterDescribeTaste" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "novelcrafterDescribeTouch" })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "novelcrafterDescribeMetaphor" })
    ).toBeInTheDocument();

    fireEvent.click(sightItem);
    expect(onDescribe).toHaveBeenCalledWith(["sight"], "novelcrafterDescribeSight");

    fireEvent.pointerDown(screen.getByTestId("describe-senses-trigger"), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "novelcrafterDescribeAll" }));
    expect(onDescribe).toHaveBeenCalledWith(undefined, "novelcrafterDescribeAll");
  });

  it("TC-MW-01: ignores Enter during IME composition in quick-edit input and submits on normal Enter", () => {
    const onSubmit = vi.fn();
    render(
      <ChapterSelectionToolbar
        placement="docked-bottom"
        onRewrite={vi.fn()}
        onDescribe={vi.fn()}
        onExpand={vi.fn()}
        onFeedback={vi.fn()}
        quickEdit={{
          open: true,
          prompt: "Viết lại ngắn gọn hơn",
          onToggle: vi.fn(),
          onChangePrompt: vi.fn(),
          onSubmit,
        }}
      />
    );

    const input = screen.getByLabelText("novelcrafterRewriteInstructionPlaceholder");

    const composingEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      isComposing: true,
    });
    input.dispatchEvent(composingEvent);
    expect(composingEvent.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();

    const keyCode229Event = new KeyboardEvent("keydown", {
      key: "Enter",
      keyCode: 229,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(keyCode229Event);
    expect(keyCode229Event.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();

    const normalEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(normalEvent);
    expect(normalEvent.defaultPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
