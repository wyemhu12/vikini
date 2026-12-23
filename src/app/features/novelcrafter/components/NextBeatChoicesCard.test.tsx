// /app/features/novelcrafter/components/NextBeatChoicesCard.test.tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import NextBeatChoicesCard from "./NextBeatChoicesCard";

const { runStreamMock } = vi.hoisted(() => ({
  runStreamMock: vi.fn(),
}));

vi.mock("../utils/storyWizardStream", () => ({
  runNovelcrafterWizardStream: runStreamMock,
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (k: string) => k,
  }),
}));

describe("NextBeatChoicesCard", () => {
  beforeEach(() => {
    runStreamMock.mockReset();
  });

  it("loads 3 choices on click and triggers onPickChoice when selected", async () => {
    runStreamMock.mockResolvedValueOnce(
      [
        "<next_choice><kind>tension</kind><title>Áp sát</title><summary>Kẻ lạ xông vào.</summary><beat>Cửa bật mở.</beat></next_choice>",
        "<next_choice><kind>twist</kind><title>Sự thật</title><summary>Chủ quán nói dối.</summary><beat>Ảnh cũ lộ mặt.</beat></next_choice>",
        "<next_choice><kind>emotion</kind><title>Lặng im</title><summary>Cô khóc lặng lẽ.</summary><beat>Tay cô run lên.</beat></next_choice>",
      ].join("\n")
    );
    const onPick = vi.fn();
    const state = createDefaultStoryState();

    render(
      <NextBeatChoicesCard
        storyId="11111111-1111-4111-8111-111111111111"
        chapter={{ ...state.chapters[0], content: "Đoạn cuối chương." }}
        storyBible={state.storyBible}
        selectedModel={state.selectedModel}
        routing={state.routing}
        getFreshChapterProse={() => "Đoạn cuối chương."}
        onPickChoice={onPick}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /ncNextChoicesTriggerBtn/i }));
    await waitFor(() => {
      expect(screen.getByText("Sự thật")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Sự thật"));
    expect(onPick).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "twist", title: "Sự thật", beat: "Ảnh cũ lộ mặt." })
    );
  });
});
