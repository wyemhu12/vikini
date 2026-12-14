"use client";

import React from "react";
import {
  ArrowUpRight,
  Download,
  Expand,
  Layers,
  Paintbrush,
  Pencil,
  RefreshCcw,
  ScanEye,
  SplitSquareHorizontal,
  Trash2,
} from "lucide-react";
import {
  resolveImageModelDisplay,
  type LayersPreset,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import { openSafeExternalUrl } from "@/lib/utils/xssProtection";
import { cn } from "@/lib/utils/cn";
import type { StudioImageRecord } from "@/types/image-gen";
import { useLanguage } from "../../chat/hooks/useLanguage";

export interface StudioStageToolbarProps {
  activeImage: StudioImageRecord;
  activeIndex: number;
  mode: StudioMode;
  layersPreset: LayersPreset;
  nb3Unlocked: boolean;
  maskActive: boolean;
  markupActive: boolean;
  hasSourceCompare: boolean;
  showSplitCompare: boolean;
  onToggleMaskActive: () => void;
  onToggleMarkupActive: () => void;
  onToggleSplitCompare: () => void;
  onSendToMode: (image: StudioImageRecord, targetMode: StudioMode) => void;
  onVariation: (image: StudioImageRecord) => void;
  onOpenLightbox: (index: number) => void;
  onDeleteRequest: (id: string) => void;
}

/**
 * Top metadata pills and quick actions bar inside StudioStage.
 */
export function StudioStageToolbar({
  activeImage,
  activeIndex,
  mode,
  layersPreset,
  nb3Unlocked,
  maskActive,
  markupActive,
  hasSourceCompare,
  showSplitCompare,
  onToggleMaskActive,
  onToggleMarkupActive,
  onToggleSplitCompare,
  onSendToMode,
  onVariation,
  onOpenLightbox,
  onDeleteRequest,
}: StudioStageToolbarProps) {
  const { t } = useLanguage();
  const isMarkupMode = mode === "layers" && layersPreset === "visual_markup_cutout";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
      <div className="flex flex-wrap items-center gap-1.5">
        {activeImage.model && (
          <span className="rounded-full bg-(--soft) px-2.5 py-0.5 text-xs font-semibold text-(--accent) border border-(--accent)/30">
            {resolveImageModelDisplay(activeImage.model).label}
          </span>
        )}
        {activeImage.resolution && (
          <span className="rounded-full bg-(--raised) px-2.5 py-0.5 text-xs font-medium text-(--text) border border-(--line)">
            {activeImage.resolution}
          </span>
        )}
        {activeImage.customDimensions ? (
          <span className="rounded-full bg-(--raised) px-2.5 py-0.5 text-xs font-medium text-(--accent) border border-(--accent)/30">
            {activeImage.customDimensions.width}×{activeImage.customDimensions.height}
          </span>
        ) : (
          activeImage.aspectRatio && (
            <span className="rounded-full bg-(--raised) px-2.5 py-0.5 text-xs font-medium text-(--muted) border border-(--line)">
              {activeImage.aspectRatio}
            </span>
          )
        )}
        {activeImage.mimeType && (
          <span className="rounded-full bg-(--raised) px-2.5 py-0.5 text-xs font-medium text-(--muted) border border-(--line)">
            {activeImage.mimeType === "image/jpeg" ? "JPEG" : "PNG"}
          </span>
        )}
        {activeImage.upscaleTotal && activeImage.upscaleTotal > 1 && (
          <span className="rounded-full bg-(--soft) px-2.5 py-0.5 text-xs font-medium text-(--accent) border border-(--accent)/30">
            {(activeImage.upscaleIndex ?? 0) + 1}/{activeImage.upscaleTotal}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {mode === "edit_mask" && activeImage.url && nb3Unlocked && (
          <button
            type="button"
            onClick={onToggleMaskActive}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              maskActive
                ? "border-(--accent) bg-(--accent) text-(--on-accent)"
                : "border-(--line) bg-(--raised) text-(--text) hover:border-(--accent)"
            )}
          >
            <Paintbrush aria-hidden="true" className="h-3.5 w-3.5" />
            {t("studioDrawMask")}
          </button>
        )}

        {isMarkupMode && activeImage.url && nb3Unlocked && (
          <button
            type="button"
            onClick={onToggleMarkupActive}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              markupActive
                ? "border-(--accent) bg-(--accent) text-(--on-accent)"
                : "border-(--line) bg-(--raised) text-(--text) hover:border-(--accent)"
            )}
          >
            <Paintbrush aria-hidden="true" className="h-3.5 w-3.5" />
            {t("studioDrawMarkup")}
          </button>
        )}

        {hasSourceCompare && (
          <button
            type="button"
            onClick={onToggleSplitCompare}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              showSplitCompare
                ? "border-(--accent) bg-(--soft) text-(--accent)"
                : "border-(--line) bg-(--raised) text-(--text) hover:border-(--accent)"
            )}
          >
            <SplitSquareHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
            {t("studioCompareSplit")}
          </button>
        )}

        {activeImage.storagePath && (
          <>
            <button
              type="button"
              onClick={() => onSendToMode(activeImage, "edit_mask")}
              className="inline-flex items-center gap-1 rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--text) hover:border-(--accent)"
            >
              <Pencil aria-hidden="true" className="h-3 w-3" />
              {t("studioEdit")}
            </button>
            <button
              type="button"
              disabled={!nb3Unlocked}
              title={!nb3Unlocked ? t("studioLockedNb3Reason") : undefined}
              onClick={() => onSendToMode(activeImage, "upscale")}
              className="inline-flex items-center gap-1 rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--text) hover:border-(--accent) disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
              {t("studioModeUpscale")}
            </button>
            <button
              type="button"
              disabled={!nb3Unlocked}
              title={!nb3Unlocked ? t("studioLockedNb3Reason") : undefined}
              onClick={() => onSendToMode(activeImage, "layers")}
              className="inline-flex items-center gap-1 rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--text) hover:border-(--accent) disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Layers aria-hidden="true" className="h-3 w-3" />
              {t("studioModeLayers")}
            </button>
            <button
              type="button"
              disabled={!nb3Unlocked}
              title={!nb3Unlocked ? t("studioLockedNb3Reason") : undefined}
              onClick={() => onSendToMode(activeImage, "perception")}
              className="inline-flex items-center gap-1 rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--text) hover:border-(--accent) disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <ScanEye aria-hidden="true" className="h-3 w-3" />
              {t("studioModePerception")}
            </button>
          </>
        )}

        {activeImage.url && (
          <>
            <button
              type="button"
              onClick={() => onVariation(activeImage)}
              aria-label={t("studioVariation")}
              title={t("studioVariation")}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
            >
              <RefreshCcw aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => openSafeExternalUrl(activeImage.url)}
              aria-label={t("studioDownload")}
              title={t("studioDownload")}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
            >
              <Download aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenLightbox(activeIndex)}
              aria-label={t("imageFullscreen")}
              title={t("imageFullscreen")}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
            >
              <Expand aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </>
        )}

        {activeImage.id && (
          <button
            type="button"
            onClick={() => onDeleteRequest(activeImage.id!)}
            aria-label={t("galleryDeleteImage")}
            title={t("galleryDeleteImage")}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-(--line) bg-(--raised) text-(--danger) hover:bg-(--danger)/10"
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
