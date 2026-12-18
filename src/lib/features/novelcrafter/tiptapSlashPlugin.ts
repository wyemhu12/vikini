// /lib/features/novelcrafter/tiptapSlashPlugin.ts
// Slash command trigger detector & ProseMirror plugin for /beat, /h1, /h2, /quote, /break.

import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { TranslationKey } from "@/lib/utils/translations";

export type SlashCommandId = "beat" | "h1" | "h2" | "quote" | "break";

export interface SlashCommandItem {
  id: SlashCommandId;
  command: string;
  labelKey: TranslationKey;
  descriptionKey: TranslationKey;
  keywords: string[];
}

export const SLASH_COMMANDS: readonly SlashCommandItem[] = [
  {
    id: "beat",
    command: "/beat",
    labelKey: "novelcrafterSlashBeatLabel",
    descriptionKey: "novelcrafterSlashBeatDesc",
    keywords: ["beat", "scene", "cảnh", "phan canh", "ai"],
  },
  {
    id: "h1",
    command: "/h1",
    labelKey: "novelcrafterSlashH1Label",
    descriptionKey: "novelcrafterSlashH1Desc",
    keywords: ["h1", "heading", "tiêu đề", "chuong"],
  },
  {
    id: "h2",
    command: "/h2",
    labelKey: "novelcrafterSlashH2Label",
    descriptionKey: "novelcrafterSlashH2Desc",
    keywords: ["h2", "subheading", "mục"],
  },
  {
    id: "quote",
    command: "/quote",
    labelKey: "novelcrafterSlashQuoteLabel",
    descriptionKey: "novelcrafterSlashQuoteDesc",
    keywords: ["quote", "blockquote", "trích dẫn"],
  },
  {
    id: "break",
    command: "/break",
    labelKey: "novelcrafterSlashBreakLabel",
    descriptionKey: "novelcrafterSlashBreakDesc",
    keywords: ["break", "hr", "divider", "ngắt cảnh"],
  },
] as const;

export interface SlashMenuState {
  active: boolean;
  query: string;
  range: { from: number; to: number } | null;
}

export const NC_SLASH_PLUGIN_KEY = new PluginKey("ncSlash");

export function detectSlashTrigger(
  textBeforeCursor: string
): { query: string; triggerOffset: number } | null {
  if (!textBeforeCursor) return null;
  const match = /(?:^|\s)(\/([^\s/]*))$/.exec(textBeforeCursor);
  if (!match) return null;
  const slashPart = match[1];
  const triggerOffset = textBeforeCursor.length - slashPart.length;
  return {
    query: (match[2] ?? "").toLowerCase(),
    triggerOffset,
  };
}

export function filterSlashCommands(query: string): SlashCommandItem[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [...SLASH_COMMANDS];
  return SLASH_COMMANDS.filter(
    (item) =>
      item.id.includes(clean) ||
      item.command.toLowerCase().includes(`/${clean}`) ||
      item.keywords.some((kw) => kw.includes(clean))
  );
}

export function createTiptapSlashPlugin(onStateChange: (state: SlashMenuState) => void): Plugin {
  return new Plugin({
    key: NC_SLASH_PLUGIN_KEY,
    view() {
      let lastKey = "";
      const notify = (next: SlashMenuState) => {
        const key = `${next.active}:${next.query}:${next.range?.from ?? -1}:${next.range?.to ?? -1}`;
        if (key === lastKey) return;
        lastKey = key;
        onStateChange(next);
      };
      return {
        update(view) {
          if (!view.hasFocus()) {
            notify({ active: false, query: "", range: null });
            return;
          }
          const { from, empty, $from } = view.state.selection;
          if (!empty || !$from.parent.isTextblock) {
            notify({ active: false, query: "", range: null });
            return;
          }
          const blockStart = $from.start();
          const textBefore = view.state.doc.textBetween(blockStart, from, "\n", "\ufffc");
          const trigger = detectSlashTrigger(textBefore);
          if (!trigger) {
            notify({ active: false, query: "", range: null });
            return;
          }
          const rangeFrom = blockStart + trigger.triggerOffset;
          notify({
            active: true,
            query: trigger.query,
            range: { from: rangeFrom, to: from },
          });
        },
        destroy() {
          notify({ active: false, query: "", range: null });
        },
      };
    },
  });
}
