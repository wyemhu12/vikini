// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CompareTurnPanel } from "./CompareTurnPanel";
import {
  createInitialCandidateState,
  type CompareTurnState,
} from "@/lib/features/chat/compareChat";
import type { TranslationKey } from "@/lib/utils/translations";

vi.mock("./BubbleMarkdown", () => ({
  BubbleMarkdown: ({ content }: { content: string }) => <div data-testid="md">{content}</div>,
}));

vi.mock("./AssistantBubbleHeader", () => ({
  AssistantBubbleHeader: ({ modelLabel }: { modelLabel?: string }) => <div>{modelLabel}</div>,
}));

vi.mock("./TokenBadge", () => ({
  default: ({ totalTokenCount }: { totalTokenCount?: number }) =>
    totalTokenCount ? <span>{totalTokenCount} tok</span> : null,
}));

const t = (key: TranslationKey) => String(key);

function buildTurn(overrides?: Partial<CompareTurnState["candidates"]>): CompareTurnState {
  return {
    epoch: 1,
    conversationId: "conv-1",
    prompt: "Compare X and Y",
    userClientMessageId: "u-1",
    committingSide: null,
    candidates: {
      a: {
        ...createInitialCandidateState("a", "gemini-3.5-flash-lite", "cm-a", 0),
        status: "complete",
        content: "Reply from A",
        latencyMs: 850,
        usage: { totalTokenCount: 120 },
      },
      b: {
        ...createInitialCandidateState("b", "gemini-4-hydrogen", "cm-b", 0),
        status: "error",
        error: { message: "Rate limited" },
      },
      ...overrides,
    },
  };
}

describe("CompareTurnPanel", () => {
  it("renders both candidate cards, error state on B, and enables choose CTA only on A", () => {
    const onChoose = vi.fn();
    const onStopCandidate = vi.fn();
    const onStopAll = vi.fn();
    const onDismiss = vi.fn();

    render(
      <CompareTurnPanel
        compareTurn={buildTurn()}
        onStopCandidate={onStopCandidate}
        onStopAll={onStopAll}
        onChooseWinner={onChoose}
        onDismiss={onDismiss}
        t={t}
      />
    );

    expect(screen.getByTestId("compare-card-a")).toBeTruthy();
    expect(screen.getByTestId("compare-card-b")).toBeTruthy();
    expect(screen.getByText("Reply from A")).toBeTruthy();
    expect(screen.getByText("Rate limited")).toBeTruthy();

    const chooseButtons = screen.getAllByRole("button", { name: "compareChatChooseWinner" });
    expect(chooseButtons).toHaveLength(2);
    expect((chooseButtons[0] as HTMLButtonElement).disabled).toBe(false);
    expect((chooseButtons[1] as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(chooseButtons[0]);
    expect(onChoose).toHaveBeenCalledWith("a");
  });

  it("supports mobile tablist switching between Model A and Model B", () => {
    render(
      <CompareTurnPanel
        compareTurn={buildTurn()}
        onStopCandidate={vi.fn()}
        onStopAll={vi.fn()}
        onChooseWinner={vi.fn()}
        onDismiss={vi.fn()}
        t={t}
      />
    );

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(2);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    fireEvent.click(tabs[1]);
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
  });

  it("renders stop buttons while streaming and calls stop callbacks", () => {
    const onStopCandidate = vi.fn();
    const onStopAll = vi.fn();
    const turn = buildTurn({
      a: {
        ...createInitialCandidateState("a", "gemini-3.5-flash-lite", "cm-a", 0),
        status: "streaming",
        content: "Partial A",
      },
    });

    render(
      <CompareTurnPanel
        compareTurn={turn}
        onStopCandidate={onStopCandidate}
        onStopAll={onStopAll}
        onChooseWinner={vi.fn()}
        onDismiss={vi.fn()}
        t={t}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "compareChatStopCandidate" }));
    expect(onStopCandidate).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getByRole("button", { name: "compareChatStopAll" }));
    expect(onStopAll).toHaveBeenCalledTimes(1);
  });
});
