// /lib/features/novelcrafter/payloadBudget.ts
// 4-tier payload byte budget fitter (history cards -> workshop messages -> oldest snapshots -> resolved feedback).

import type { NovelcrafterChapter, NovelcrafterStoryState } from "./types";

export const DEFAULT_MAX_STATE_PAYLOAD_BYTES = 1_800_000 as const;

const textEncoder = new TextEncoder();

export interface PayloadBudgetFitResult {
  state: NovelcrafterStoryState;
  fits: boolean;
  trimmedHistoryCount: number;
  trimmedWorkshopCount: number;
  trimmedSnapshotCount: number;
  trimmedFeedbackCount: number;
  largestFields?: string[];
}

interface SnapshotSortEntry {
  cIdx: number;
  sIdx: number;
  createdAt: number;
}

function buildChaptersDroppingSnapshots(
  baseChapters: NovelcrafterChapter[],
  sortedSnapshots: SnapshotSortEntry[],
  dropCount: number
): NovelcrafterChapter[] {
  if (dropCount <= 0) return baseChapters;
  const droppedByChapter = new Map<number, Set<number>>();
  for (let i = 0; i < dropCount; i += 1) {
    const entry = sortedSnapshots[i];
    if (!entry) break;
    let chapterDropped = droppedByChapter.get(entry.cIdx);
    if (!chapterDropped) {
      chapterDropped = new Set<number>();
      droppedByChapter.set(entry.cIdx, chapterDropped);
    }
    chapterDropped.add(entry.sIdx);
  }

  return baseChapters.map((ch, cIdx) => {
    const droppedIndices = droppedByChapter.get(cIdx);
    if (!droppedIndices || !ch.snapshots) return ch;
    const nextSnaps = ch.snapshots.filter((_, sIdx) => !droppedIndices.has(sIdx));
    const nextCh = { ...ch };
    if (nextSnaps.length > 0) {
      nextCh.snapshots = nextSnaps;
    } else {
      delete nextCh.snapshots;
    }
    return nextCh;
  });
}

