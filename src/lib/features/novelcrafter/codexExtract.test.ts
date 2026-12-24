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

  it("handles fenced JSON followed by prose containing braces, trailing commas, and raw newlines", () => {
    const raw = [
      "Kết quả phân tích:",
      "```json",
      `{
  "newEntries": [
    {
      "category": "character",
      "name": "Lan Anh",
      "role": "Nhân chứng",
      "summary": "Nhân chứng sống
tại khu chợ cũ",
      "description": "Biết sự thật.",
    },
  ],
  "updates": [],
}`,
      "```",
      "Lưu ý: bạn có thể kiểm tra lại {mục này}.",
    ].join("\n");

    const parsed = extractJsonObjectFromModelText(raw);
    const reconciled = reconcileCodexExtractProposals(parsed, [], []);
    expect(reconciled.newEntries).toHaveLength(1);
    expect(reconciled.newEntries[0].name).toBe("Lan Anh");
    expect(reconciled.newEntries[0].summary).toContain("tại khu chợ cũ");
  });

  it("salvages completed entries from truncated JSON cut off mid-object", () => {
    const truncated = `{
  "newEntries": [
    {
      "category": "location",
      "name": "Ga Đà Lạt",
      "role": "Ga cổ",
      "summary": "Nơi mở đầu vụ án.",
      "description": "Mái ngói vàng."
    },
    {
      "category": "character",
      "name": "Nhân vật dở dang",
      "description": "Bị cắt giữa chừng`;

    const parsed = extractJsonObjectFromModelText(truncated);
    const reconciled = reconcileCodexExtractProposals(parsed, [], []);
    expect(reconciled.newEntries).toHaveLength(1);
    expect(reconciled.newEntries[0].name).toBe("Ga Đà Lạt");
  });

  it("reconciles valid items even when sibling entries have capitalized categories, aliases, or null fields", () => {
    const rawJson = {
      newEntries: [
        {
          category: "Character",
          name: "Hải Đăng",
          role: null,
          summary: "Thuyền trưởng tàu đêm",
          description: "Ít nói.",
          appearance: null,
          aliases: ["Thuyền trưởng", null],
        },
        {
          category: "place",
          name: "Bến Cảng Mờ Sương",
          summary: "Bến tàu bỏ hoang",
          description: "Dài ".repeat(800),
        },
        {
          category: "unknown_cat",
          name: "Bỏ qua mục lỗi",
        },
      ],
      updates: [
        {
          targetEntryId: "cx-1",
          summaryUpdate: null,
          descriptionAppend: "Tìm thấy chiếc chìa khóa.",
        },
      ],
    };

    const reconciled = reconcileCodexExtractProposals(
      rawJson,
      [{ id: "cx-1", category: "character", name: "Minh" }],
      [{ id: "ch-1", title: "Chương 1" }]
    );
    expect(reconciled.newEntries).toHaveLength(2);
    expect(reconciled.newEntries[0].category).toBe("character");
    expect(reconciled.newEntries[0].aliases).toEqual(["Thuyền trưởng"]);
    expect(reconciled.newEntries[1].category).toBe("location");
    expect(reconciled.updates).toHaveLength(1);
    expect(reconciled.updates[0].descriptionAppend).toBe("Tìm thấy chiếc chìa khóa.");
  });

  it("drops dangling relations targeting deselected new proposals and prevents ID collisions", () => {
    const existing: CodexEntry[] = [
      {
        id: "codex-ext-5000-1",
        category: "character",
        name: "Tồn Tại",
        role: "NPC",
        summary: "Existing entry colliding with seq 1",
        description: "",
        visibleToAI: true,
      },
    ];

    const proposals = {
      newEntries: [
        {
          tempId: "extract-new-1",
          category: "character" as const,
          name: "Lan",
          role: "Lead",
          summary: "",
          description: "",
          relations: [
            { targetId: "extract-new-2", targetName: "Hùng", label: "ally" },
            { targetId: "codex-ext-5000-1", targetName: "Tồn Tại", label: "knows" },
          ],
        },
        {
          tempId: "extract-new-2",
          category: "character" as const,
          name: "Hùng",
          role: "Support",
          summary: "",
          description: "",
        },
      ],
      updates: [],
    };

    const next = applySelectedCodexProposals({
      existingEntries: existing,
      proposals,
      selectedNewIds: new Set(["extract-new-1"]),
      selectedUpdateIds: new Set(),
      nowMs: 5000,
    });

    expect(next).toHaveLength(2);
    expect(next[1].id).toBe("codex-ext-5000-2");
    expect(next[1].relations).toEqual([
      { id: "rel-5000-1", targetId: "codex-ext-5000-1", label: "knows" },
    ]);
  });
});
