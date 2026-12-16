import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { createSceneBeatNodeExtension, SceneBeatNode } from "./tiptapSceneBeatNode";

describe("tiptapSceneBeatNode", () => {
  it("builds a valid atom block ProseMirror NodeType preserving id, prompt, and collapsed attrs", () => {
    const customExt = createSceneBeatNodeExtension();
    const schema = getSchema([StarterKit, customExt]);
    const beatType = schema.nodes.sceneBeat;
    expect(beatType).toBeDefined();
    expect(beatType.isAtom).toBe(true);
    expect(beatType.isBlock).toBe(true);

    const node = beatType.create({ id: "beat-1", prompt: "Đoạn cao trào", collapsed: true });
    expect(node.attrs).toEqual({ id: "beat-1", prompt: "Đoạn cao trào", collapsed: true });
    expect(SceneBeatNode.name).toBe("sceneBeat");
  });
});
