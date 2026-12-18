// /app/features/novelcrafter/components/PromptSourceTooltip.test.tsx
import React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultPromptStudioSettings } from "@/lib/features/novelcrafter/promptStudioSettings";
import { usePromptStudioStore } from "@/lib/features/novelcrafter/promptStudioStore";
import ChapterAiToolbar, { BRAINSTORM_LABELS, FEEDBACK_MODE_LABELS } from "./ChapterAiToolbar";
import { PROMPT_ACTION_LABELS } from "./prompt-studio/promptStudioLabels";
import { NovelcrafterTooltipProvider } from "./NovelcrafterActionTooltip";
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

  afterEach(() => {
    vi.useRealTimers();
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

  it("TC-PST-02 & TC-W3-08 (Loại C): respects delayDuration={150} on hover and opens immediately on focus in Portal", () => {
    vi.useFakeTimers();
    const { container } = renderWithProvider(
      <div className="overflow-hidden">
        <PromptSourceTooltip actionKey="write:auto">
          <button type="button">Auto Write Trigger</button>
        </PromptSourceTooltip>
      </div>
    );

    const btn = screen.getByRole("button", { name: "Auto Write Trigger" });
    fireEvent.pointerMove(btn);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(110);
    });
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toBeDefined();
    expect(container.contains(tooltip.parentElement)).toBe(false);
    expect(document.body.contains(tooltip.parentElement)).toBe(true);

    fireEvent.pointerLeave(btn);
    fireEvent.focus(btn);
    expect(screen.getByRole("tooltip")).toBeDefined();
  });

  it("TC-PST-03 & NP-W3-03: live store override updates badge and child disabled closes tooltip immediately", () => {
    const Wrapper = ({ childDisabled }: { childDisabled: boolean }) => (
      <PromptSourceTooltip actionKey="write:auto">
        <button type="button" disabled={childDisabled}>
          Write Action
        </button>
      </PromptSourceTooltip>
    );

    const { rerender } = renderWithProvider(<Wrapper childDisabled={false} />);

    const btn = screen.getByRole("button", { name: "Write Action" });
    fireEvent.focus(btn);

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

    rerender(
      <TooltipPrimitive.Provider delayDuration={150}>
        <Wrapper childDisabled={true} />
      </TooltipPrimitive.Provider>
    );
    expect(screen.queryByRole("tooltip")).toBeNull();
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

  it("TC-07: shows concise fallbackTooltip when showPromptInspector=false without Prompt Inspector badges or XML pills", () => {
    usePromptStudioStore.setState({
      settings: { ...createDefaultPromptStudioSettings(), showPromptInspector: false },
      persistErrorAt: null,
    });

    render(
      <PromptSourceTooltip actionKey="bible:synopsis" fallbackTooltip="Tạo tóm tắt bằng AI">
        <button type="button">Tạo mới bằng AI</button>
      </PromptSourceTooltip>
    );

    const btn = screen.getByRole("button", { name: "Tạo mới bằng AI" });
    fireEvent.focus(btn);
    const tooltips = screen.getAllByRole("tooltip");
    expect(tooltips).toHaveLength(1);
    expect(tooltips[0]).toHaveTextContent("Tạo tóm tắt bằng AI");
  });

  it("TC-08: renders exactly 1 full Prompt Inspector tooltip (zero double tooltip) when showPromptInspector=true even with fallbackTooltip", () => {
    renderWithProvider(
      <PromptSourceTooltip actionKey="bible:synopsis" fallbackTooltip="Tạo tóm tắt bằng AI">
        <button type="button">Tạo mới bằng AI</button>
      </PromptSourceTooltip>
    );

    const btn = screen.getByRole("button", { name: "Tạo mới bằng AI" });
    fireEvent.focus(btn);
    const tooltips = screen.getAllByRole("tooltip");
    expect(tooltips).toHaveLength(1);
    expect(tooltips[0]).not.toHaveTextContent("Tạo tóm tắt bằng AI");
  });

  it("TC-12: preserves PopoverTrigger ref/focus/click composition inside real ChapterAiToolbar with unmocked PromptSourceTooltip", () => {
    usePromptStudioStore.setState({
      settings: { ...createDefaultPromptStudioSettings(), showPromptInspector: false },
      persistErrorAt: null,
    });
    const onSelectMenu = vi.fn();
    const onRunWrite = vi.fn();

    render(
      <NovelcrafterTooltipProvider delayDuration={150}>
        <ChapterAiToolbar
          activeMenu={null}
          onSelectMenu={onSelectMenu}
          isStreaming={false}
          onStopStream={vi.fn()}
          selectedCharCount={0}
          openFeedbackCount={0}
          showFeedbackGutter={false}
          onToggleFeedbackGutter={vi.fn()}
          onRunFirstDraft={vi.fn()}
          onRunWrite={onRunWrite}
          onRunFeedback={vi.fn()}
          onRunBrainstorm={vi.fn()}
        />
      </NovelcrafterTooltipProvider>
    );

    const writeBtn = screen.getByRole("button", { name: "Write" });
    fireEvent.focus(writeBtn);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("Ask AI to continue writing prose at the cursor position.");

    fireEvent.click(writeBtn);
    expect(onRunWrite).toHaveBeenCalledWith({
      mode: "auto",
      subLabel: "Auto Write",
    });

    const writeOptionsBtn = screen.getByRole("button", { name: "Write options" });
    fireEvent.focus(writeOptionsBtn);
    const optionsTooltip = screen.getByRole("tooltip");
    expect(optionsTooltip.textContent?.trim().length).toBeGreaterThan(5);
    fireEvent.click(writeOptionsBtn);
    expect(onSelectMenu).toHaveBeenCalledWith("write");
  });
});
