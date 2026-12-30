"use client";

import React from "react";
import { Key, Lock, SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  ACTIVE_IMAGE_MODEL_IDS,
  EXTENDED_ASPECT_RATIOS,
  getModeAllowsBatch,
  getModeSupportsGrounding,
  IMAGE_MODEL_CAPABILITIES,
  isResolutionSupportedByModel,
  isUncensoredImageModel,
  type ActiveImageModelId,
  type CustomDimensions,
  type ImageBackgroundMode,
  type ImageOutputMime,
  type ImageResolution,
  type ImageThinkingLevel,
  type LayersPreset,
  type PerceptionType,
  type SearchGroundingType,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import {
  getDisabledAspectRatios,
  isModeSupportsCustomDimensions,
} from "@/lib/features/image-gen/studioAccessPolicy";
import { cn } from "@/lib/utils/cn";
import type { BatchQuotaInfo } from "@/types/image-gen";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { AspectRatioPicker } from "./AspectRatioPicker";
import { CapabilityGatedControl } from "./CapabilityGatedControl";
import { CustomDimensionsControl } from "./CustomDimensionsControl";
import { InspectorModeControls } from "./InspectorModeControls";

const ALL_RESOLUTIONS: readonly ImageResolution[] = ["0.5K", "1K", "2K", "4K", "8K"];
const THINKING_LEVELS: readonly ImageThinkingLevel[] = ["minimal", "medium", "high"];
const BACKGROUND_MODES: readonly ImageBackgroundMode[] = ["auto", "transparent", "opaque"];

export interface StudioInspectorProps {
  mode: StudioMode;
  model: ActiveImageModelId;
  onModelChange: (model: ActiveImageModelId) => void;
  nb3Unlocked: boolean;
  openUncensoredUnlocked?: boolean;
  onOpenSettings: () => void;
  aspectRatio: string;
  onAspectRatioChange: (ratio: string) => void;
  customDimensions?: CustomDimensions | null;
  onCustomDimensionsChange?: (dims: CustomDimensions | null) => void;
  resolution: ImageResolution;
  onResolutionChange: (res: ImageResolution) => void;
  mimeType: ImageOutputMime;
  onMimeTypeChange: (mime: ImageOutputMime) => void;
  background: ImageBackgroundMode;
  onBackgroundChange: (bg: ImageBackgroundMode) => void;
  thinkingLevel: ImageThinkingLevel;
  onThinkingLevelChange: (lvl: ImageThinkingLevel) => void;
  searchTypes: SearchGroundingType[];
  onToggleSearchType: (type: SearchGroundingType) => void;
  layersPreset: LayersPreset;
  onLayersPresetChange: (preset: LayersPreset) => void;
  targetLayerCount: number;
  onTargetLayerCountChange: (count: number) => void;
  perceptionType: PerceptionType;
  onPerceptionTypeChange: (type: PerceptionType) => void;
  style: string;
  onStyleChange: (style: string) => void;
  numberOfImages: number;
  onNumberOfImagesChange: (count: number) => void;
  batchQuota: BatchQuotaInfo;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

function InspectorBody(props: Omit<StudioInspectorProps, "mobileOpen" | "onMobileOpenChange">) {
  const { t } = useLanguage();
  const cap = IMAGE_MODEL_CAPABILITIES[props.model];
  const isNb3Model = props.model === "gemini-nano-banana-3";
  const isOpenUncensored = isUncensoredImageModel(props.model);
  const openUncensoredUnlocked = Boolean(props.openUncensoredUnlocked);
  const disabledRatios = getDisabledAspectRatios(props.model);
  const maxBatch = getModeAllowsBatch(props.mode) ? props.batchQuota.maxBatchSize : 1;

  const isResDisabled = (res: ImageResolution) => {
    if (!isResolutionSupportedByModel(props.model, res)) return true;
    if (!props.nb3Unlocked && (res === "4K" || res === "8K")) return true;
    return false;
  };

  const getResReason = (res: ImageResolution) => {
    if (!isResolutionSupportedByModel(props.model, res)) return t("studioLockedModelResReason");
    if (!props.nb3Unlocked && (res === "4K" || res === "8K")) return t("studioLockedNb3Reason");
    return undefined;
  };

  return (
    <div className="space-y-5 text-xs">
      {/* 1. Model Selector (Gemini + OpenUncensored) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-(--text)">{t("studioModelLabel")}</span>
          {!props.nb3Unlocked && (
            <button
              type="button"
              onClick={props.onOpenSettings}
              className="inline-flex items-center gap-1 font-medium text-(--accent) hover:underline"
            >
              <Key aria-hidden="true" className="h-3 w-3" />
              {t("studioUnlockByok")}
            </button>
          )}
        </div>
        <div className="space-y-1.5">
          {ACTIVE_IMAGE_MODEL_IDS.map((modelId) => {
            const spec = IMAGE_MODEL_CAPABILITIES[modelId];
            const locked = spec.requiresProRankOnly
              ? !openUncensoredUnlocked
              : spec.requiresProOrByok && !props.nb3Unlocked;
            const lockedReason = spec.requiresProRankOnly
              ? t("studioLockedProAdminOnlyReason")
              : t("studioLockedNb3Reason");
            const selected = props.model === modelId;
            return (
              <button
                key={modelId}
                type="button"
                disabled={locked}
                title={locked ? lockedReason : undefined}
                onClick={() => !locked && props.onModelChange(modelId)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors",
                  locked
                    ? "cursor-not-allowed border-(--line)/50 bg-(--raised)/40 text-(--faint) opacity-50"
                    : selected
                      ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                      : "border-(--line) bg-(--raised) text-(--text) hover:border-(--accent)"
                )}
              >
                <span className="min-w-0">
                  <span className="block">{spec.displayName}</span>
                  {spec.descriptionKey && (
                    <span className="block font-normal text-(--muted)">
                      {t(spec.descriptionKey)}
                    </span>
                  )}
                </span>
                {locked ? (
                  <Lock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                ) : spec.id === "gemini-nano-banana-3" ? (
                  <span className="shrink-0 text-(--muted)">v3</span>
                ) : spec.provider === "gemini" ? (
                  <span className="shrink-0 text-(--muted)">Backup</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Aspect Ratio & Custom Dimensions */}
      <CapabilityGatedControl
        disabled={props.mode === "upscale"}
        reason={props.mode === "upscale" ? t("studioUpscaleRatioLocked") : undefined}
      >
        <div className="space-y-2">
          <span className="block font-semibold text-(--text)">{t("studioAspectRatio")}</span>
          <AspectRatioPicker
            value={props.aspectRatio}
            onChange={props.onAspectRatioChange}
            ratios={["auto", "1:1", "16:9", "9:16", "4:3"]}
            extendedRatios={["3:4", ...EXTENDED_ASPECT_RATIOS]}
            disabledRatios={disabledRatios}
            disabledReason={
              isOpenUncensored ? t("studioOpenUncensoredRatioOnly") : t("studioNb2FlashRatioOnly")
            }
            autoLabel={t("studioAutoRatio")}
            label={t("studioAspectRatio")}
            extendedLabel={t("studioMoreRatios")}
          />
        </div>
      </CapabilityGatedControl>

      <CustomDimensionsControl
        value={props.customDimensions ?? null}
        onChange={(dims) => props.onCustomDimensionsChange?.(dims)}
        disabled={!cap.supportsCustomDimensions || !isModeSupportsCustomDimensions(props.mode)}
        disabledReason={
          !cap.supportsCustomDimensions
            ? t("studioOpenUncensoredFeatureUnsupported")
            : t("studioCustomDimDisabledReason")
        }
      />

      {/* 3. Resolution */}
      <section className="space-y-2">
        <span className="block font-semibold text-(--text)">{t("studioResolution")}</span>
        <div className="grid grid-cols-5 gap-1.5">
          {ALL_RESOLUTIONS.map((res) => {
            const disabled = isResDisabled(res);
            const active = props.resolution === res && !disabled;
            return (
              <button
                key={res}
                type="button"
                disabled={disabled}
                title={getResReason(res)}
                onClick={() => !disabled && props.onResolutionChange(res)}
                className={cn(
                  "rounded-lg border py-1.5 font-medium transition-colors",
                  disabled
                    ? "cursor-not-allowed border-(--line)/50 bg-(--raised)/40 text-(--faint) opacity-50"
                    : active
                      ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                      : "border-(--line) bg-(--raised) text-(--muted) hover:border-(--accent) hover:text-(--text)"
                )}
              >
                {res}
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Format & Background (NB3 + Unlocked Only) */}
      <CapabilityGatedControl
        disabled={!isNb3Model || !props.nb3Unlocked}
        reason={
          isOpenUncensored
            ? t("studioOpenUncensoredFeatureUnsupported")
            : !props.nb3Unlocked
              ? t("studioLockedNb3Reason")
              : t("studioNb3OnlyFeature")
        }
        lockLabel={isOpenUncensored ? undefined : t("studioUnlockByok")}
        onUnlockClick={!isOpenUncensored && !props.nb3Unlocked ? props.onOpenSettings : undefined}
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="block font-semibold text-(--text)">{t("studioOutputFormat")}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(["image/png", "image/jpeg"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={props.background === "transparent" && m === "image/jpeg"}
                  onClick={() => props.onMimeTypeChange(m)}
                  className={cn(
                    "rounded-lg border py-1.5 font-medium transition-colors disabled:opacity-45",
                    props.mimeType === m
                      ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                      : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
                  )}
                >
                  {m === "image/png" ? "PNG" : "JPEG"}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block font-semibold text-(--text)">{t("studioBackgroundMode")}</span>
            <div className="grid grid-cols-3 gap-1.5">
              {BACKGROUND_MODES.map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => props.onBackgroundChange(bg)}
                  className={cn(
                    "rounded-lg border py-1.5 font-medium capitalize transition-colors",
                    props.background === bg
                      ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                      : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
                  )}
                >
                  {t(`studioBg_${bg}`)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </CapabilityGatedControl>

      {/* 5. Thinking Level & Google Search Grounding */}
      <section className="space-y-3">
        <CapabilityGatedControl
          disabled={cap.supportedThinkingLevels.length === 0}
          reason={
            cap.supportedThinkingLevels.length === 0
              ? t("studioOpenUncensoredFeatureUnsupported")
              : undefined
          }
        >
          <div className="space-y-1.5">
            <span className="block font-semibold text-(--text)">{t("studioThinkingLevel")}</span>
            <div className="grid grid-cols-3 gap-1.5">
              {THINKING_LEVELS.map((lvl) => {
                const disallowedInMode =
                  cap.supportedThinkingLevels.length === 0 ||
                  (lvl === "minimal" &&
                    (props.mode === "svg_layering" ||
                      props.mode === "layers" ||
                      props.mode === "perception"));
                return (
                  <button
                    key={lvl}
                    type="button"
                    disabled={disallowedInMode}
                    onClick={() => !disallowedInMode && props.onThinkingLevelChange(lvl)}
                    className={cn(
                      "rounded-lg border py-1.5 font-medium capitalize transition-colors disabled:opacity-45 disabled:cursor-not-allowed",
                      props.thinkingLevel === lvl
                        ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                        : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
                    )}
                  >
                    {t(`studioThink_${lvl}`)}
                  </button>
                );
              })}
            </div>
          </div>
        </CapabilityGatedControl>

        <CapabilityGatedControl
          disabled={!getModeSupportsGrounding(props.mode) || !cap.supportsSearchGrounding}
          reason={
            !cap.supportsSearchGrounding
              ? t("studioOpenUncensoredFeatureUnsupported")
              : !getModeSupportsGrounding(props.mode)
                ? t("studioUpscaleGroundingLocked")
                : undefined
          }
        >
          <div className="space-y-1.5">
            <span className="block font-semibold text-(--text)">{t("studioGroundingLabel")}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(["web_search", "image_search"] as const).map((gt) => {
                const active = props.searchTypes.includes(gt);
                const groundingDisabled =
                  !cap.supportsSearchGrounding || !getModeSupportsGrounding(props.mode);
                return (
                  <button
                    key={gt}
                    type="button"
                    disabled={groundingDisabled}
                    aria-pressed={active}
                    onClick={() => !groundingDisabled && props.onToggleSearchType(gt)}
                    className={cn(
                      "rounded-lg border py-1.5 font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed",
                      active
                        ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                        : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
                    )}
                  >
                    {t(gt === "web_search" ? "studioSearchWeb" : "studioSearchImages")}
                  </button>
                );
              })}
            </div>
          </div>
        </CapabilityGatedControl>
      </section>

      {/* 6. Mode-Specific Settings (Layers, Perception, Styles, Batch) */}
      <InspectorModeControls
        mode={props.mode}
        layersPreset={props.layersPreset}
        onLayersPresetChange={props.onLayersPresetChange}
        targetLayerCount={props.targetLayerCount}
        onTargetLayerCountChange={props.onTargetLayerCountChange}
        perceptionType={props.perceptionType}
        onPerceptionTypeChange={props.onPerceptionTypeChange}
        style={props.style}
        onStyleChange={props.onStyleChange}
        numberOfImages={props.numberOfImages}
        onNumberOfImagesChange={props.onNumberOfImagesChange}
        maxBatch={maxBatch}
      />
    </div>
  );
}

/**
 * Collapsible right inspector on Desktop + accessible Sheet drawer on Mobile.
 */
export function StudioInspector(props: StudioInspectorProps) {
  const { t } = useLanguage();
  const { mobileOpen, onMobileOpenChange, ...bodyProps } = props;

  return (
    <>
      <aside
        aria-label={t("studioInspectorTitle")}
        className="hidden lg:block w-80 shrink-0 border-l border-(--line) bg-(--surface) overflow-y-auto p-4 custom-scrollbar"
      >
        <div className="flex items-center gap-2 border-b border-(--line) pb-3 mb-4 text-sm font-semibold text-(--text)">
          <SlidersHorizontal aria-hidden="true" className="h-4 w-4 text-(--accent)" />
          {t("studioInspectorTitle")}
        </div>
        <InspectorBody {...bodyProps} />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent
          side="right"
          hideCloseButton
          aria-describedby={undefined}
          className="w-80 max-w-[90vw] md:w-80 md:max-w-[90vw] p-4 overflow-y-auto lg:hidden"
        >
          <div className="flex items-center justify-between border-b border-(--line) pb-3 mb-4">
            <SheetTitle className="flex items-center gap-2 text-sm font-semibold text-(--text)">
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4 text-(--accent)" />
              {t("studioInspectorTitle")}
            </SheetTitle>
            <SheetClose asChild>
              <button
                type="button"
                aria-label={t("close")}
                className="touch-target-44 inline-flex h-8 w-8 items-center justify-center rounded-lg text-(--muted) hover:bg-(--raised) hover:text-(--text) transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </SheetClose>
          </div>
          <InspectorBody {...bodyProps} />
        </SheetContent>
      </Sheet>
    </>
  );
}
