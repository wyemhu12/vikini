"use client";

import React from "react";
import { Eye, EyeOff, Layers, RotateCcw } from "lucide-react";
import type { EditableSvgNode } from "@/lib/features/image-gen/svgEditorHelpers";
import { cn } from "@/lib/utils/cn";

export interface SvgFallbackLayerNode {
  index: number;
  tagName: "g" | "text";
  id?: string;
  label: string;
}

export interface SvgLayerEditorSidebarProps {
  editableNodes: readonly EditableSvgNode[];
  fallbackNodes?: readonly SvgFallbackLayerNode[];
  totalLayerCount: number;
  hiddenGroupKeys: ReadonlySet<string>;
  textOverrides: Readonly<Record<string, string>>;
  hasEdits: boolean;
  onToggleGroup: (nodeKey: string) => void;
  onChangeText: (nodeKey: string, value: string, initialText: string) => void;
  onReset: () => void;
  labels: {
    layersTitle: string;
    noLayerNodes: string;
    resetEdit: string;
    hideLayer: string;
    showLayer: string;
    textLayerPlaceholder: string;
  };
}

/**
 * Interactive sidebar for toggling SVG <g> visibility and editing <text> nodes safely.
 */
export function SvgLayerEditorSidebar({
  editableNodes,
  fallbackNodes,
  totalLayerCount,
  hiddenGroupKeys,
  textOverrides,
  hasEdits,
  onToggleGroup,
  onChangeText,
  onReset,
  labels,
}: SvgLayerEditorSidebarProps) {
  const hasFallbackOnly = editableNodes.length === 0 && (fallbackNodes?.length ?? 0) > 0;

  return (
    <div className="w-full lg:w-72 shrink-0 rounded-xl border border-(--line) bg-(--surface) p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 border-b border-(--line) pb-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-(--text)">
          <Layers aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
          <span>
            {labels.layersTitle} ({totalLayerCount})
          </span>
        </div>
        {hasEdits && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-md border border-(--line) bg-(--raised) px-2 py-0.5 text-xs font-medium text-(--text) hover:border-(--accent) hover:text-(--accent) transition-colors"
          >
            <RotateCcw aria-hidden="true" className="h-3 w-3" />
            {labels.resetEdit}
          </button>
        )}
      </div>

      <div className="space-y-1.5 max-h-72 overflow-y-auto custom-scrollbar pr-1">
        {editableNodes.length > 0 ? (
          editableNodes.map((node) => {
            if (node.tagName === "g") {
              const isHidden = hiddenGroupKeys.has(node.nodeKey);
              return (
                <div
                  key={node.nodeKey}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-xs transition-opacity",
                    isHidden && "opacity-60"
                  )}
                >
                  <div className="min-w-0 flex-1 flex items-center gap-1.5">
                    <span className="truncate font-medium text-(--text)">{node.label}</span>
                    <span className="shrink-0 rounded bg-(--surface) px-1.5 py-0.5 text-xs text-(--muted)">
                      &lt;g&gt;
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`${isHidden ? labels.showLayer : labels.hideLayer}: ${node.label}`}
                    aria-pressed={!isHidden}
                    onClick={() => onToggleGroup(node.nodeKey)}
                    className={cn(
                      "shrink-0 rounded-md border p-1 transition-colors",
                      isHidden
                        ? "border-(--line) bg-(--surface) text-(--muted)"
                        : "border-(--accent) bg-(--soft) text-(--accent)"
                    )}
                  >
                    {isHidden ? (
                      <EyeOff aria-hidden="true" className="h-3.5 w-3.5" />
                    ) : (
                      <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              );
            }

            const currentValue = Object.hasOwn(textOverrides, node.nodeKey)
              ? textOverrides[node.nodeKey]
              : (node.initialText ?? "");

            return (
              <div
                key={node.nodeKey}
                className="space-y-1 rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-(--text)">{node.label}</span>
                  <span className="shrink-0 rounded bg-(--surface) px-1.5 py-0.5 text-xs text-(--muted)">
                    &lt;text&gt;
                  </span>
                </div>
                <input
                  type="text"
                  aria-label={`${node.label} text`}
                  value={currentValue}
                  placeholder={labels.textLayerPlaceholder}
                  onChange={(e) =>
                    onChangeText(node.nodeKey, e.target.value, node.initialText ?? "")
                  }
                  className="w-full rounded-md border border-(--line) bg-(--surface) px-2 py-1 text-xs text-(--text) focus:border-(--accent) focus:outline-none"
                />
              </div>
            );
          })
        ) : hasFallbackOnly && fallbackNodes ? (
          fallbackNodes.map((node) => (
            <div
              key={`${node.index}-${node.label}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-xs"
            >
              <span className="truncate font-medium text-(--text)">{node.label}</span>
              <span className="shrink-0 rounded bg-(--surface) px-1.5 py-0.5 text-xs text-(--muted)">
                &lt;{node.tagName}&gt;
              </span>
            </div>
          ))
        ) : (
          <p className="text-xs text-(--muted)">{labels.noLayerNodes}</p>
        )}
      </div>
    </div>
  );
}
