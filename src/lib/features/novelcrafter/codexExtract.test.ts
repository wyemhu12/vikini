import { describe, expect, it } from "vitest";
import {
  applySelectedCodexProposals,
  extractJsonObjectFromModelText,
  reconcileCodexExtractProposals,
} from "./codexExtract";
import type { CodexEntry } from "./codexSchemas";

describe("codexExtract (TC-04)", () => {
  it("strips markdown fences, rejects hallucinated chapterId, deduplicates names, and applies checked proposals only", () => {
    const wrapped = [
      "Here is the extraction:",
      "```json",
      JSON.stringify({
        newEntries: [
          {
            category: "character",
            name: "Minh",
            role: "Duplicate",
            summary: "Should be skipped",
            description: "dup",
          },
          {
            category: "item",
            name: "Nhẫn Bạc",
            role: "Relic",
            summary: "Silver ring",
            description: "Found near the gate.",
            relations: [{ targetName: "Minh", label: "owned by" }],
          },
        ],
        updates: [
          {
            targetEntryId: "cx-minh",
            addAliases: ["Thiếu Úy Minh"],
            progression: { chapterId: "ch-fake-999", note: "Hallucinated chapter" },
            descriptionAppend: "Joined the night watch.",
          },
          {
            targetEntryId: "cx-minh",
            progression: { chapterId: "ch-2", note: "Received the silver ring." },
          },
        ],
      }),
      "```",
    ].join("\n");

    const parsedJson = extractJsonObjectFromModelText(wrapped);
    const existing: CodexEntry[] = [
      {
        id: "cx-minh",
        category: "character",
        name: "Minh",
        role: "Lead",
        summary: "Archivist",
        description: "Quiet detective.",
        visibleToAI: true,
      },
    ];

    const proposals = reconcileCodexExtractProposals(parsedJson, existing, [
      { id: "ch-1", title: "Chương 1" },
      { id: "ch-2", title: "Chương 2" },
    ]);

    expect(proposals.newEntries).toHaveLength(1);
    expect(proposals.newEntries[0].name).toBe("Nhẫn Bạc");
    expect(proposals.newEntries[0].relations?.[0].targetId).toBe("cx-minh");
    expect(proposals.updates[0].progression).toBeUndefined();
    expect(proposals.updates[1].progression).toEqual({
      chapterId: "ch-2",
      chapterTitle: "Chương 2",
      note: "Received the silver ring.",
    });

    // Apply only the first update and the new item
    const next = applySelectedCodexProposals({
      existingEntries: existing,
      proposals,
      selectedNewIds: new Set([proposals.newEntries[0].tempId]),
      selectedUpdateIds: new Set([proposals.updates[1].proposalId]),
      nowMs: 5000,
    });
    expect(next).toHaveLength(2);
    expect(next[0].aliases).toBeUndefined(); // first update unselected
    expect(next[0].progressions?.[0].note).toBe("Received the silver ring.");
    expect(next[1].name).toBe("Nhẫn Bạc");
    expect(next[1].relations?.[0].targetId).toBe("cx-minh");
  });

  it("TC-W2-07: throws clean Error instead of raw SyntaxError on malformed JSON object", () => {
    expect(() => extractJsonObjectFromModelText("```json\n{invalid: true}\n```")).toThrow(
      "Codex extract output did not contain valid JSON"
    );
  });
});
