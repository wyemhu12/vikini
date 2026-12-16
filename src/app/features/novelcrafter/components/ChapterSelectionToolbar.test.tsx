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
});
