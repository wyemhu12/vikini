"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode2,
  Layers,
  Loader2,
  Pencil,
  ScanEye,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  resolveImageModelDisplay,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import { formatDateShort } from "@/lib/utils/dateFormat";
import { openSafeExternalUrl } from "@/lib/utils/xssProtection";
import { cn } from "@/lib/utils/cn";
import type { GalleryImage } from "@/lib/features/gallery/galleryFilters";
import type { TranslationKey } from "@/lib/utils/translations";
import { LayerStackPanel } from "../../image-gen/components/LayerStackPanel";
import { SplitCompareSlider } from "../../image-gen/components/SplitCompareSlider";
import { SvgStageViewer } from "../../image-gen/components/SvgStageViewer";

export interface GalleryDetailDialogProps {
  image: GalleryImage | null;
  currentIndex: number;
  totalCount: number;
  deleting: string | null;
  language: string;
  t: (key: TranslationKey) => string;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onRemix: (prompt: string) => void;
  onOpenInStudio: (image: GalleryImage, mode: StudioMode) => void;
  onDelete: (id: string) => void;
}

/**
 * Upgraded Gallery detail lightbox supporting fresh asset re-signing, Layers, SVG, Split Compare, and Studio handoff.
 */
export function GalleryDetailDialog({
  image,
  currentIndex,
  totalCount,
  deleting,
  language,
  t,
  onClose,
  onPrev,
  onNext,
  onRemix,
  onOpenInStudio,
  onDelete,
}: GalleryDetailDialogProps) {
  const [freshDetail, setFreshDetail] = useState<GalleryImage | null>(null);
  const [cachedImage, setCachedImage] = useState<GalleryImage | null>(image);

  useEffect(() => {
    if (image) setCachedImage(image);
  }, [image]);

  useEffect(() => {
    if (!image?.id) {
      return;
    }
    let cancelled = false;
    setFreshDetail(null);
    fetch(`/api/gallery/${encodeURIComponent(image.id)}`)
      .then(async (res) => {
        if (!res.ok) return null;
        const json = (await res.json()) as { data?: { item?: GalleryImage } };
        return json.data?.item ?? null;
      })
      .then((item) => {
        if (!cancelled && item) setFreshDetail(item);
      })
      .catch(() => {
        // Keep cached grid metadata on transient detail fetch error
      });
    return () => {
      cancelled = true;
    };
  }, [image?.id]);

  const fallbackImage = image ?? cachedImage;
  const item = freshDetail && freshDetail.id === fallbackImage?.id ? freshDetail : fallbackImage;
  if (!item) return null;

  const modelInfo = resolveImageModelDisplay(item.model);
  const hasLayers = Boolean(item.layers && item.layers.length > 0);
  const isSvg = Boolean(item.svgAsset?.storagePath);
  const hasCompare = Boolean(item.sourceAsset?.url && item.url);

  return (
    <Dialog open={Boolean(image)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        hideCloseButton
        aria-describedby={undefined}
        className="max-w-7xl w-full max-h-[95dvh] p-0 gap-0 overflow-hidden border-(--line)"
      >
        <DialogTitle className="sr-only">{t("galleryImageDetails")}</DialogTitle>

        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 px-4 py-1.5 bg-(--overlay) backdrop-blur-sm rounded-full text-(--on-overlay)/85 text-xs font-medium border border-(--on-overlay)/15">
          {currentIndex + 1} / {totalCount}
        </div>

        <div className="absolute top-3 right-3 z-20 lg:hidden">
          <button
            type="button"
            onClick={onClose}
            aria-label={t("closeImageDetails") || "Close image details"}
            className="touch-target-44 inline-flex h-10 w-10 items-center justify-center rounded-full bg-(--overlay) backdrop-blur-md text-(--on-overlay)/90 hover:text-(--on-overlay) border border-(--on-overlay)/20 shadow-lg transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col lg:flex-row w-full max-h-[95dvh] overflow-hidden">
          {/* Interactive Asset Viewer */}
          <div className="flex-1 relative bg-(--overlay) flex items-center justify-center min-h-[360px] lg:min-h-[580px] p-6 overflow-y-auto group">
            {hasLayers ? (
              <LayerStackPanel
                layers={item.layers!}
                labels={{
                  title: t("studioLayersTitle"),
                  solo: t("studioLayerSolo"),
                  showAll: t("studioLayerShowAll"),
                  backgroundTag: t("studioLayerBackground"),
                  opacity: t("studioLayerOpacity"),
                  downloadLayer: t("studioDownload"),
                }}
              />
            ) : isSvg ? (
              <SvgStageViewer
                messageId={item.id}
                previewImageUrl={item.url || undefined}
                svgAsset={item.svgAsset}
                alt={item.prompt}
                labels={{
                  previewRaster: t("studioSvgRasterPreview"),
                  previewVector: t("studioSvgVectorPreview"),
                  downloadSvg: t("studioDownloadSvg"),
                  layersTitle: t("studioSvgLayerTree"),
                  loadingSvg: t("loading"),
                  loadFailed: t("studioSvgLoadFailed"),
                  noLayerNodes: t("studioSvgNoLayers"),
                }}
              />
            ) : hasCompare ? (
              <SplitCompareSlider
                beforeUrl={item.sourceAsset!.url}
                afterUrl={item.url}
                beforeLabel={t("studioCompareBefore")}
                afterLabel={t("studioCompareAfter")}
                alt={item.prompt}
                hasAlpha={item.hasAlpha}
                className="w-full max-w-3xl"
              />
            ) : (
              <img
                src={item.url}
                alt={item.prompt}
                className={cn(
                  "max-h-[75dvh] max-w-full object-contain rounded-lg",
                  item.hasAlpha && "bg-checkerboard"
                )}
              />
            )}

            {currentIndex > 0 && (
              <button
                type="button"
                aria-label={t("previousImage")}
                onClick={(e) => {
                  e.stopPropagation();
                  onPrev();
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-(--overlay) text-(--on-overlay) border border-(--on-overlay)/20 shadow-lg opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100"
              >
                <ChevronLeft aria-hidden="true" className="w-5 h-5" />
              </button>
            )}

            {currentIndex < totalCount - 1 && (
              <button
                type="button"
                aria-label={t("nextImage")}
                onClick={(e) => {
                  e.stopPropagation();
                  onNext();
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-(--overlay) text-(--on-overlay) border border-(--on-overlay)/20 shadow-lg opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100"
              >
                <ChevronRight aria-hidden="true" className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Metadata & Actions Sidebar */}
          <div className="w-full lg:w-84 p-5 flex flex-col border-l border-(--line) bg-(--surface) max-h-[95dvh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base text-(--text)">{t("galleryImageDetails")}</h3>
              <button
                type="button"
                onClick={onClose}
                aria-label={t("closeImageDetails") || "Close image details"}
                className="hidden lg:inline-flex items-center justify-center p-2 hover:bg-(--raised-hover) rounded-full text-(--muted) hover:text-(--text) transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <X aria-hidden="true" className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-(--muted)">{t("galleryPrompt")}</label>
                <p className="text-xs leading-relaxed p-3 rounded-lg bg-(--raised) border border-(--line) text-(--text)">
                  {item.prompt}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="block font-semibold text-(--muted)">{t("galleryModel")}</span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1">
                    <span className="text-(--text)">{modelInfo.label}</span>
                    {modelInfo.isLegacy && (
                      <span className="rounded bg-(--raised) border border-(--line) px-1.5 py-0.5 text-xs text-(--muted)">
                        {t("galleryLegacyBadge")}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <span className="block font-semibold text-(--muted)">{t("galleryDate")}</span>
                  <span className="mt-0.5 block text-(--text)">
                    {formatDateShort(item.createdAt, language === "vi" ? "vi-VN" : "en-US")}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold text-(--muted)">{t("galleryRatio")}</span>
                  <span className="mt-0.5 block text-(--text)">{item.aspectRatio || "1:1"}</span>
                </div>
                {item.resolution && (
                  <div>
                    <span className="block font-semibold text-(--muted)">
                      {t("galleryResolution")}
                    </span>
                    <span className="mt-0.5 block text-(--text)">{item.resolution}</span>
                  </div>
                )}
              </div>

              {/* Open in Studio Handoff */}
              {item.storagePath && item.url && (
                <div className="space-y-2 border-t border-(--line) pt-3">
                  <span className="block text-xs font-semibold text-(--muted)">
                    {t("galleryOpenInStudio")}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(item, "edit_mask")}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-(--line) bg-(--raised) py-1.5 px-2 text-xs font-medium text-(--text) hover:border-(--accent)"
                    >
                      <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("studioModeEditMask")}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(item, "upscale")}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-(--line) bg-(--raised) py-1.5 px-2 text-xs font-medium text-(--text) hover:border-(--accent)"
                    >
                      <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("studioModeUpscale")}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(item, "layers")}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-(--line) bg-(--raised) py-1.5 px-2 text-xs font-medium text-(--text) hover:border-(--accent)"
                    >
                      <Layers aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("studioModeLayers")}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(item, "perception")}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-(--line) bg-(--raised) py-1.5 px-2 text-xs font-medium text-(--text) hover:border-(--accent)"
                    >
                      <ScanEye aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("studioModePerception")}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-4 mt-4 border-t border-(--line) space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                {item.url && (
                  <button
                    type="button"
                    onClick={() => openSafeExternalUrl(item.url)}
                    className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-xs font-medium"
                  >
                    <Download aria-hidden="true" className="w-3.5 h-3.5" /> {t("studioDownload")}
                  </button>
                )}
                {item.svgAsset?.downloadUrl && (
                  <button
                    type="button"
                    onClick={() => openSafeExternalUrl(item.svgAsset!.downloadUrl)}
                    className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-xs font-medium"
                  >
                    <FileCode2 aria-hidden="true" className="w-3.5 h-3.5" />{" "}
                    {t("studioDownloadSvg")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRemix(item.prompt)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-(--accent) text-(--on-accent) hover:brightness-110 text-xs font-bold",
                    !item.url && !item.svgAsset?.downloadUrl && "col-span-2"
                  )}
                >
                  <Sparkles aria-hidden="true" className="w-3.5 h-3.5" /> {t("galleryRemix")}
                </button>
              </div>

              <button
                type="button"
                onClick={() => onDelete(item.id)}
                disabled={deleting === item.id}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-(--danger) hover:bg-(--danger)/10 border border-(--danger)/30 text-xs font-medium disabled:opacity-50"
              >
                {deleting === item.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <Trash2 aria-hidden="true" className="w-3.5 h-3.5" /> {t("galleryDeleteImage")}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
