// /lib/features/novelcrafter/beatDrafter.test.ts
import { describe, expect, it } from "vitest";
import {
  buildSingleBeatWriteInstruction,
  computeBeatWordTarget,
  estimateBeatProgress,
  shouldAutoSummarizeAfterDraft,
} from "./beatDrafter";

describe("beatDrafter", () => {
  it("computes clamped per-beat target words", () => {
    expect(computeBeatWordTarget(6, 3500)).toBe(583);
    expect(computeBeatWordTarget(2, 5000)).toBe(900);
    expect(computeBeatWordTarget(20, 2000)).toBe(350);
    expect(computeBeatWordTarget(0, 3500)).toBe(900);
  });

  it("estimates progress from word count or explicit completed count", () => {
    const beats = ["Beat 1", "Beat 2", "Beat 3", "Beat 4", "Beat 5"];
    const p1 = estimateBeatProgress(beats, 1500, 3500);
    expect(p1.wordsPerBeat).toBe(700);
    expect(p1.completedCount).toBe(2);
    expect(p1.nextBeatIndex).toBe(2);
    expect(p1.progressPct).toBe(43);
    expect(p1.isChapterTargetReached).toBe(false);

    const pExplicit = estimateBeatProgress(beats, 500, 3500, 4);
    expect(pExplicit.completedCount).toBe(4);
    expect(pExplicit.nextBeatIndex).toBe(4);

    const empty = estimateBeatProgress([], 0, 3500);
    expect(empty.nextBeatIndex).toBe(-1);
    expect(empty.completedCount).toBe(0);
  });

  it("builds focused single-beat instruction guarding against jumping into next beat", () => {
    const instruction = buildSingleBeatWriteInstruction({
      beatIndex: 1,
      totalBeats: 5,
      beatText: "Lâm enters the tea shop.",
      nextBeatText: "The owner reveals the burned photograph.",
      targetWordsForBeat: 600,
      isLastBeat: false,
    });
    expect(instruction).toContain("Beat 2 of 5");
    expect(instruction).toContain("~600 words");
    expect(instruction).toContain("NOT writing");
    expect(instruction).toContain("prematurely resolve");
    expect(instruction).toContain("never copy placeholder lines verbatim");
    expect(instruction).toContain("The owner reveals the burned photograph.");

    const last = buildSingleBeatWriteInstruction({
      beatIndex: 4,
      totalBeats: 5,
      beatText: "The clock starts ticking again.",
      targetWordsForBeat: 600,
      isLastBeat: true,
    });
    expect(last).toContain("final beat of the chapter");
  });

  it("triggers auto-summarize only when summary is empty and draft passes threshold", () => {
    expect(shouldAutoSummarizeAfterDraft(1200, 3500, "")).toBe(true);
    expect(shouldAutoSummarizeAfterDraft(1200, 3500, "Already summarized")).toBe(false);
    expect(shouldAutoSummarizeAfterDraft(150, 3500, "")).toBe(false);
  });
});
