"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Download, FileCode2, Loader2 } from "lucide-react";
import {
  applySvgEdits,
  extractEditableSvgNodes,
  triggerSvgBlobDownload,
} from "@/lib/features/image-gen/svgEditorHelpers";
import { cn } from "@/lib/utils/cn";
import { openSafeExternalUrl } from "@/lib/utils/xssProtection";
import type { StudioSvgAsset } from "@/types/image-gen";
import { SvgLayerEditorSidebar, type SvgFallbackLayerNode } from "./SvgLayerEditorSidebar";

interface SvgApiResponseData {
  sanitizedSvg: string;
  layerTree: SvgFallbackLayerNode[];
  downloadUrl?: string;
}

export interface SvgStageViewerProps {
  messageId?: string;
  previewImageUrl?: string;
  svgAsset?: StudioSvgAsset;
  alt: string;
  labels: {
    previewRaster: string;
    previewVector: string;
    downloadSvg: string;
    layersTitle: string;
    loadingSvg: string;
    loadFailed: string;
    noLayerNodes: string;
    resetEdit?: string;
    hideLayer?: string;
    showLayer?: string;
    textLayerPlaceholder?: string;
    editedBadge?: string;
  };
}

function encodeSvgDataUrl(sanitizedSvg: string): string {
  const utf8Bytes = new TextEncoder().encode(sanitizedSvg);
  let binary = "";
  for (let i = 0; i < utf8Bytes.length; i++) {
    binary += String.fromCharCode(utf8Bytes[i]);
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

/**
 * Displays sanitized Layered SVG previews via CSP-safe data URLs alongside interactive <g>/<text> editing.
 */
export function SvgStageViewer({
  messageId,
  previewImageUrl,
  svgAsset,
  alt,
  labels,
}: SvgStageViewerProps) {
  const [svgData, setSvgData] = useState<SvgApiResponseData | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"vector" | "raster">(
    previewImageUrl ? "raster" : "vector"
  );
  const [hiddenGroupKeys, setHiddenGroupKeys] = useState<Set<string>>(() => new Set());
  const [textOverrides, setTextOverrides] = useState<Record<string, string>>({});

  useEffect(() => {
    setViewMode(previewImageUrl ? "raster" : "vector");
  }, [messageId, previewImageUrl]);

  useEffect(() => {
    setHiddenGroupKeys(new Set());
    setTextOverrides({});
  }, [messageId]);

  useEffect(() => {
    if (!messageId || !svgAsset?.storagePath) {
      setSvgData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    fetch(`/api/image-studio/svg/${encodeURIComponent(messageId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { data?: SvgApiResponseData };
        if (!cancelled && json.data) setSvgData(json.data);
      })
      .catch(() => {
        if (!cancelled) setErrorMsg(labels.loadFailed);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [labels.loadFailed, messageId, svgAsset?.storagePath]);

  const editableNodes = useMemo(
    () => (svgData?.sanitizedSvg ? extractEditableSvgNodes(svgData.sanitizedSvg) : []),
    [svgData?.sanitizedSvg]
  );

  const hasEdits = hiddenGroupKeys.size > 0 || Object.keys(textOverrides).length > 0;

  const appliedEdit = useMemo(() => {
    if (!svgData?.sanitizedSvg) return null;
    return applySvgEdits(svgData.sanitizedSvg, { hiddenGroupKeys, textOverrides });
  }, [hiddenGroupKeys, svgData?.sanitizedSvg, textOverrides]);

  const vectorDataUrl =
    appliedEdit?.dataUri || (svgData?.sanitizedSvg ? encodeSvgDataUrl(svgData.sanitizedSvg) : "");
  const activeSrc =
    viewMode === "raster" && previewImageUrl ? previewImageUrl : vectorDataUrl || previewImageUrl;
  const resolvedDownloadUrl = svgData?.downloadUrl || svgAsset?.downloadUrl;
  const canDownload = Boolean(resolvedDownloadUrl) || Boolean(appliedEdit?.sanitizedSvg);

  const handleToggleGroup = (nodeKey: string) => {
    setHiddenGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(nodeKey)) {
        next.delete(nodeKey);
      } else {
        next.add(nodeKey);
      }
      return next;
    });
    setViewMode("vector");
  };

  const handleChangeText = (nodeKey: string, value: string, initialText: string) => {
    setTextOverrides((prev) => {
      const next = { ...prev };
      if (value === initialText) {
        delete next[nodeKey];
      } else {
        next[nodeKey] = value;
      }
      return next;
    });
    setViewMode("vector");
  };

  const handleResetEdits = () => {
    setHiddenGroupKeys(new Set());
    setTextOverrides({});
  };

  const handleDownload = () => {
    if (hasEdits && appliedEdit?.sanitizedSvg) {
      const filename = messageId ? `vikini-${messageId}-edited.svg` : "vikini-edited.svg";
      triggerSvgBlobDownload(appliedEdit.sanitizedSvg, filename);
      return;
    }
    if (resolvedDownloadUrl) {
      openSafeExternalUrl(resolvedDownloadUrl);
      return;
    }
    if (appliedEdit?.sanitizedSvg) {
      triggerSvgBlobDownload(appliedEdit.sanitizedSvg, "vikini-vector.svg");
    }
  };

  const totalLayerCount =
    editableNodes.length || svgData?.layerTree.length || svgAsset?.layerCount || 0;

  return (
    <div className="flex flex-col gap-4 lg:flex-row w-full">
      <div className="flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full border border-(--line) bg-(--surface) p-0.5">
              {previewImageUrl && (
                <button
                  type="button"
                  onClick={() => setViewMode("raster")}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                    viewMode === "raster"
                      ? "bg-(--accent) text-(--on-accent)"
                      : "text-(--muted) hover:text-(--text)"
                  )}
                >
                  {labels.previewRaster}
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewMode("vector")}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  viewMode === "vector"
                    ? "bg-(--accent) text-(--on-accent)"
                    : "text-(--muted) hover:text-(--text)"
                )}
              >
                {labels.previewVector}
              </button>
            </div>
            {hasEdits && (
              <span className="rounded-full border border-(--accent)/35 bg-(--soft) px-2 py-0.5 text-xs font-medium text-(--accent)">
                {labels.editedBadge ?? "Edited"}
              </span>
            )}
          </div>

          {canDownload && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-full bg-(--accent) px-3 py-1.5 text-xs font-semibold text-(--on-accent) hover:brightness-110 transition-[filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100"
            >
              <Download aria-hidden="true" className="h-3.5 w-3.5" />
              {labels.downloadSvg}
            </button>
          )}
        </div>

        <div className="min-h-[280px] rounded-xl border border-(--line) bg-checkerboard flex items-center justify-center p-4">
          {loading && !activeSrc ? (
            <div className="flex items-center gap-2 text-xs text-(--muted)">
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              {labels.loadingSvg}
            </div>
          ) : errorMsg && !activeSrc ? (
            <p className="text-xs text-(--danger)">{errorMsg}</p>
          ) : activeSrc ? (
            <img src={activeSrc} alt={alt} className="max-h-[55dvh] max-w-full object-contain" />
          ) : (
            <FileCode2 aria-hidden="true" className="h-10 w-10 text-(--muted)" />
          )}
        </div>
      </div>

      <SvgLayerEditorSidebar
        editableNodes={editableNodes}
        fallbackNodes={svgData?.layerTree}
        totalLayerCount={totalLayerCount}
        hiddenGroupKeys={hiddenGroupKeys}
        textOverrides={textOverrides}
        hasEdits={hasEdits}
        onToggleGroup={handleToggleGroup}
        onChangeText={handleChangeText}
        onReset={handleResetEdits}
        labels={{
          layersTitle: labels.layersTitle,
          noLayerNodes: labels.noLayerNodes,
          resetEdit: labels.resetEdit ?? "Reset",
          hideLayer: labels.hideLayer ?? "Hide",
          showLayer: labels.showLayer ?? "Show",
          textLayerPlaceholder: labels.textLayerPlaceholder ?? "Text",
        }}
      />
    </div>
  );
}
