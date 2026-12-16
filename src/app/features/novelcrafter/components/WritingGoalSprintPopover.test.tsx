// /app/features/novelcrafter/components/WritingGoalSprintPopover.test.tsx
import React from "react";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useWritingGoalsAndSprint } from "../hooks/useWritingGoalsAndSprint";
import WritingGoalSprintPopover from "./WritingGoalSprintPopover";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("WritingGoalSprintPopover (TC-P3-08)", () => {
  it("updates daily goal input and starts 15m sprint timer from popover", () => {
    window.localStorage.clear();
    const { result } = renderHook(() =>
      useWritingGoalsAndSprint({
        storyId: "story-1",
        chapterId: "ch-1",
        chapterWordCount: 120,
        storyWordCount: 400,
      })
    );

    render(<WritingGoalSprintPopover storyId="story-1" chapterId="ch-1" goals={result.current} />);
    fireEvent.click(screen.getByTestId("writing-goals-trigger"));

    const dailyInput = screen.getByLabelText("novelcrafterGoalDailyLabel");
    fireEvent.change(dailyInput, { target: { value: "800" } });
    expect(result.current.settings.dailyGoalWords).toBe(800);

    fireEvent.click(screen.getByTestId("sprint-start-btn"));
    expect(result.current.sprintStatus).toBe("running");
  });
});
