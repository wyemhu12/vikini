import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { EditorView } from "@tiptap/pm/view";
import StarterKit from "@tiptap/starter-kit";
import { SceneBeatNode } from "./tiptapSceneBeatNode";
import { markdownToTiptapDoc } from "./tiptapMarkdown";
import {
  buildProseMirrorTextIndex,
  mapPmRangeToText,
  mapTextRangeToPm,
  replaceAllPmMatches,
  replacePmQuoteText,
} from "./tiptapPosMap";

describe("tiptapPosMap (TC-P3-03)", () => {
  it("maps bidirectional plainText offsets and ProseMirror positions accurately around atom sceneBeat nodes", () => {
    const schema = getSchema([StarterKit, SceneBeatNode]);
    const doc = schema.nodeFromJSON(
      markdownToTiptapDoc("Đoạn **một**.\n\n:::nc-beat\nGhi chú\n:::\n\nĐoạn hai.")
    );

    const index = buildProseMirrorTextIndex(doc);
    expect(index.plainText).toBe("Đoạn một.\n\nĐoạn hai.");

    const twoStart = index.plainText.indexOf("hai");
    const pm = mapTextRangeToPm(index, twoStart, twoStart + 3);
    expect(pm).not.toBeNull();
    if (!pm) return;
    expect(doc.textBetween(pm.from, pm.to)).toBe("hai");

    const back = mapPmRangeToText(index, pm.from, pm.to);
    expect(back).toEqual({ start: twoStart, end: twoStart + 3, text: "hai" });

    const mount = document.createElement("div");
    const view = new EditorView(mount, { state: EditorState.create({ doc, schema }) });
    expect(replacePmQuoteText(view, "Đoạn hai.", "Đoạn cuối.")).toBe(true);
    expect(
      replaceAllPmMatches(view, "Đoạn", "Phần", { caseSensitive: true, wholeWord: true })
    ).toBe(2);
    expect(buildProseMirrorTextIndex(view.state.doc).plainText).toBe("Phần một.\n\nPhần cuối.");
    view.destroy();
  });
});
