// /lib/features/novelcrafter/tiptapSceneBeatNode.ts
// Pure Tiptap Atom Node extension for Inline Scene Beat Block (/beat), decoupled from React NodeView.

import { mergeAttributes, Node, type NodeViewRenderer } from "@tiptap/core";

export interface SceneBeatNodeAttrs {
  id: string;
  prompt: string;
  collapsed: boolean;
}

export function createSceneBeatNodeExtension(addNodeView?: () => NodeViewRenderer) {
  return Node.create({
    name: "sceneBeat",
    group: "block",
    atom: true,
    draggable: true,
    selectable: true,

    addAttributes() {
      return {
        id: {
          default: "",
          parseHTML: (el) => el.getAttribute("data-beat-id") || "",
          renderHTML: (attrs) => (attrs.id ? { "data-beat-id": String(attrs.id) } : {}),
        },
        prompt: {
          default: "",
          parseHTML: (el) => el.getAttribute("data-beat-prompt") || "",
          renderHTML: (attrs) => ({ "data-beat-prompt": String(attrs.prompt ?? "") }),
        },
        collapsed: {
          default: false,
          parseHTML: (el) => el.getAttribute("data-beat-collapsed") === "true",
          renderHTML: (attrs) => ({
            "data-beat-collapsed": attrs.collapsed ? "true" : "false",
          }),
        },
      };
    },

    parseHTML() {
      return [{ tag: 'div[data-type="nc-scene-beat"]' }];
    },

    renderHTML({ HTMLAttributes }) {
      return ["div", mergeAttributes(HTMLAttributes, { "data-type": "nc-scene-beat" })];
    },

    ...(addNodeView ? { addNodeView } : {}),
  });
}

export const SceneBeatNode = createSceneBeatNodeExtension();
