import { describe, expect, it } from "vitest";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  buildNovelcrafterDecorations,
  buildTiptapDecorationsInput,
  createNovelcrafterDecorationsPlugin,
  isSafeDecorationId,
} from "./tiptapDecorationsPlugin";
import { SceneBeatNode } from "./tiptapSceneBeatNode";
import { markdownToTiptapDoc } from "./tiptapMarkdown";
import { buildProseMirrorTextIndex } from "./tiptapPosMap";

function createTestDoc(markdown: string) {
  const schema = getSchema([StarterKit, SceneBeatNode]);
  return schema.nodeFromJSON(markdownToTiptapDoc(markdown));
}

describe("tiptapDecorationsPlugin (TC-P3-03 / Negative Probe 3)", () => {
  it("validates decoration IDs and blocks XSS payload attributes", () => {
    expect(isSafeDecorationId("char-1_main")).toBe(true);
    expect(isSafeDecorationId('fb" onclick="alert(1)')).toBe(false);
    expect(isSafeDecorationId("")).toBe(false);
  });

  it("renders Codex, Feedback, Search, InlineDiff, and ActiveParagraphFocus decorations cleanly across sceneBeat nodes", () => {
    const doc = createTestDoc("Linh bước vào.\n\n:::nc-beat\nGhi chú\n:::\n\nMưa rơi ngoài hiên.");
    const index = buildProseMirrorTextIndex(doc);
    const linhStart = index.plainText.indexOf("Linh");
    const rainStart = index.plainText.indexOf("Mưa rơi");

    const decSet = buildNovelcrafterDecorations(
      doc,
      { from: 2, to: 2 },
      {
        codexMatches: [
          { entityId: "char-1", entityType: "character", start: linhStart, end: linhStart + 4 },
          { entityId: 'bad"id', entityType: "character", start: linhStart, end: linhStart + 4 },
        ],
        feedbackMatches: [
          { feedbackId: "fb-1", start: rainStart, end: rainStart + 7, isActive: true },
          { feedbackId: 'fb" onclick="alert(1)', start: 0, end: 4 },
        ],
        searchMatches: [{ start: rainStart, end: rainStart + 3, isActive: true }],
        inlineDiff: { originalRange: { from: 1, to: 5 }, generatedRange: { from: 6, to: 10 } },
        activeParagraphFocus: true,
      }
    );

    const allDecs = decSet.find();
    expect(allDecs).toHaveLength(6);
    const attrsList = allDecs.map(
      (d) => (d as unknown as { type: { attrs: Record<string, string> } }).type.attrs
    );
    expect(attrsList.some((a) => a["data-codex-id"] === "char-1")).toBe(true);
    expect(attrsList.some((a) => a["data-codex-id"] === 'bad"id')).toBe(false);
    expect(attrsList.some((a) => a["data-feedback-id"] === "fb-1")).toBe(true);
    expect(attrsList.some((a) => a.class?.includes("nc-search-hit-active"))).toBe(true);
    expect(attrsList.some((a) => a.class === "nc-ai-diff-delete")).toBe(true);
    expect(attrsList.some((a) => a.class === "nc-ai-diff-insert")).toBe(true);
    expect(attrsList.some((a) => a.class === "nc-paragraph-dimmed")).toBe(true);

    const plugin = createNovelcrafterDecorationsPlugin(() => ({ activeParagraphFocus: true }));
    const state = EditorState.create({
      doc,
      selection: TextSelection.create(doc, 2),
      plugins: [plugin],
    });
    expect(plugin.props.decorations?.call(plugin, state)).toBeDefined();

    const built = buildTiptapDecorationsInput({
      plainText: "Linh bước vào.",
      codexRanges: [{ entityId: "char-1", entityKind: "character", start: 0, end: 4 }],
      feedbackItems: [
        {
          id: "fb-1",
          category: "pacing",
          quote: "Linh",
          comment: "Mở tốt",
          suggestion: "Linh bước",
          status: "open",
          createdAt: 1,
        },
      ],
      activeFeedbackId: "fb-1",
    });
    expect(built.codexMatches?.[0].entityType).toBe("character");
    expect(built.feedbackMatches?.[0].isActive).toBe(true);
  });

  it("TC-03: generates distinct nc-codex-<category> classes across all 6 Unified Codex categories", () => {
    const doc = createTestDoc("A B C D E F");
    const decSet = buildNovelcrafterDecorations(
      doc,
      { from: 1, to: 1 },
      {
        codexMatches: [
          { entityId: "e1", entityType: "character", start: 0, end: 1 },
          { entityId: "e2", entityType: "location", start: 2, end: 3 },
          { entityId: "e3", entityType: "faction", start: 4, end: 5 },
          { entityId: "e4", entityType: "item", start: 6, end: 7 },
          { entityId: "e5", entityType: "lore", start: 8, end: 9 },
          { entityId: "e6", entityType: "subplot", start: 10, end: 11 },
        ],
      }
    );
    const classes = decSet
      .find()
      .map((d) => (d as unknown as { type: { attrs: Record<string, string> } }).type.attrs.class);
    expect(classes).toEqual([
      "nc-codex nc-codex-character",
      "nc-codex nc-codex-location",
      "nc-codex nc-codex-faction",
      "nc-codex nc-codex-item",
      "nc-codex nc-codex-lore",
      "nc-codex nc-codex-subplot",
    ]);
  });
});