export function enforceStatePayloadBudget(
  state: NovelcrafterStoryState,
  maxBytes: number = DEFAULT_MAX_STATE_PAYLOAD_BYTES
): PayloadBudgetFitResult {
  const measure = (candidate: NovelcrafterStoryState) =>
    textEncoder.encode(JSON.stringify(candidate)).byteLength;

  if (measure(state) <= maxBytes) {
    return {
      state,
      fits: true,
      trimmedHistoryCount: 0,
      trimmedWorkshopCount: 0,
      trimmedSnapshotCount: 0,
      trimmedFeedbackCount: 0,
    };
  }

  // Tier 1: Binary search max historyCards prefix that fits budget (trims oldest-to-newest)
  let trimmedHistoryCount = 0;
  let candidate: NovelcrafterStoryState = state;
  const totalCards = state.historyCards.length;

  if (totalCards > 0) {
    const zeroHistoryCandidate: NovelcrafterStoryState = { ...state, historyCards: [] };
    if (measure(zeroHistoryCandidate) <= maxBytes) {
      let lo = 0;
      let hi = totalCards - 1;
      let bestCandidate = zeroHistoryCandidate;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        const trial: NovelcrafterStoryState = {
          ...state,
          historyCards: state.historyCards.slice(0, mid),
        };
        if (measure(trial) <= maxBytes) {
          lo = mid;
          bestCandidate = trial;
        } else {
          hi = mid - 1;
        }
      }
      return {
        state: bestCandidate,
        fits: true,
        trimmedHistoryCount: totalCards - lo,
        trimmedWorkshopCount: 0,
        trimmedSnapshotCount: 0,
        trimmedFeedbackCount: 0,
      };
    }

    trimmedHistoryCount = totalCards;
    candidate = zeroHistoryCandidate;
  }

  // Tier 2: Binary search oldest workshopMessages to drop (keeps newest tail)
  let trimmedWorkshopCount = 0;
  const totalWorkshop = candidate.workshopMessages?.length ?? 0;
  if (totalWorkshop > 0 && candidate.workshopMessages) {
    const zeroWorkshopCandidate: NovelcrafterStoryState = { ...candidate };
    delete zeroWorkshopCandidate.workshopMessages;

    if (measure(zeroWorkshopCandidate) <= maxBytes) {
      let lo = 0;
      let hi = totalWorkshop - 1;
      let bestCandidate = zeroWorkshopCandidate;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        const trial: NovelcrafterStoryState = {
          ...candidate,
          workshopMessages: candidate.workshopMessages.slice(totalWorkshop - mid),
        };
        if (measure(trial) <= maxBytes) {
          lo = mid;
          bestCandidate = trial;
        } else {
          hi = mid - 1;
        }
      }
      return {
        state: bestCandidate,
        fits: true,
        trimmedHistoryCount,
        trimmedWorkshopCount: totalWorkshop - lo,
        trimmedSnapshotCount: 0,
        trimmedFeedbackCount: 0,
      };
    }

    trimmedWorkshopCount = totalWorkshop;
    candidate = zeroWorkshopCandidate;
  }

  // Tier 3: Binary search min oldest chapter snapshots to drop
  let trimmedSnapshotCount = 0;
  const snapshotEntries: SnapshotSortEntry[] = [];
  for (let cIdx = 0; cIdx < candidate.chapters.length; cIdx += 1) {
    const snaps = candidate.chapters[cIdx]?.snapshots;
    if (!snaps || snaps.length === 0) continue;
    for (let sIdx = 0; sIdx < snaps.length; sIdx += 1) {
      const snap = snaps[sIdx];
      if (snap && snap.createdAt < Number.POSITIVE_INFINITY) {
        snapshotEntries.push({ cIdx, sIdx, createdAt: snap.createdAt });
      }
    }
  }

  if (snapshotEntries.length > 0) {
    snapshotEntries.sort((a, b) => a.createdAt - b.createdAt || a.cIdx - b.cIdx || b.sIdx - a.sIdx);

    const totalSnapshots = snapshotEntries.length;
    const allDroppedCandidate: NovelcrafterStoryState = {
      ...candidate,
      chapters: buildChaptersDroppingSnapshots(candidate.chapters, snapshotEntries, totalSnapshots),
    };

    if (measure(allDroppedCandidate) <= maxBytes) {
      let lo = 1;
      let hi = totalSnapshots;
      let bestCandidate = allDroppedCandidate;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        const trial: NovelcrafterStoryState = {
          ...candidate,
          chapters: buildChaptersDroppingSnapshots(candidate.chapters, snapshotEntries, mid),
        };
        if (measure(trial) <= maxBytes) {
          hi = mid;
          bestCandidate = trial;
        } else {
          lo = mid + 1;
        }
      }
      return {
        state: bestCandidate,
        fits: true,
        trimmedHistoryCount,
        trimmedWorkshopCount,
        trimmedSnapshotCount: lo,
        trimmedFeedbackCount: 0,
      };
    }

    trimmedSnapshotCount = totalSnapshots;
    candidate = allDroppedCandidate;
  }

  // Tier 4: Trim resolved feedbackItems across chapters (NEVER touch open feedback, chapter prose, or Story Bible)
  let trimmedFeedbackCount = 0;
  const trimmedChapters = candidate.chapters.map((ch) => {
    const openOnly = ch.feedbackItems.filter((item) => {
      if (item.status === "resolved") {
        trimmedFeedbackCount += 1;
        return false;
      }
      return true;
    });
    return { ...ch, feedbackItems: openOnly };
  });
  candidate = { ...candidate, chapters: trimmedChapters };

  const fits = measure(candidate) <= maxBytes;
  if (fits) {
    return {
      state: candidate,
      fits: true,
      trimmedHistoryCount,
      trimmedWorkshopCount,
      trimmedSnapshotCount,
      trimmedFeedbackCount,
    };
  }

  const fieldSizes: Array<{ label: string; bytes: number }> = [
    ...candidate.chapters.map((c) => ({
      label: c.title,
      bytes: textEncoder.encode(c.content + c.scenes).byteLength,
    })),
    {
      label: "Story Bible",
      bytes: textEncoder.encode(JSON.stringify(candidate.storyBible)).byteLength,
    },
  ].sort((a, b) => b.bytes - a.bytes);

  return {
    state: candidate,
    fits: false,
    trimmedHistoryCount,
    trimmedWorkshopCount,
    trimmedSnapshotCount,
    trimmedFeedbackCount,
    largestFields: fieldSizes.slice(0, 3).map((f) => f.label),
  };
}
