"use client";

import React, { useMemo, useState } from "react";
import { Download, Eye, EyeOff, Layers } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { openSafeExternalUrl } from "@/lib/utils/xssProtection";
import type { StudioLayerAsset } from "@/types/image-gen";

export interface LayerStackPanelProps {
  layers: readonly StudioLayerAsset[];
  labels: {
    title: string;
    solo: string;
    showAll: string;
    backgroundTag: string;
    opacity: string;
    downloadLayer: string;
  };
}

/**
 * Interactive 3–6 RGBA decomposed layer inspector with visibility, solo, opacity, and checkerboard backdrop.
 */
export function LayerStackPanel({ layers, labels }: LayerStackPanelProps) {
  const [hiddenIndexes, setHiddenIndexes] = useState<ReadonlySet<number>>(() => new Set());
  const [opacities, setOpacities] = useState<Record<number, number>>({});
  const [soloIndex, setSoloIndex] = useState<number | null>(null);

  const visibleLayers = useMemo(() => {
    return layers.filter((layer) => {
      if (soloIndex !== null) return layer.index === soloIndex;
      return !hiddenIndexes.has(layer.index);
    });
  }, [hiddenIndexes, layers, soloIndex]);

  const toggleVisibility = (index: number) => {
    setSoloIndex(null);
    setHiddenIndexes((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  if (layers.length === 0) return null;

  return (
    <div className="flex flex-col gap-4 lg:flex-row w-full">
      {/* Composite Checkerboard Stage */}
      <div className="relative flex-1 min-h-[280px] overflow-hidden rounded-xl border border-(--line) bg-checkerboard flex items-center justify-center p-4">
        <img
          src={layers[0].url}
          alt={layers[0].label}
          className="invisible max-h-[55dvh] w-auto object-contain"
        />
        {visibleLayers.map((layer) => {
          const opacity = opacities[layer.index] ?? 100;
          return (
            <img
              key={layer.index}
              src={layer.url}
              alt={layer.label}
              style={{ opacity: opacity / 100 }}
              className="absolute inset-0 m-auto max-h-[55dvh] max-w-full object-contain pointer-events-none"
            />
          );
        })}
      </div>

      {/* Layer Controls List */}
      <div className="w-full lg:w-72 shrink-0 rounded-xl border border-(--line) bg-(--surface) p-3 space-y-2.5">
        <div className="flex items-center justify-between border-b border-(--line) pb-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--text)">
            <Layers aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
            {labels.title} ({layers.length})
          </span>
          {soloIndex !== null && (
            <button
              type="button"
              onClick={() => setSoloIndex(null)}
              className="text-xs font-medium text-(--accent) hover:underline"
            >
              {labels.showAll}
            </button>
          )}
        </div>

        <div className="space-y-2 max-h-80 overflow-y-auto custom-scrollbar pr-1">
          {layers.map((layer) => {
            const isVisible =
              soloIndex !== null ? soloIndex === layer.index : !hiddenIndexes.has(layer.index);
            const opacity = opacities[layer.index] ?? 100;
            return (
              <div
                key={layer.index}
                className={cn(
                  "rounded-lg border p-2 transition-colors space-y-1.5",
                  isVisible
                    ? "border-(--line) bg-(--raised)"
                    : "border-(--line)/50 bg-(--bg)/40 opacity-60"
                )}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleVisibility(layer.index)}
                    aria-label={layer.label}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)"
                  >
                    {isVisible ? (
                      <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff aria-hidden="true" className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-(--text)">{layer.label}</p>
                    {layer.isBackground && (
                      <span className="text-xs text-(--muted)">{labels.backgroundTag}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSoloIndex((s) => (s === layer.index ? null : layer.index))}
                    className={cn(
                      "rounded px-1.5 py-0.5 text-xs font-medium transition-colors",
                      soloIndex === layer.index
                        ? "bg-(--accent) text-(--on-accent)"
                        : "bg-(--surface) text-(--muted) hover:text-(--text)"
                    )}
                  >
                    {labels.solo}
                  </button>
                  <button
                    type="button"
                    onClick={() => openSafeExternalUrl(layer.url)}
                    title={labels.downloadLayer}
                    aria-label={`${labels.downloadLayer} ${layer.label}`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)"
                  >
                    <Download aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>

                <label className="flex items-center gap-2 text-xs text-(--muted)">
                  <span className="shrink-0">{labels.opacity}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={opacity}
                    onChange={(e) =>
                      setOpacities((prev) => ({
                        ...prev,
                        [layer.index]: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-(--accent)"
                  />
                  <span className="w-8 text-right tabular-nums">{opacity}%</span>
                </label>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
