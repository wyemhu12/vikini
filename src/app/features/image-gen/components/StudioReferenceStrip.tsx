"use client";

import React from "react";
import { Film, FileText, X } from "lucide-react";
import { getStableFileKey } from "@/lib/features/files/uploadPresentation";
import { getStudioMediaKind } from "@/lib/features/image-gen/studioMediaValidation";
import type { StudioMode } from "@/lib/features/image-gen/modelCapabilities";
import { useLanguage } from "../../chat/hooks/useLanguage";

export interface StudioReferenceStripProps {
  mode: StudioMode;
  sourcePreviewUrl?: string | null;
  onClearSourceImage?: () => void;
  referenceImages: File[];
  thumbMap: Record<string, string>;
  onReferenceImagesChange: (files: File[]) => void;
}

function formatCompactBytes(size: number): string {
  if (size >= 1024 * 1024) {
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

/**
 * Renders attached base image, multi-modal references (image/PDF/Video chips), and upscale queue count.
 */
export function StudioReferenceStrip({
  mode,
  sourcePreviewUrl,
  onClearSourceImage,
  referenceImages,
  thumbMap,
  onReferenceImagesChange,
}: StudioReferenceStripProps) {
  const { t } = useLanguage();
  const upscaleCount = (sourcePreviewUrl ? 1 : 0) + referenceImages.length;

  if (!sourcePreviewUrl && referenceImages.length === 0) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      {mode === "upscale" && upscaleCount > 1 && (
        <div className="inline-flex items-center gap-1.5 rounded-full border border-(--accent)/35 bg-(--soft) px-2.5 py-0.5 text-xs font-medium text-(--accent)">
          <span>{t("studioBatchUpscaleQueue").replace("{count}", String(upscaleCount))}</span>
        </div>
      )}

      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {sourcePreviewUrl && (
          <div className="relative shrink-0 h-14 w-14 rounded-lg border border-(--accent) overflow-hidden bg-(--raised)">
            <img src={sourcePreviewUrl} alt="Source" className="h-full w-full object-cover" />
            <span className="absolute bottom-0 inset-x-0 bg-(--overlay) px-1 text-center text-xs text-(--on-overlay) truncate">
              {t("studioBaseTag")}
            </span>
            {onClearSourceImage && (
              <button
                type="button"
                onClick={onClearSourceImage}
                aria-label={t("studioRemoveRef")}
                className="absolute top-0.5 right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-(--overlay) text-(--on-overlay)"
              >
                <X aria-hidden="true" className="h-3 w-3" />
              </button>
            )}
          </div>
        )}

        {referenceImages.map((file, idx) => {
          const key = getStableFileKey(file);
          const kind = getStudioMediaKind(file);
          const thumbUrl = kind === "image" ? thumbMap[key] : undefined;

          if (kind === "pdf" || kind === "video") {
            const Icon = kind === "pdf" ? FileText : Film;
            const kindLabel = kind === "pdf" ? "PDF" : t("studioVideoBadge");
            return (
              <div
                key={key}
                className="relative flex h-14 shrink-0 items-center gap-2 rounded-lg border border-(--line) bg-(--raised) pl-2.5 pr-7 py-1.5"
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-(--accent)" />
                <div className="min-w-0 max-w-[130px]">
                  <p className="truncate text-xs font-medium text-(--text)">{file.name}</p>
                  <p className="text-xs text-(--muted)">
                    {kindLabel} · {formatCompactBytes(file.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onReferenceImagesChange(referenceImages.filter((_, i) => i !== idx))
                  }
                  aria-label={t("studioRemoveRef")}
                  className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-(--surface) text-(--muted) hover:text-(--text)"
                >
                  <X aria-hidden="true" className="h-3 w-3" />
                </button>
              </div>
            );
          }

          return (
            <div
              key={key}
              className="relative shrink-0 h-14 w-14 rounded-lg border border-(--line) overflow-hidden bg-(--raised)"
            >
              {thumbUrl ? (
                <img src={thumbUrl} alt={file.name} className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-xs text-(--muted)">
                  #{idx + 1}
                </span>
              )}
              <button
                type="button"
                onClick={() => onReferenceImagesChange(referenceImages.filter((_, i) => i !== idx))}
                aria-label={t("studioRemoveRef")}
                className="absolute top-0.5 right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-(--overlay) text-(--on-overlay)"
              >
                <X aria-hidden="true" className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
