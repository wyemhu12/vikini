"use client";

import React from "react";
import { FileCode2, Heart, Layers, ScanEye, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { StudioImageRecord } from "@/types/image-gen";

export interface StudioFilmstripProps {
  images: readonly StudioImageRecord[];
  activeId?: string;
  onSelect: (image: StudioImageRecord, index: number) => void;
  onToggleFavorite: (image: StudioImageRecord) => void;
  labels: {
    filmstripLabel: string;
    favorite: string;
    svgLabel: string;
  };
}

/**
 * Horizontal project history rail below/beside stage for instant active item switching.
 */
export function StudioFilmstrip({
  images,
  activeId,
  onSelect,
  onToggleFavorite,
  labels,
}: StudioFilmstripProps) {
  if (images.length === 0) return null;

  return (
    <div
      role="region"
      aria-label={labels.filmstripLabel}
      className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar"
    >
      {images.map((image, idx) => {
        const isActive = activeId ? image.id === activeId : idx === 0;
        const isSvgOnly = Boolean(
          image.hasSvgOnlyPreview || (!image.url && image.svgAsset?.storagePath)
        );
        return (
          <div
            key={image.id || `${image.url}-${idx}`}
            className={cn(
              "group relative shrink-0 w-16 h-16 rounded-lg border overflow-hidden transition-colors",
              isActive
                ? "border-(--accent) ring-2 ring-(--accent)/30"
                : "border-(--line) hover:border-(--accent)/60",
              image.hasAlpha ? "bg-checkerboard" : "bg-(--raised)"
            )}
          >
            <button
              type="button"
              onClick={() => onSelect(image, idx)}
              aria-label={image.prompt}
              aria-current={isActive ? "true" : undefined}
              className="h-full w-full block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              {isSvgOnly ? (
                <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-xs font-semibold text-(--accent)">
                  <FileCode2 aria-hidden="true" className="h-4 w-4" />
                  SVG
                </span>
              ) : (
                <img
                  src={image.url}
                  alt={image.prompt}
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              )}
            </button>

            {/* Mode micro-indicator */}
            {(image.layers?.length || image.perception?.type || image.svgAsset) && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1 left-1 rounded bg-(--overlay) p-0.5 text-(--on-overlay)"
              >
                {image.layers?.length ? (
                  <Layers className="h-3 w-3" />
                ) : image.perception?.type ? (
                  <ScanEye className="h-3 w-3" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
              </span>
            )}

            {image.id && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(image);
                }}
                aria-label={labels.favorite}
                className={cn(
                  "absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-(--overlay) transition-opacity",
                  image.isFavorite
                    ? "opacity-100 text-(--danger)"
                    : "opacity-0 group-hover:opacity-100 text-(--on-overlay)"
                )}
              >
                <Heart
                  aria-hidden="true"
                  className={cn("h-3 w-3", image.isFavorite && "fill-current")}
                />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
