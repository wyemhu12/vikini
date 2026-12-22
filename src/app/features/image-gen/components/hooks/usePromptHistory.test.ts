import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePromptHistory } from "./usePromptHistory";

const HISTORY_KEY = "vikini-prompt-history";

describe("usePromptHistory", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("adds prompts with dedupe, returns snapshot on clear, and restores while keeping newer prompts", () => {
    const { result } = renderHook(() => usePromptHistory());

    act(() => {
      result.current.addToPromptHistory("Prompt A");
      result.current.addToPromptHistory("Prompt B");
      result.current.addToPromptHistory("Prompt A");
    });

    expect(result.current.promptHistory).toEqual(["Prompt A", "Prompt B"]);
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]")).toEqual(["Prompt A", "Prompt B"]);

    let snapshot: string[] = [];
    act(() => {
      snapshot = result.current.clearPromptHistory();
    });

    expect(snapshot).toEqual(["Prompt A", "Prompt B"]);
    expect(result.current.promptHistory).toEqual([]);
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();

    // Add a new prompt before clicking Undo
    act(() => {
      result.current.addToPromptHistory("Prompt C");
    });

    act(() => {
      result.current.restorePromptHistory(snapshot);
    });

    expect(result.current.promptHistory).toEqual(["Prompt C", "Prompt A", "Prompt B"]);
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]")).toEqual([
      "Prompt C",
      "Prompt A",
      "Prompt B",
    ]);
  });

  it("hydrates from localStorage and ignores empty restore calls", () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(["Saved 1", 123, "Saved 2"]));
    const { result } = renderHook(() => usePromptHistory());

    expect(result.current.promptHistory).toEqual(["Saved 1", "Saved 2"]);

    act(() => {
      result.current.restorePromptHistory([]);
    });
    expect(result.current.promptHistory).toEqual(["Saved 1", "Saved 2"]);
  });
});
