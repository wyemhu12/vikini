"use client";

import React, { useEffect, useState } from "react";
import { Download, FileCode2, Layers, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { openSafeExternalUrl } from "@/lib/utils/xssProtection";
import type { StudioSvgAsset } from "@/types/image-gen";

interface SvgLayerTreeNode {
  index: number;
  tagName: "g" | "text";
  id?: string;
  label: string;
}

interface SvgApiResponseData {
  sanitizedSvg: string;
  layerTree: SvgLayerTreeNode[];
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
 * Displays sanitized Layered SVG previews via CSP-safe data URLs alongside extracted <g>/<text> layer tree.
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

  useEffect(() => {
    setViewMode(previewImageUrl ? "raster" : "vector");
  }, [messageId, previewImageUrl]);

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

  const vectorDataUrl = svgData?.sanitizedSvg ? encodeSvgDataUrl(svgData.sanitizedSvg) : "";
  const activeSrc =
    viewMode === "raster" && previewImageUrl ? previewImageUrl : vectorDataUrl || previewImageUrl;
  const resolvedDownloadUrl = svgData?.downloadUrl || svgAsset?.downloadUrl;

  return (
    <div className="flex flex-col gap-4 lg:flex-row w-full">
      <div className="flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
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

          {resolvedDownloadUrl && (
            <button
              type="button"
              onClick={() => openSafeExternalUrl(resolvedDownloadUrl)}
              className="inline-flex items-center gap-1.5 rounded-full bg-(--accent) px-3 py-1.5 text-xs font-semibold text-(--on-accent) hover:brightness-110 transition-[filter]"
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
            <img src={activeSrc} alt={alt} className="max-h-[55vh] max-w-full object-contain" />
          ) : (
            <FileCode2 aria-hidden="true" className="h-10 w-10 text-(--muted)" />
          )}
        </div>
      </div>

      {/* Extracted SVG Layer Tree */}
      <div className="w-full lg:w-64 shrink-0 rounded-xl border border-(--line) bg-(--surface) p-3 space-y-2">
        <div className="flex items-center gap-1.5 border-b border-(--line) pb-2 text-xs font-semibold text-(--text)">
          <Layers aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
          {labels.layersTitle} ({svgData?.layerTree.length ?? svgAsset?.layerCount ?? 0})
        </div>
        <div className="space-y-1.5 max-h-72 overflow-y-auto custom-scrollbar pr-1">
          {svgData?.layerTree && svgData.layerTree.length > 0 ? (
            svgData.layerTree.map((node) => (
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
    </div>
  );
}
