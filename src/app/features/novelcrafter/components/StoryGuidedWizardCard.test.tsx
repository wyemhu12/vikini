// /app/features/novelcrafter/components/StoryGuidedWizardCard.test.tsx
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import StoryGuidedWizardCard from "./StoryGuidedWizardCard";

const { runWizardStreamMock } = vi.hoisted(() => ({
  runWizardStreamMock: vi.fn(),
}));

vi.mock("../utils/storyWizardStream", () => ({
  runNovelcrafterWizardStream: runWizardStreamMock,
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) => key,
  }),
}));

describe("StoryGuidedWizardCard", () => {
  beforeEach(() => {
    runWizardStreamMock.mockReset();
  });

  it("runs the 3-step AI interview -> blueprint -> apply flow for One-Shot", async () => {
    runWizardStreamMock
      .mockResolvedValueOnce(
        [
          "<interview_question>",
          "<question>Kết thúc?</question>",
          "<option>Twist bất ngờ</option>",
          "<option>Kết mở</option>",
          "<option>Kết buồn</option>",
          "</interview_question>",
        ].join("\n")
      )
      .mockResolvedValueOnce(
        [
          "<story_blueprint>",
          "<title>Đêm Mưa Đà Lạt</title>",
          "<genre>Trinh thám</genre>",
          "<synopsis>Tóm tắt ngắn.</synopsis>",
          "<codex_entry><category>character</category><name>Lâm</name><role>Thám tử</role><summary>Mất trí nhớ</summary><description>Lạnh lùng</description></codex_entry>",
          "<chapter><title>Chương 1</title><summary>Mở đầu</summary><beats>- Cảnh 1\n- Cảnh 2</beats></chapter>",
          "</story_blueprint>",
        ].join("\n")
      );

    const onApply = vi.fn();
    const onDismiss = vi.fn();
    const state = createDefaultStoryState();

    render(
      <StoryGuidedWizardCard
        storyBible={state.storyBible}
        conversationId="11111111-1111-4111-8111-111111111111"
        selectedModel="gemini-4-neon"
        onApplyBlueprint={onApply}
        onDismiss={onDismiss}
      />
    );

    const interviewBtn = screen.getByRole("button", { name: /ncWizardNextInterviewBtn/i });
    expect(interviewBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText("ncWizardIdeaLabel"), {
      target: { value: "Thám tử mất trí nhớ ở Đà Lạt năm 1998." },
    });
    fireEvent.click(screen.getByRole("button", { name: "ncStoryFormatOneShot" }));
    fireEvent.click(interviewBtn);

    await waitFor(() => {
      expect(screen.getByText("Kết thúc?")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /ncWizardGenerateBlueprintBtn/i }));

    await waitFor(() => {
      expect(screen.getByText("Đêm Mưa Đà Lạt")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /ncWizardApplyBtn/i }));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Đêm Mưa Đà Lạt" }),
      expect.objectContaining({ storyFormat: "one_shot" })
    );
  });

  it("allows dismissing wizard to start from a blank page", () => {
    const onDismiss = vi.fn();
    render(
      <StoryGuidedWizardCard
        storyBible={createDefaultStoryState().storyBible}
        conversationId={null}
        selectedModel="gemini-4-neon"
        onApplyBlueprint={vi.fn()}
        onDismiss={onDismiss}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "ncWizardStartBlankLink" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("TC-D3-07 (AF-07 fake timers): shows m:ss clock, transitions connecting -> thinking -> writing, discloses thinking, and cleans timer on Stop", async () => {
    vi.useFakeTimers();
    try {
      let capturedOpts:
        | {
            onThinking?: (acc: string) => void;
            onToken?: (acc: string) => void;
            signal?: AbortSignal;
          }
        | undefined;
      let rejectStream!: (err: unknown) => void;
      runWizardStreamMock.mockImplementationOnce(
        (opts: {
          onThinking?: (acc: string) => void;
          onToken?: (acc: string) => void;
          signal?: AbortSignal;
        }) => {
          capturedOpts = opts;
          return new Promise<string>((_resolve, reject) => {
            rejectStream = reject;
            opts.signal?.addEventListener("abort", () => reject(new Error("aborted")), {
              once: true,
            });
          });
        }
      );

      render(
        <StoryGuidedWizardCard
          storyBible={createDefaultStoryState().storyBible}
          conversationId="11111111-1111-4111-8111-111111111111"
          selectedModel="mimo-v2.6-flash-uncensored-thinking"
          onApplyBlueprint={vi.fn()}
          onDismiss={vi.fn()}
        />
      );

      fireEvent.change(screen.getByLabelText("ncWizardIdeaLabel"), {
        target: { value: "Một thợ sửa đồng hồ ở Sài Gòn đêm mưa." },
      });
      fireEvent.click(screen.getByRole("button", { name: "ncWizardSkipToBlueprintBtn" }));

      expect(screen.getByText("0:00")).toBeInTheDocument();
      expect(screen.getByText("ncWizardStreamPhaseConnecting")).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(65_000);
      });
      expect(screen.getByText("1:05")).toBeInTheDocument();

      act(() => {
        capturedOpts?.onThinking?.("Planning 6 chapters");
      });
      expect(screen.getByText("ncWizardStreamPhaseThinking")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "thinking" })).toHaveAttribute(
        "aria-expanded",
        "false"
      );

      act(() => {
        capturedOpts?.onToken?.("<story_blueprint><title>Test</title>");
      });
      expect(screen.getByText("ncWizardStreamPhaseWriting")).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /stopBtn/i }));
        rejectStream(new Error("aborted"));
        await Promise.resolve();
      });
      expect(capturedOpts?.signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
