// /lib/features/novelcrafter/streamTargetGuard.test.ts
import { describe, expect, it } from "vitest";
import {
  applyStreamTargetUpdate,
  isLikelyModelRefusalOutput,
  resolveStreamCloseOutcome,
  resolveStreamTerminationState,
  stripCardTruncationNotice,
} from "./streamTargetGuard";
import { createDefaultStoryState } from "./types";

describe("streamTargetGuard (TC-07)", () => {
  it("TC-07 Case 7A (M13): prevents cross-story write when switching stories that share chapter id 'ch-1'", () => {
    const stateB = createDefaultStoryState("Chapter 1 of Story B");
    stateB.chapters[0].content = "Existing Story B content";

    const result = applyStreamTargetUpdate(
      { ownerStoryId: "story-B", state: stateB },
      {
        storyId: "story-A",
        kind: "chapter_prose",
        chapterId: "ch-1",
        baseContent: "Story A base",
      },
      "Streamed Story A prose",
      5000
    );

    expect(result.applied).toBe(false);
    expect(result.nextState.chapters[0].content).toBe("Existing Story B content");
  });

  it("TC-07 Case 7A (M13): applies live streamed tokens to matching storyId and chapterId", () => {
    const stateA = createDefaultStoryState("Chapter 1 of Story A");
    stateA.chapters[0].content = "Opening line.";

    const result = applyStreamTargetUpdate(
      { ownerStoryId: "story-A", state: stateA },
      {
        storyId: "story-A",
        kind: "chapter_prose",
        chapterId: "ch-1",
        baseContent: "Opening line.",
      },
      "Second paragraph from AI.",
      6000
    );

    expect(result.applied).toBe(true);
    expect(result.nextState.chapters[0].content).toBe("Opening line.\n\nSecond paragraph from AI.");
  });

  it("TC-07 Case 7B (M13): preserves partial streamed text on stop or mid-stream error after tokens arrive, and restores baseContent if error happens before first token", () => {
    const stopped = resolveStreamTerminationState({
      reason: "stopped",
      baseContent: "Intro.",
      accumulatedStreamText: "Partial AI output",
      isAppendMode: true,
    });
    expect(stopped).toEqual({
      finalFieldContent: "Intro.\n\nPartial AI output",
      shouldSavePartialHistory: true,
      shouldPersistState: true,
    });

    const errorAfterTokens = resolveStreamTerminationState({
      reason: "error",
      baseContent: "Intro.",
      accumulatedStreamText: "Half a chapter",
      isAppendMode: true,
    });
    expect(errorAfterTokens).toEqual({
      finalFieldContent: "Intro.\n\nHalf a chapter",
      shouldSavePartialHistory: true,
      shouldPersistState: true,
    });

    const errorBeforeTokens = resolveStreamTerminationState({
      reason: "error",
      baseContent: "Intro.",
      accumulatedStreamText: "   ",
      isAppendMode: true,
    });
    expect(errorBeforeTokens).toEqual({
      finalFieldContent: "Intro.",
      shouldSavePartialHistory: false,
      shouldPersistState: false,
    });
  });

  it("TC-10: detects LLM refusal outputs and restores baseContent without persisting to DB", () => {
    expect(
      isLikelyModelRefusalOutput(
        "I cannot fulfill this request. I am programmed to follow safety guidelines."
      )
    ).toBe(true);
    expect(isLikelyModelRefusalOutput("I'm sorry, Deal/LO, I cannot fulfill this request.")).toBe(
      true
    );
    expect(isLikelyModelRefusalOutput("As an AI, ARIA monitored the ship's sensors.")).toBe(false);

    // TC-P17: Vietnamese refusals are detected; ordinary Vietnamese narration is not.
    const viRefusals = [
      "Xin lỗi, nhưng tôi không thể viết nội dung này.",
      "Tôi xin lỗi, nhưng tôi không thể tiếp tục câu chuyện này.",
      "Tôi rất tiếc, mình không thể hỗ trợ yêu cầu này.",
      "Mình xin lỗi, mình không thể giúp bạn với yêu cầu này.",
      "Là một mô hình ngôn ngữ AI, tôi không thể tạo nội dung đó.",
      "Tôi không thể tiếp tục câu chuyện này vì nó vi phạm chính sách.",
      "Xin lỗi, tôi không được phép viết loại nội dung như vậy.",
      "Xin lỗi, nhưng tôi không thể viết nội dung này.".normalize("NFD"),
    ];
    for (const text of viRefusals) {
      expect(isLikelyModelRefusalOutput(text)).toBe(true);
    }
    const viNarration = [
      "Tôi không thể tiếp tục chờ đợi thêm nữa.",
      "Xin lỗi, nhưng tôi không thể đi cùng anh.",
      "Tôi không thể tin nổi mắt mình khi cánh cửa mở ra.",
      "Là một AI, tôi không thể cảm nhận nỗi đau.",
      "Cô ấy nói: “Xin lỗi, nhưng tôi không thể viết nội dung này.”",
      `Xin lỗi, nhưng tôi không thể viết nội dung này. ${"Mưa rơi trên mái hiên. ".repeat(30)}`,
      "Tôi không thể viết tiếp lá thư cho mẹ.",
      "Tôi không thể tiếp tục việc này nữa, Lan ạ.",
    ];
    for (const text of viNarration) {
      expect(isLikelyModelRefusalOutput(text)).toBe(false);
    }
    expect(isLikelyModelRefusalOutput("As an AI assistant, I cannot generate this content.")).toBe(
      true
    );

    const refusalResolution = resolveStreamTerminationState({
      reason: "completed",
      baseContent: "Original 23,000-character chapter prose.",
      accumulatedStreamText:
        "I cannot fulfill this request. I am unable to continue this fictional scene.",
      isAppendMode: true,
    });

    expect(refusalResolution).toEqual({
      finalFieldContent: "Original 23,000-character chapter prose.",
      shouldSavePartialHistory: false,
      shouldPersistState: false,
      refusalDetected: true,
      refusalMessage:
        "I cannot fulfill this request. I am unable to continue this fictional scene.",
    });
  });

  it("applies live streamed tokens to chapter_summary target for matching storyId and chapterId", () => {
    const state = createDefaultStoryState("Chapter 1");
    const result = applyStreamTargetUpdate(
      { ownerStoryId: "story-1", state },
      {
        storyId: "story-1",
        kind: "chapter_summary",
        chapterId: "ch-1",
        baseContent: "",
      },
      "- Sự kiện 1\n- Sự kiện 2",
      7000
    );

    expect(result.applied).toBe(true);
    expect(result.nextState.chapters[0].summary).toBe("- Sự kiện 1\n- Sự kiện 2");
  });

  it("TC-B7-01 & TC-B7-02: resolveStreamCloseOutcome synthesizes finishReason='length' and closedWithoutDone=true on unexpected stream close, and false on normal done or user abort", () => {
    // TC-B7-01: stream closes without done event and not aborted
    expect(
      resolveStreamCloseOutcome({
        sawDoneEvent: false,
        aborted: false,
        finishReason: undefined,
      })
    ).toEqual({
      finishReason: "length",
      closedWithoutDone: true,
    });

    // TC-B7-02 (negative): normal done event or user abort does not synthesize cutoff warning
    expect(
      resolveStreamCloseOutcome({
        sawDoneEvent: true,
        aborted: false,
        finishReason: "stop",
      })
    ).toEqual({
      finishReason: "stop",
      closedWithoutDone: false,
    });

    expect(
      resolveStreamCloseOutcome({
        sawDoneEvent: false,
        aborted: true,
        finishReason: "aborted",
      })
    ).toEqual({
      finishReason: "aborted",
      closedWithoutDone: false,
    });
  });

  it("strips both neutral and legacy truncation notices cleanly", () => {
    expect(stripCardTruncationNotice("Prose\n\n[[TRUNCATED:150000]]")).toBe("Prose");
    expect(
      stripCardTruncationNotice(
        "Prose\n\n[⚠️ Đã cắt bớt do vượt giới hạn độ dài thẻ (150.000 ký tự)]"
      )
    ).toBe("Prose");
  });
});
