// /lib/features/novelcrafter/xmlPreviewTags.test.ts
import { describe, expect, it } from "vitest";
import {
  CONTEXT_NODE_XML_TAGS,
  getContextNodeForXmlTag,
  getContextNodeSemanticGroup,
  getXmlTagSemanticGroup,
} from "./xmlPreviewTags";

describe("xmlPreviewTags (A2)", () => {
  it("classifies bible, style, chapter, and directive tags accurately (case/whitespace insensitive)", () => {
    expect(getXmlTagSemanticGroup("  Synopsis  ")).toBe("bible");
    expect(getXmlTagSemanticGroup("CHARACTER")).toBe("bible");
    expect(getXmlTagSemanticGroup("style_guide")).toBe("style");
    expect(getXmlTagSemanticGroup("style_exemplar")).toBe("style");
    expect(getXmlTagSemanticGroup("narrative_pov_and_tense")).toBe("style");
    expect(getXmlTagSemanticGroup("preceding_prose")).toBe("chapter");
    expect(getXmlTagSemanticGroup("custom_directive")).toBe("directive");
  });

  it("maps context nodes bidirectionally to semantic XML tags and groups", () => {
    expect(CONTEXT_NODE_XML_TAGS.pov_tense).toBe("narrative_pov_and_tense");
    expect(getContextNodeForXmlTag("narrative_pov_and_tense")).toBe("pov_tense");
    expect(getContextNodeForXmlTag("  SCENES ")).toBe("scenes");
    expect(getContextNodeForXmlTag("unknown_tag")).toBeNull();
    expect(getContextNodeSemanticGroup("pov_tense")).toBe("style");
    expect(getContextNodeSemanticGroup("story_so_far")).toBe("chapter");
    expect(getContextNodeSemanticGroup("worldbuilding")).toBe("bible");
  });
});
