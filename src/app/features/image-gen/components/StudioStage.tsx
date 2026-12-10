"use client";

import React, { useState } from "react";
import {
  ArrowUpRight,
  Download,
  Expand,
  Layers,
  Loader2,
  Paintbrush,
  Pencil,
  RefreshCcw,
  ScanEye,
  SplitSquareHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  IMAGE_TEMPLATES,
  TEMPLATE_PREVIEW_DIMENSIONS,
  type ImageTemplate,
} from "@/lib/features/image-gen/templates";
import {
  resolveImageModelDisplay,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import { openSafeExternalUrl } from "@/lib/utils/xssProtection";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { StudioImageRecord } from "@/types/image-gen";
import type { useMaskCanvas } from "./hooks/useMaskCanvas";
import { GroundingCitationsCard } from "./GroundingCitationsCard";
import { LayerStackPanel } from "./LayerStackPanel";
import { MaskCanvasOverlay } from "./MaskCanvasOverlay";
import { SplitCompareSlider } from "./SplitCompareSlider";
import { StudioFilmstrip } from "./StudioFilmstrip";
import { StudioPreviewImage } from "./StudioPreviewImage";
import { SvgStageViewer } from "./SvgStageViewer";

export interface StudioStageProps {
  images: readonly StudioImageRecord[];
  activeImage: StudioImageRecord | null;
  mode: StudioMode;
  nb3Unlocked: boolean;
  generating: boolean;
  generatingLabel: string | null;
  maskController: ReturnType<typeof useMaskCanvas>;
  maskActive: boolean;
  onToggleMaskActive: () => void;
  onMaskDimensionsReady: (dims: { width: number; height: number }) => void;
  onSelectImage: (image: StudioImageRecord, index: number) => void;
  onOpenLightbox: (index: number) => void;
  onSelectTemplate: (template: ImageTemplate) => void;
  onSendToMode: (image: StudioImageRecord, targetMode: StudioMode) => void;
  onVariation: (image: StudioImageRecord) => void;
  onToggleFavorite: (image: StudioImageRecord) => void;
  onDeleteRequest: (id: string) => void;
}

/**
 * Central Canvas-First Studio stage hosting templates, loading skeleton, interactive result viewers, and filmstrip.
 */
export function StudioStage({
  images,
  activeImage,
  mode,
  nb3Unlocked,
  generating,
  generatingLabel,
  maskController,
  maskActive,
  onToggleMaskActive,
  onMaskDimensionsReady,
  onSelectImage,
  onOpenLightbox,
  onSelectTemplate,
  onSendToMode,
  onVariation,
  onToggleFavorite,
  onDeleteRequest,
}: StudioStageProps) {
  const { t, language } = useLanguage();
  const [compareMode, setCompareMode] = useState(false);

  const activeIndex = activeImage
    ? Math.max(
        0,
        images.findIndex((i) => i.id === activeImage.id)
      )
    : 0;
  const isSvg = Boolean(activeImage?.svgAsset?.storagePath);
  const hasLayers = Boolean(activeImage?.layers && activeImage.layers.length > 0);
  const hasSourceCompare = Boolean(activeImage?.sourceAsset?.url && activeImage?.url);
  const showSplitCompare =
    hasSourceCompare && (compareMode || activeImage?.studioMode === "perception");
  const canPaintMask = mode === "edit_mask" && maskActive && Boolean(activeImage?.url);

  return (
    <div className="flex flex-1 flex-col gap-3 min-h-0 overflow-y-auto px-3 py-4 md:px-6 custom-scrollbar">
      {/* Main Stage Viewport */}
      <div className="flex-1 flex flex-col items-center justify-center rounded-2xl border border-(--line) bg-(--surface) p-4 md:p-6 shadow-sm min-h-[320px]">
        {generating ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-(--soft) text-(--accent)">
              <Loader2 aria-hidden="true" className="h-7 w-7 animate-spin" />
            </div>
            <p className="text-sm font-medium text-(--text)">
              {generatingLabel || t("studioGenerating")}
            </p>
            <p className="text-xs text-(--muted)">{t("studioGeneratingHint")}</p>
          </div>
        ) : !activeImage ? (
          <div className="w-full max-w-4xl space-y-5">
            <div className="text-center space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-(--accent)/30 bg-(--soft) px-3 py-1 text-xs font-semibold text-(--accent)">
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                {t("studioEmptyBadge")}
              </span>
              <h2 className="text-lg font-semibold text-(--text)">{t("studioEmptyTitle")}</h2>
              <p className="text-xs text-(--muted)">{t("studioEmptyDesc")}</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {IMAGE_TEMPLATES.slice(0, 6).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onSelectTemplate(tpl)}
                  className="group flex flex-col overflow-hidden rounded-xl border border-(--line) bg-(--raised) text-left transition-colors hover:border-(--accent) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  <StudioPreviewImage
                    src={tpl.previewUrl}
                    alt={language === "vi" ? tpl.name.vi : tpl.name.en}
                    width={TEMPLATE_PREVIEW_DIMENSIONS.width}
                    height={TEMPLATE_PREVIEW_DIMENSIONS.height}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    showErrorIcon
                    containerClassName="aspect-4/3 w-full bg-(--surface)"
                    imgClassName="h-full w-full object-cover group-hover:scale-105"
                  />
                  <div className="p-2.5 space-y-0.5">
                    <p className="text-xs font-semibold text-(--text) truncate">
                      {language === "vi" ? tpl.name.vi : tpl.name.en}
                    </p>
                    <p className="text-xs text-(--muted) line-clamp-2">
                      {language === "vi" ? tpl.description.vi : tpl.description.en}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="w-full max-w-5xl flex flex-col items-center gap-4">
            {/* Top Meta & Quick Actions */}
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
                {activeImage.aspectRatio && (
                  <span className="rounded-full bg-(--raised) px-2.5 py-0.5 text-xs font-medium text-(--muted) border border-(--line)">
                    {activeImage.aspectRatio}
                  </span>
                )}
                {activeImage.mimeType && (
                  <span className="rounded-full bg-(--raised) px-2.5 py-0.5 text-xs font-medium text-(--muted) border border-(--line)">
                    {activeImage.mimeType === "image/jpeg" ? "JPEG" : "PNG"}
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

                {hasSourceCompare && (
                  <button
                    type="button"
                    onClick={() => setCompareMode((v) => !v)}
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

            {/* Interactive Viewer */}
            {canPaintMask ? (
              <MaskCanvasOverlay
                imageUrl={activeImage.url}
                alt={activeImage.prompt}
                tool={maskController.tool}
                onToolChange={maskController.setTool}
                brushSizePx={maskController.brushSizePx}
                onBrushSizeChange={maskController.setBrushSizePx}
                snapshot={maskController.snapshot}
                canUndo={maskController.canUndo}
                canRedo={maskController.canRedo}
                hasMask={maskController.hasMask}
                onAddStroke={maskController.addStroke}
                onUndo={maskController.undo}
                onRedo={maskController.redo}
                onInvert={maskController.invertMask}
                onClear={maskController.clearMask}
                onDimensionsReady={onMaskDimensionsReady}
                labels={{
                  brush: t("studioMaskBrush"),
                  eraser: t("studioMaskEraser"),
                  brushSize: t("studioMaskBrushSize"),
                  invert: t("studioMaskInvert"),
                  undo: t("undo"),
                  redo: t("redo"),
                  clear: t("clear"),
                  hint: t("studioMaskHint"),
                }}
              />
            ) : hasLayers ? (
              <LayerStackPanel
                layers={activeImage.layers!}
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
                messageId={activeImage.id}
                previewImageUrl={activeImage.url || undefined}
                svgAsset={activeImage.svgAsset}
                alt={activeImage.prompt}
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
            ) : showSplitCompare ? (
              <SplitCompareSlider
                beforeUrl={activeImage.sourceAsset!.url}
                afterUrl={activeImage.url}
                beforeLabel={t("studioCompareBefore")}
                afterLabel={t("studioCompareAfter")}
                alt={activeImage.prompt}
                hasAlpha={activeImage.hasAlpha}
                className="w-full max-w-3xl"
              />
            ) : (
              <button
                type="button"
                onClick={() => onOpenLightbox(activeIndex)}
                className={cn(
                  "group relative block overflow-hidden rounded-xl border border-(--line) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  activeImage.hasAlpha ? "bg-checkerboard" : "bg-(--raised)"
                )}
              >
                <img
                  src={activeImage.url}
                  alt={activeImage.prompt}
                  className="max-h-[60vh] max-w-full object-contain"
                />
              </button>
            )}

            <GroundingCitationsCard
              grounding={activeImage.grounding}
              thoughtSummary={activeImage.thoughtSummary}
              labels={{
                citationsTitle: t("studioGroundingSources"),
                queriesTitle: t("studioGroundingQueries"),
                thinkingTitle: t("studioThoughtSummary"),
              }}
            />
          </div>
        )}
      </div>

      {/* Project History Filmstrip */}
      {images.length > 0 && (
        <StudioFilmstrip
          images={images}
          activeId={activeImage?.id}
          onSelect={onSelectImage}
          onToggleFavorite={onToggleFavorite}
          labels={{
            filmstripLabel: t("studioFilmstripLabel"),
            favorite: t("galleryFavorite"),
            svgLabel: "SVG",
          }}
        />
      )}
    </div>
  );
}
