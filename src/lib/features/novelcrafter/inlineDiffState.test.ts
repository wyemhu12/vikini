import { describe, expect, it } from "vitest";
import { buildRetryStreamParams, createInlineAiDiffSession } from "./inlineDiffState";

describe("inlineDiffState (TC-P3-05)", () => {
  it("creates streaming diff session and computes shorter / longer retry modifiers accurately", () => {
    const session = createInlineAiDiffSession({
      id: "diff-1",
      chapterId: "ch-1",
      kind: "rewrite",
      originalRange: { from: 5, to: 22, text: "Trời tối dần." },
      insertAt: 22,
      retryParams: {
        feature: "rewrite",
        rewriteMode: "rephrase",
        selectedText: "Trời tối dần.",
      },
    });

    expect(session.status).toBe("streaming");
    expect(session.generatedRange).toEqual({ from: 22, to: 22 });

    const shorter = buildRetryStreamParams(session.retryParams, "shorter");
    expect(shorter.rewriteMode).toBe("shorter");
    expect(shorter.customInstruction).toContain("shorter");

    const longer = buildRetryStreamParams(session.retryParams, "longer");
    expect(longer.rewriteMode).toBe("more_descriptive");
    expect(longer.customInstruction).toContain("vivid");

    const writeRetry = buildRetryStreamParams(
      { feature: "write", writeMode: "auto", writeLengthWords: 600 },
      "shorter"
    );
    expect(writeRetry.writeLengthWords).toBe(390);

    const noRetry = createInlineAiDiffSession({
      id: "diff-workshop",
      chapterId: "ch-1",
      kind: "write",
      originalRange: null,
      insertAt: 1,
      retryParams: { feature: "write", writeMode: "guided" },
      allowRetry: false,
    });
    expect(noRetry.allowRetry).toBe(false);
  });
});
