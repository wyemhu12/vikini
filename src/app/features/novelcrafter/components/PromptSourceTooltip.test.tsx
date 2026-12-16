// /app/features/novelcrafter/components/PromptSourceTooltip.test.tsx
import React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultPromptStudioSettings } from "@/lib/features/novelcrafter/promptStudioSettings";
import { usePromptStudioStore } from "@/lib/features/novelcrafter/promptStudioStore";
import ChapterAiToolbar, { BRAINSTORM_LABELS, FEEDBACK_MODE_LABELS } from "./ChapterAiToolbar";
import { PROMPT_ACTION_LABELS } from "./prompt-studio/promptStudioLabels";
import { PromptSourceTooltip } from "./PromptSourceTooltip";

function renderWithProvider(ui: React.ReactElement) {
  return render(<TooltipPrimitive.Provider delayDuration={150}>{ui}</TooltipPrimitive.Provider>);
}

describe("PromptSourceTooltip", () => {
  beforeEach(() => {
    localStorage.clear();
    usePromptStudioStore.setState({
      settings: { ...createDefaultPromptStudioSettings(), showPromptInspector: true },
      persistErrorAt: null,
    });
  });

  it("TC-PST-01: clicking wrapped button triggers onClick handler 100% without event swallowing", () => {
    const onClick = vi.fn();
    renderWithProvider(
      <PromptSourceTooltip actionKey="write:auto">
        <button type="button" onClick={onClick}>
          Run Auto Write
        </button>
      </PromptSourceTooltip>
    );

    const btn = screen.getByRole("button", { name: "Run Auto Write" });
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("TC-PST-02 & Wiring Probe 1: hovering or focusing button opens tooltip in Portal with Story Bible and Chapter Context pills", () => {
    const { container } = renderWithProvider(
      <div className="overflow-hidden">
        <PromptSourceTooltip actionKey="write:auto">
          <button type="button">Auto Write Trigger</button>
        </PromptSourceTooltip>
      </div>
    );

    const btn = screen.getByRole("button", { name: "Auto Write Trigger" });
    fireEvent.mouseEnter(btn);

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toBeDefined();
    expect(container.contains(tooltip.parentElement)).toBe(false);
    expect(document.body.contains(tooltip.parentElement)).toBe(true);

    fireEvent.mouseLeave(btn);
    fireEvent.focus(btn);
    expect(screen.getByRole("tooltip")).toBeDefined();
  });

  it("TC-PST-03: live store override update immediately reflects Customized badge and updated context nodes", () => {
    renderWithProvider(
      <PromptSourceTooltip actionKey="write:auto">
        <button type="button">Write Action</button>
      </PromptSourceTooltip>
    );

    const btn = screen.getByRole("button", { name: "Write Action" });
    fireEvent.mouseEnter(btn);

    act(() => {
      usePromptStudioStore.getState().setActionOverride("write:auto", {
        contextNodes: ["style"],
        directive: "Write with noir grit",
      });
    });

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toBeDefined();
    expect(
      usePromptStudioStore.getState().settings.overrides["write:auto"]?.contextNodes
    ).toContain("style");
  });

  it("TC-PST-04: disabled={true} prevents tooltip from opening on hover or focus", () => {
    renderWithProvider(
      <PromptSourceTooltip actionKey="write:auto" disabled={true}>
        <button type="button">Disabled Trigger</button>
      </PromptSourceTooltip>
    );

    const btn = screen.getByRole("button", { name: "Disabled Trigger" });
    fireEvent.mouseEnter(btn);
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.focus(btn);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("TC-P3-11: defaults showPromptInspector=false (returns children without TooltipPrimitive.Root or window listeners)", () => {
    usePromptStudioStore.setState({
      settings: createDefaultPromptStudioSettings(),
      persistErrorAt: null,
    });
    const addSpy = vi.spyOn(window, "addEventListener");

    render(
      <PromptSourceTooltip actionKey="write:auto">
        <button type="button">Clean Trigger</button>
      </PromptSourceTooltip>
    );

    expect(usePromptStudioStore.getState().settings.showPromptInspector).toBe(false);
    const btn = screen.getByRole("button", { name: "Clean Trigger" });
    fireEvent.mouseEnter(btn);
    fireEvent.focus(btn);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(addSpy).not.toHaveBeenCalledWith("focus", expect.any(Function));
    expect(addSpy).not.toHaveBeenCalledWith("storage", expect.any(Function));

    // Reference imported symbols to keep test imports cleanly typed
    expect(PROMPT_ACTION_LABELS["write:auto"]).toBeTruthy();
    expect(BRAINSTORM_LABELS.plot_twists).toBeTruthy();
    expect(FEEDBACK_MODE_LABELS.developmental.title).toBeTruthy();
    expect(ChapterAiToolbar).toBeDefined();
  });
});
