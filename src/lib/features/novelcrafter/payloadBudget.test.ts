// /lib/features/novelcrafter/payloadBudget.test.ts
import { describe, expect, it } from "vitest";
import { createDefaultStoryState } from "./types";
import { DEFAULT_MAX_STATE_PAYLOAD_BYTES, enforceStatePayloadBudget } from "./payloadBudget";

describe("payloadBudget (A4)", () => {
  it("keeps state intact when under byte budget and exposes default 1.8MB limit", () => {
    expect(DEFAULT_MAX_STATE_PAYLOAD_BYTES).toBe(1_800_000);
    const state = createDefaultStoryState("Chương 1");
    const res = enforceStatePayloadBudget(state, 50_000);
    expect(res.fits).toBe(true);
    expect(res.trimmedHistoryCount).toBe(0);
    expect(res.trimmedWorkshopCount).toBe(0);
    expect(res.trimmedSnapshotCount).toBe(0);
    expect(res.trimmedFeedbackCount).toBe(0);
  });

  it("trims across 3 tiers (history cards -> oldest snapshots -> resolved feedback) while preserving open feedback and prose", () => {
    const base = createDefaultStoryState("Chương 1");
    const state = {
      ...base,
      historyCards: [
        { id: "c1", feature: "write" as const, content: "H".repeat(600), model: "m", createdAt: 2 },
        { id: "c2", feature: "write" as const, content: "H".repeat(600), model: "m", createdAt: 1 },
      ],
      chapters: [
        {
          ...base.chapters[0],
          content: "Văn bản chương cốt lõi.",
          snapshots: [
            { id: "s-old", label: "Cũ", content: "S".repeat(600), wordCount: 1, createdAt: 10 },
            { id: "s-new", label: "Mới", content: "S".repeat(600), wordCount: 1, createdAt: 20 },
          ],
          feedbackItems: [
            {
              id: "fb-open",
              category: "Nhịp",
              quote: "q",
              comment: "Giữ lại",
              suggestion: "s",
              status: "open" as const,
              createdAt: 1,
            },
            {
              id: "fb-res",
              category: "Từ",
              quote: "q",
              comment: "R".repeat(600),
              suggestion: "s",
              status: "resolved" as const,
              createdAt: 1,
            },
          ],
        },
      ],
    };

    // Tight budget forces all 3 tiers to trim, leaving open feedback and prose intact
    const res = enforceStatePayloadBudget(state, 1_500);
    expect(res.trimmedHistoryCount).toBe(2);
    expect(res.trimmedSnapshotCount).toBe(2);
    expect(res.trimmedFeedbackCount).toBe(1);
    expect(res.state.chapters[0].content).toBe("Văn bản chương cốt lõi.");
    expect(res.state.chapters[0].feedbackItems.map((f) => f.id)).toEqual(["fb-open"]);

    // Impossible budget triggers largestFields report
    const tiny = enforceStatePayloadBudget(state, 100);
    expect(tiny.fits).toBe(false);
    expect(tiny.largestFields?.length).toBeGreaterThan(0);
  });

  it("Phase 4: trims oldest workshopMessages before touching chapter snapshots or codex entries", () => {
    const base = createDefaultStoryState("Chương 1");
    const state = {
      ...base,
      storyBible: {
        ...base.storyBible,
        codexEntries: [
          {
            id: "cx-1",
            category: "character" as const,
            name: "An",
            role: "Lead",
            summary: "",
            description: "Keep safe",
            visibleToAI: true,
          },
        ],
      },
      chapters: [
        {
          ...base.chapters[0],
          snapshots: [{ id: "snap-1", content: "Snapshot safe", wordCount: 2, createdAt: 10 }],
        },
      ],
      workshopMessages: [
        { id: "w1", role: "user" as const, content: "W".repeat(700), createdAt: 1 },
        { id: "w2", role: "assistant" as const, content: "W".repeat(700), createdAt: 2 },
        { id: "w3", role: "user" as const, content: "keep-newest", createdAt: 3 },
      ],
    };

    const fullBytes = new TextEncoder().encode(JSON.stringify(state)).byteLength;
    const res = enforceStatePayloadBudget(state, fullBytes - 800);
    expect(res.fits).toBe(true);
    expect(res.trimmedWorkshopCount).toBeGreaterThanOrEqual(2);
    expect(res.trimmedSnapshotCount).toBe(0);
    expect(res.state.storyBible.codexEntries).toHaveLength(1);
    expect(res.state.chapters[0].snapshots).toHaveLength(1);
  });
});
