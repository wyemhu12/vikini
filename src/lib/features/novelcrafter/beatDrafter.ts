// /lib/features/novelcrafter/beatDrafter.ts
// Pure helpers for Beat-by-Beat chapter drafting (2,500–5,000 word chapter pacing).

const MIN_BEAT_WORDS = 350;
const MAX_BEAT_WORDS = 900;
const DEFAULT_TARGET_CHAPTER_WORDS = 3_500;

export interface BeatProgressSummary {
  totalBeats: number;
  completedCount: number;
  nextBeatIndex: number;
  wordsPerBeat: number;
  progressPct: number;
  isChapterTargetReached: boolean;
}

export function computeBeatWordTarget(
  totalBeats: number,
  targetChapterWords: number = DEFAULT_TARGET_CHAPTER_WORDS
): number {
  const safeTarget =
    Number.isFinite(targetChapterWords) && targetChapterWords > 0
      ? targetChapterWords
      : DEFAULT_TARGET_CHAPTER_WORDS;
  const safeBeats = Math.max(1, Math.floor(totalBeats));
  const rawPerBeat = Math.round(safeTarget / safeBeats);
  return Math.min(MAX_BEAT_WORDS, Math.max(MIN_BEAT_WORDS, rawPerBeat));
}

export function estimateBeatProgress(
  beats: readonly string[],
  currentWords: number,
  targetChapterWords: number = DEFAULT_TARGET_CHAPTER_WORDS,
  explicitCompletedCount?: number
): BeatProgressSummary {
  const totalBeats = beats.length;
  const safeTarget =
    Number.isFinite(targetChapterWords) && targetChapterWords > 0
      ? targetChapterWords
      : DEFAULT_TARGET_CHAPTER_WORDS;
  const safeWords = Math.max(0, Math.floor(currentWords));
  const wordsPerBeat = computeBeatWordTarget(totalBeats || 1, safeTarget);

  let completedCount = 0;
  if (totalBeats > 0) {
    if (typeof explicitCompletedCount === "number" && Number.isFinite(explicitCompletedCount)) {
      completedCount = Math.min(totalBeats, Math.max(0, Math.floor(explicitCompletedCount)));
    } else if (safeWords > 0) {
      completedCount = Math.min(totalBeats, Math.floor(safeWords / wordsPerBeat));
    }
  }

  const nextBeatIndex = totalBeats === 0 ? -1 : Math.min(completedCount, totalBeats - 1);
  const progressPct = Math.min(100, Math.round((safeWords / safeTarget) * 100));

  return {
    totalBeats,
    completedCount,
    nextBeatIndex,
    wordsPerBeat,
    progressPct,
    isChapterTargetReached: safeWords >= safeTarget,
  };
}

export interface BuildSingleBeatWriteInstructionParams {
  beatIndex: number;
  totalBeats: number;
  beatText: string;
  nextBeatText?: string;
  targetWordsForBeat: number;
  isLastBeat: boolean;
}

export function buildSingleBeatWriteInstruction({
  beatIndex,
  totalBeats,
  beatText,
  nextBeatText,
  targetWordsForBeat,
  isLastBeat,
}: BuildSingleBeatWriteInstructionParams): string {
  const cleanBeat = beatText.trim();
  const cleanNext = nextBeatText?.trim() || "";
  const lines = [
    `Write ONLY Beat ${beatIndex + 1} of ${totalBeats} right now (target ~${targetWordsForBeat} words).`,
    `Current Beat Goal: ${cleanBeat}`,
    "Pacing Rules:",
    "- Stay inside this scene moment. Unfold concrete actions, sensory atmosphere, interior reaction, and natural dialogue.",
    "- Do NOT summarize or rush past the beat in a few quick sentences, and do NOT prematurely resolve the scene's tension.",
    "- If sample dialogue or phrasing appears in the beat, paraphrase and evolve it naturally—never copy placeholder lines verbatim.",
    cleanNext
      ? `- Stop cleanly at a smooth transition leading into (but NOT writing) the next beat: "${cleanNext}".`
      : isLastBeat
        ? "- This is the final beat of the chapter: close with an evocative lingering image, emotional turn, or hook."
        : "- End the passage on a clear visual or emotional beat ready for continuation.",
  ];
  return lines.join("\n");
}

export function shouldAutoSummarizeAfterDraft(
  chapterWords: number,
  targetChapterWords: number = DEFAULT_TARGET_CHAPTER_WORDS,
  summary?: string
): boolean {
  if (summary && summary.trim().length > 0) return false;
  const threshold = Math.min(600, Math.round(targetChapterWords * 0.4));
  return chapterWords >= Math.max(200, threshold);
}
