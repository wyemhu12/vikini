import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import ModelSelector from "./ModelSelector";

let mockIsDesktop = true;
vi.mock("../../layout/hooks/useIsDesktop", () => ({
  useIsDesktop: () => mockIsDesktop,
}));

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({ t: (k: string) => k, language: "vi" }),
}));

vi.mock("../hooks/useLocalLlmHealth", () => ({
  useLocalLlmHealth: () => ({ status: "hidden" }),
}));

describe("ModelSelector", () => {
  beforeEach(() => {
    mockIsDesktop = true;
  });

  it("TC-P2-02: resolves legacy model slug 'gemini-2.5-flash' via resolveChatModelDisplay", () => {
    render(
      <ModelSelector
        currentModelId="gemini-2.5-flash"
        onSelectModel={vi.fn()}
        isModelAllowed={() => true}
        disabled={false}
        variant="inline"
      />
    );

    const btn = screen.getByRole("button", { name: /Gemini 3\.5 Flash-Lite/i });
    expect(btn).toBeInTheDocument();
    expect(screen.queryByText("gemini-2.5-flash")).toBeNull();
    expect(btn.className).toContain("min-w-0");
    expect(btn.className).toContain("max-w-full");
  });

  it("uses native button SheetTrigger on mobile without wrapping <span onClick>", () => {
    mockIsDesktop = false;
    const { container } = render(
      <ModelSelector
        currentModelId="gemini-2.5-flash"
        onSelectModel={vi.fn()}
        isModelAllowed={() => true}
        disabled={false}
        variant="inline"
      />
    );

    expect(container.querySelector("span.contents")).toBeNull();
    const trigger = screen.getByRole("button", { name: /Gemini 3\.5 Flash-Lite/i });
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("forwards defaultModelId, effectiveDefaultModelId, and onSetDefaultModel to ModelPickerList", () => {
    const onSetDefaultModel = vi.fn();
    render(
      <ModelSelector
        currentModelId="openai/gpt-oss-120b"
        defaultModelId="glm-5.3-uncensored"
        effectiveDefaultModelId="glm-5.3-uncensored"
        onSetDefaultModel={onSetDefaultModel}
        isSavingDefaultModel={false}
        onSelectModel={vi.fn()}
        isModelAllowed={() => true}
        disabled={false}
        variant="inline"
      />
    );

    const trigger = screen.getByRole("button", { name: /GPT-OSS 120B/i });
    fireEvent.click(trigger);

    const removeDefaultBtn = screen.getByRole("button", {
      name: /modelRemoveDefault: GLM 5\.3 Uncensored/i,
    });
    expect(removeDefaultBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(removeDefaultBtn);
    expect(onSetDefaultModel).toHaveBeenCalledWith(null);
  });

  it("TC-CMP-04: opens standalone ModelComparisonDialog on Desktop, selects model, and resets modal across disabled false -> true -> false", () => {
    const onSelectModel = vi.fn();
    const { rerender } = render(
      <ModelSelector
        currentModelId="gemini-4-neon"
        onSelectModel={onSelectModel}
        isModelAllowed={() => true}
        disabled={false}
        variant="inline"
      />
    );

    // Open picker popover and click footer Compare button
    fireEvent.click(screen.getByRole("button", { name: /Gemini 4 Neon/i }));
    fireEvent.click(screen.getByRole("button", { name: "modelCompareButton" }));

    // Standalone comparison dialog opens
    expect(screen.getByRole("dialog", { name: "modelCompareTitle" })).toBeInTheDocument();

    // When disabled flips true -> false (streaming start/end), modal stays closed and does NOT reopen
    rerender(
      <ModelSelector
        currentModelId="gemini-4-neon"
        onSelectModel={onSelectModel}
        isModelAllowed={() => true}
        disabled={true}
        variant="inline"
      />
    );
    expect(screen.queryByRole("dialog", { name: "modelCompareTitle" })).toBeNull();

    rerender(
      <ModelSelector
        currentModelId="gemini-4-neon"
        onSelectModel={onSelectModel}
        isModelAllowed={() => true}
        disabled={false}
        variant="inline"
      />
    );
    expect(screen.queryByRole("dialog", { name: "modelCompareTitle" })).toBeNull();

    // Re-open and pick a model from the table
    fireEvent.click(screen.getByRole("button", { name: /Gemini 4 Neon/i }));
    fireEvent.click(screen.getByRole("button", { name: "modelCompareButton" }));
    const selectHydrogenBtns = screen.getAllByRole("button", {
      name: "modelCompareActionSelect: Gemini 4 Hydrogen",
    });
    fireEvent.click(selectHydrogenBtns[0]);
    expect(onSelectModel).toHaveBeenCalledWith("gemini-4-hydrogen");
    expect(screen.queryByRole("dialog", { name: "modelCompareTitle" })).toBeNull();
  });

  it("TC-CMP-04 & NP-09: delegates comparison open to parent onOpenComparison without mounting a duplicate dialog", () => {
    mockIsDesktop = false;
    const onOpenComparison = vi.fn();
    render(
      <ModelSelector
        currentModelId="gemini-4-neon"
        onSelectModel={vi.fn()}
        isModelAllowed={() => true}
        disabled={false}
        variant="inline"
        onOpenComparison={onOpenComparison}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Gemini 4 Neon/i }));
    fireEvent.click(screen.getByRole("button", { name: "modelCompareButton" }));

    expect(onOpenComparison).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "modelCompareTitle" })).toBeNull();
  });

  it("TC-P3-01: allows wider inline model label and adds touch-target-44 on mobile SheetClose", () => {
    mockIsDesktop = false;
    render(
      <ModelSelector
        currentModelId="openai/gpt-oss-120b"
        onSelectModel={vi.fn()}
        isModelAllowed={() => true}
        disabled={false}
        variant="inline"
      />
    );

    const trigger = screen.getByRole("button", { name: /GPT-OSS 120B/i });
    const labelSpan = trigger.querySelector("span.truncate");
    expect(labelSpan?.className).toContain("max-w-[10.5rem]");
    expect(trigger.className).toContain("motion-reduce:active:scale-100");

    fireEvent.click(trigger);
    const closeBtn = screen.getByRole("button", { name: "close" });
    expect(closeBtn.className).toContain("touch-target-44");
  });
});
