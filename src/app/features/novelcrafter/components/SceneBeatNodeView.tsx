// /app/features/novelcrafter/components/SceneBeatNodeView.tsx
"use client";

import React, { createContext, useContext } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ChevronDown, ChevronUp, Sparkles, Trash2 } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { NovelcrafterHelpButton } from "./NovelcrafterHelpButton";

export interface SceneBeatCallbacks {
  isStreaming: boolean;
  onGenerateBeat: (params: { beatId: string; prompt: string; insertAfterPos: number }) => void;
}

export const SceneBeatNodeContext = createContext<SceneBeatCallbacks>({
  isStreaming: false,
  onGenerateBeat: () => {},
});

export default function SceneBeatNodeView(props: NodeViewProps) {
  const { t } = useLanguage();
  const { node, editor, updateAttributes, deleteNode, selected, getPos } = props;
  const { isStreaming, onGenerateBeat } = useContext(SceneBeatNodeContext);

  const beatId = typeof node.attrs.id === "string" && node.attrs.id ? node.attrs.id : "beat";
  const prompt = typeof node.attrs.prompt === "string" ? node.attrs.prompt : "";
  const collapsed = Boolean(node.attrs.collapsed);
  const canEdit = editor.isEditable && !isStreaming;

  const handleGenerate = () => {
    const trimmed = prompt.trim();
    if (!trimmed || !canEdit) return;
    const rawPos = typeof getPos === "function" ? getPos() : undefined;
    if (typeof rawPos !== "number") return;
    onGenerateBeat({
      beatId,
      prompt: trimmed,
      insertAfterPos: rawPos + node.nodeSize,
    });
  };

  return (
    <NodeViewWrapper
      as="div"
      data-testid={`scene-beat-block-${beatId}`}
      data-type="nc-scene-beat"
      data-selected={selected ? "true" : undefined}
      contentEditable={false}
      className="my-4 not-prose rounded-xl border border-(--accent)/35 bg-(--raised)/70 px-3.5 py-2.5 shadow-xs transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={() => updateAttributes({ collapsed: !collapsed })}
            aria-expanded={!collapsed}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--accent) whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded-md px-1 py-0.5"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{t("novelcrafterBeatBlockTitle")}</span>
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5 text-(--muted)" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-(--muted)" />
            )}
          </button>
          <NovelcrafterHelpButton topicId="scene_beats_inline" side="bottom" align="start" />
        </div>

        {collapsed && prompt.trim() && (
          <span className="flex-1 min-w-0 truncate text-xs text-(--muted)">{prompt.trim()}</span>
        )}

        <button
          type="button"
          disabled={!editor.isEditable || isStreaming}
          onClick={() => deleteNode()}
          aria-label={t("novelcrafterBeatDeleteAria")}
          className="p-1 rounded-md text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 transition-colors shrink-0 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {!collapsed && (
        <div className="mt-2 space-y-2">
          <textarea
            value={prompt}
            rows={2}
            disabled={!editor.isEditable}
            onChange={(e) => updateAttributes({ prompt: e.target.value })}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                handleGenerate();
                return;
              }
              e.stopPropagation();
            }}
            placeholder={t("novelcrafterBeatPlaceholder")}
            aria-label={t("novelcrafterBeatPlaceholder")}
            className="w-full resize-y rounded-lg border border-(--line) bg-(--surface) px-2.5 py-1.5 text-sm text-(--text) placeholder:text-(--muted) focus:outline-none focus:border-(--accent) disabled:opacity-60"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-(--muted)">Ctrl+Enter</span>
            <button
              type="button"
              disabled={!canEdit || !prompt.trim()}
              onClick={handleGenerate}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-(--accent) text-(--on-accent) text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>{t("novelcrafterBeatGenerateBtn")}</span>
            </button>
          </div>
        </div>
      )}
    </NodeViewWrapper>
  );
}
