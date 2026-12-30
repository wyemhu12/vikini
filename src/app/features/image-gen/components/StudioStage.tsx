"use client";

import React, { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import type { EditLineageResult } from "@/lib/features/image-gen/editThreadHelpers";
import type { LayersPreset, StudioMode } from "@/lib/features/image-gen/modelCapabilities";
import {
  IMAGE_TEMPLATES,
  TEMPLATE_PREVIEW_DIMENSIONS,
  type ImageTemplate,
} from "@/lib/features/image-gen/templates";
import { cn } from "@/lib/utils/cn";
import type { StudioImageRecord } from "@/types/image-gen";
import type { StudioSourceHandoff } from "./hooks/imageStudioTypes";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { useMaskCanvas } from "./hooks/useMaskCanvas";
import { GroundingCitationsCard } from "./GroundingCitationsCard";
import { LayerStackPanel } from "./LayerStackPanel";
import { MaskCanvasOverlay } from "./MaskCanvasOverlay";
import { SplitCompareSlider } from "./SplitCompareSlider";
import { StudioEditThreadBar } from "./StudioEditThreadBar";
import { StudioFilmstrip } from "./StudioFilmstrip";
import { StudioPreviewImage } from "./StudioPreviewImage";
import { StudioStageToolbar } from "./StudioStageToolbar";
import { SvgStageViewer } from "./SvgStageViewer";

export interface StudioStageProps {
  images: readonly StudioImageRecord[];
  activeImage: StudioImageRecord | null;
  sourceHandoff?: StudioSourceHandoff | null;
  mode: StudioMode;
  layersPreset?: LayersPreset;
  nb3Unlocked: boolean;
  generating: boolean;
  generatingLabel: string | null;
  maskController: ReturnType<typeof useMaskCanvas>;
  maskActive: boolean;
  markupActive?: boolean;
  onToggleMaskActive: () => void;
  onToggleMarkupActive?: () => void;
  onMaskDimensionsReady: (dims: { width: number; height: number }) => void;
  editLineage?: EditLineageResult;
  continueEditTurn?: boolean;
  onToggleContinueEditTurn?: () => void;
  onSelectThreadImage?: (image: StudioImageRecord) => void;
  onSelectImage: (image: StudioImageRecord, index: number) => void;
  onOpenLightbox: (index: number) => void;
  onSelectTemplate: (template: ImageTemplate) => void;
  onSendToMode: (image: StudioImageRecord, targetMode: StudioMode) => void;
  onVariation: (image: StudioImageRecord) => void;
  onToggleFavorite: (image: StudioImageRecord) => void;
  onDeleteRequest: (id: string) => void;
}

/**
 * Central Canvas-First Studio stage hosting templates, interactive viewers, edit thread bar, and filmstrip.
 */
export function StudioStage({
  images,
  activeImage,
  sourceHandoff = null,
  mode,
  layersPreset = "decompose",
  nb3Unlocked,
  generating,
  generatingLabel,
  maskController,
  maskActive,
  markupActive = false,
  onToggleMaskActive,
  onToggleMarkupActive,
  onMaskDimensionsReady,
  editLineage,
  continueEditTurn = true,
  onToggleContinueEditTurn,
  onSelectThreadImage,
  onSelectImage,
  onOpenLightbox,
  onSelectTemplate,
  onSendToMode,
  onVariation,
  onToggleFavorite,
  onDeleteRequest,
}: StudioStageProps) {
  const { t, language } = useLanguage();
  const [compareOverride, setCompareOverride] = useState<{
    imageId: string | undefined;
    enabled: boolean;
  } | null>(null);

  const activeIndex = activeImage
    ? Math.max(
        0,
        images.findIndex((i) => i.id === activeImage.id)
      )
    : 0;
  const stageUrl = sourceHandoff?.url || activeImage?.url || "";
  const isSvg = !sourceHandoff && Boolean(activeImage?.svgAsset?.storagePath);
  const hasLayers = !sourceHandoff && Boolean(activeImage?.layers && activeImage.layers.length > 0);
  const hasSourceCompare =
    !sourceHandoff && Boolean(activeImage?.sourceAsset?.url && activeImage?.url);
  const compareEnabled =
    compareOverride && compareOverride.imageId === activeImage?.id
      ? compareOverride.enabled
      : activeImage?.studioMode === "perception";
  const showSplitCompare = hasSourceCompare && compareEnabled;
  const canPaintMask = mode === "edit_mask" && maskActive && Boolean(stageUrl);
  const canPaintMarkup =
    mode === "layers" &&
    layersPreset === "visual_markup_cutout" &&
    markupActive &&
    Boolean(stageUrl);

  return (
    <div className="flex flex-1 flex-col gap-3 min-h-0 overflow-y-auto px-3 py-4 md:px-6 custom-scrollbar">
      <div className="grow shrink-0 flex flex-col items-center justify-start md:justify-center rounded-2xl border border-(--line) bg-(--surface) p-4 md:p-6 shadow-sm min-h-[320px]">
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
        ) : !activeImage && !sourceHandoff ? (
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
                    imgClassName="h-full w-full object-cover pointer-fine:group-hover:scale-[1.04] motion-reduce:group-hover:scale-100"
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
            {activeImage && (
              <StudioStageToolbar
                activeImage={activeImage}
                activeIndex={activeIndex}
                mode={mode}
                layersPreset={layersPreset}
                nb3Unlocked={nb3Unlocked}
                maskActive={maskActive}
                markupActive={markupActive}
                hasSourceCompare={hasSourceCompare}
                showSplitCompare={showSplitCompare}
                onToggleMaskActive={onToggleMaskActive}
                onToggleMarkupActive={() => onToggleMarkupActive?.()}
                onToggleSplitCompare={() =>
                  setCompareOverride({ imageId: activeImage?.id, enabled: !compareEnabled })
                }
                onSendToMode={onSendToMode}
                onVariation={onVariation}
                onOpenLightbox={onOpenLightbox}
                onDeleteRequest={onDeleteRequest}
              />
            )}

            {editLineage && (
              <StudioEditThreadBar
                lineage={editLineage}
                isEditMode={mode === "edit_mask"}
                continueEditTurn={continueEditTurn}
                onToggleContinueEditTurn={() => onToggleContinueEditTurn?.()}
                onSelectThreadImage={(img) => onSelectThreadImage?.(img)}
              />
            )}

            {canPaintMask || canPaintMarkup ? (
              <MaskCanvasOverlay
                imageUrl={stageUrl}
                alt={activeImage?.prompt || t("studioReferenceImage")}
                variant={canPaintMarkup ? "markup" : "mask"}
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
                  hint: canPaintMarkup ? t("studioMarkupHint") : t("studioMaskHint"),
                }}
              />
            ) : hasLayers && activeImage ? (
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
            ) : isSvg && activeImage ? (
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
                  resetEdit: t("studioSvgReset"),
                  hideLayer: t("studioSvgHideLayer"),
                  showLayer: t("studioSvgShowLayer"),
                  textLayerPlaceholder: t("studioSvgTextPlaceholder"),
                  editedBadge: t("studioSvgEdited"),
                }}
              />
            ) : showSplitCompare && activeImage ? (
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
                onClick={() => activeImage && onOpenLightbox(activeIndex)}
                className={cn(
                  "group relative block overflow-hidden rounded-xl border border-(--line) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  activeImage?.hasAlpha ? "bg-checkerboard" : "bg-(--raised)"
                )}
              >
                <img
                  src={stageUrl}
                  alt={activeImage?.prompt || t("studioReferenceImage")}
                  className="max-h-[60dvh] max-w-full object-contain"
                />
              </button>
            )}

            {activeImage && (
              <GroundingCitationsCard
                grounding={activeImage.grounding}
                thoughtSummary={activeImage.thoughtSummary}
                labels={{
                  citationsTitle: t("studioGroundingSources"),
                  queriesTitle: t("studioGroundingQueries"),
                  thinkingTitle: t("studioThoughtSummary"),
                }}
              />
            )}
          </div>
        )}
      </div>

      {images.length > 0 && (
        <div className="shrink-0">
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
        </div>
      )}
    </div>
  );
}
