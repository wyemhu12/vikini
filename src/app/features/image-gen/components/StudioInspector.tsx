"use client";

import React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Key, Lock, SlidersHorizontal, X } from "lucide-react";
import {
  ACTIVE_IMAGE_MODEL_IDS,
  EXTENDED_ASPECT_RATIOS,
  getModeAllowsBatch,
  getModeSupportsGrounding,
  IMAGE_MODEL_CAPABILITIES,
  isResolutionSupportedByModel,
  type ActiveImageModelId,
  type ImageBackgroundMode,
  type ImageOutputMime,
  type ImageResolution,
  type ImageThinkingLevel,
  type LayersPreset,
  type PerceptionType,
  type SearchGroundingType,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import { cn } from "@/lib/utils/cn";
import type { BatchQuotaInfo } from "@/types/image-gen";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { AspectRatioPicker } from "./AspectRatioPicker";
import { CapabilityGatedControl } from "./CapabilityGatedControl";
import StyleSelector from "./StyleSelector";

const ALL_RESOLUTIONS: readonly ImageResolution[] = ["0.5K", "1K", "2K", "4K", "8K"];
const EXTREME_NB2_FLASH_RATIOS = ["1:4", "4:1", "1:8", "8:1"] as const;
const THINKING_LEVELS: readonly ImageThinkingLevel[] = ["minimal", "medium", "high"];
const BACKGROUND_MODES: readonly ImageBackgroundMode[] = ["auto", "transparent", "opaque"];
const PERCEPTION_TYPES: readonly PerceptionType[] = ["segmentation", "depth", "normals"];

export interface StudioInspectorProps {
  mode: StudioMode;
  model: ActiveImageModelId;
  onModelChange: (model: ActiveImageModelId) => void;
  nb3Unlocked: boolean;
  onOpenSettings: () => void;
  aspectRatio: string;
  onAspectRatioChange: (ratio: string) => void;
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
  const disabledRatios = props.model === "gemini-3.1-flash-image" ? [] : EXTREME_NB2_FLASH_RATIOS;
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
      {/* 1. Model Selector (3 Gemini models only) */}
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
            const locked = spec.requiresProOrByok && !props.nb3Unlocked;
            const selected = props.model === modelId;
            return (
              <button
                key={modelId}
                type="button"
                disabled={locked}
                title={locked ? t("studioLockedNb3Reason") : undefined}
                onClick={() => !locked && props.onModelChange(modelId)}
                className={cn(
                  "flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors",
                  locked
                    ? "cursor-not-allowed border-(--line)/50 bg-(--raised)/40 text-(--faint) opacity-50"
                    : selected
                      ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                      : "border-(--line) bg-(--raised) text-(--text) hover:border-(--accent)"
                )}
              >
                <span>{spec.displayName}</span>
                {locked ? (
                  <Lock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <span className="text-(--muted)">
                    {spec.id === "gemini-nano-banana-3" ? "v3" : "Backup"}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Aspect Ratio */}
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
            disabledReason={t("studioNb2FlashRatioOnly")}
            autoLabel={t("studioAutoRatio")}
            label={t("studioAspectRatio")}
            extendedLabel={t("studioMoreRatios")}
          />
        </div>
      </CapabilityGatedControl>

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
        reason={!props.nb3Unlocked ? t("studioLockedNb3Reason") : t("studioNb3OnlyFeature")}
        lockLabel={t("studioUnlockByok")}
        onUnlockClick={!props.nb3Unlocked ? props.onOpenSettings : undefined}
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
        <div className="space-y-1.5">
          <span className="block font-semibold text-(--text)">{t("studioThinkingLevel")}</span>
          <div className="grid grid-cols-3 gap-1.5">
            {THINKING_LEVELS.map((lvl) => {
              const disallowedInMode =
                lvl === "minimal" &&
                (props.mode === "svg_layering" ||
                  props.mode === "layers" ||
                  props.mode === "perception");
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

        <CapabilityGatedControl
          disabled={!getModeSupportsGrounding(props.mode) || !cap.supportsSearchGrounding}
          reason={
            !getModeSupportsGrounding(props.mode) ? t("studioUpscaleGroundingLocked") : undefined
          }
        >
          <div className="space-y-1.5">
            <span className="block font-semibold text-(--text)">{t("studioGroundingLabel")}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(["web_search", "image_search"] as const).map((gt) => {
                const active = props.searchTypes.includes(gt);
                return (
                  <button
                    key={gt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => props.onToggleSearchType(gt)}
                    className={cn(
                      "rounded-lg border py-1.5 font-medium transition-colors",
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
      {props.mode === "layers" && (
        <section className="space-y-2.5 border-t border-(--line) pt-3">
          <div className="space-y-1.5">
            <span className="block font-semibold text-(--text)">{t("studioLayersPreset")}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(["decompose", "object_cutout"] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => props.onLayersPresetChange(preset)}
                  className={cn(
                    "rounded-lg border py-1.5 font-medium transition-colors",
                    props.layersPreset === preset
                      ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                      : "border-(--line) bg-(--raised) text-(--muted)"
                  )}
                >
                  {t(preset === "decompose" ? "studioPresetDecompose" : "studioPresetCutout")}
                </button>
              ))}
            </div>
          </div>
          {props.layersPreset === "decompose" && (
            <label className="flex items-center justify-between gap-2 text-(--text)">
              <span>
                {t("studioTargetLayers")}: {props.targetLayerCount}
              </span>
              <input
                type="range"
                min={3}
                max={6}
                value={props.targetLayerCount}
                onChange={(e) => props.onTargetLayerCountChange(Number(e.target.value))}
                className="w-28 accent-(--accent)"
              />
            </label>
          )}
        </section>
      )}

      {props.mode === "perception" && (
        <section className="space-y-1.5 border-t border-(--line) pt-3">
          <span className="block font-semibold text-(--text)">{t("studioPerceptionType")}</span>
          <div className="grid grid-cols-3 gap-1.5">
            {PERCEPTION_TYPES.map((pt) => (
              <button
                key={pt}
                type="button"
                onClick={() => props.onPerceptionTypeChange(pt)}
                className={cn(
                  "rounded-lg border py-1.5 font-medium transition-colors",
                  props.perceptionType === pt
                    ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                    : "border-(--line) bg-(--raised) text-(--muted)"
                )}
              >
                {t(`studioPerception_${pt}`)}
              </button>
            ))}
          </div>
        </section>
      )}

      {props.mode === "create" && (
        <section className="space-y-3 border-t border-(--line) pt-3">
          <StyleSelector selectedStyle={props.style} onSelect={props.onStyleChange} />
          <div className="space-y-1.5">
            <span className="block font-semibold text-(--text)">{t("studioBatchCount")}</span>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((count) => {
                const disabled = count > maxBatch;
                return (
                  <button
                    key={count}
                    type="button"
                    disabled={disabled}
                    onClick={() => !disabled && props.onNumberOfImagesChange(count)}
                    className={cn(
                      "rounded-lg border py-1.5 font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed",
                      props.numberOfImages === count
                        ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                        : "border-(--line) bg-(--raised) text-(--muted)"
                    )}
                  >
                    {count}×
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

/**
 * Collapsible right inspector on Desktop + accessible Radix Dialog drawer on Mobile.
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

      <Dialog.Root open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-(--z-modal) bg-(--overlay) backdrop-blur-xs lg:hidden" />
          <Dialog.Content className="fixed right-0 top-0 bottom-0 z-(--z-modal) w-80 max-w-[90vw] bg-(--surface) border-l border-(--line) p-4 overflow-y-auto shadow-xl lg:hidden focus:outline-none">
            <div className="flex items-center justify-between border-b border-(--line) pb-3 mb-4">
              <Dialog.Title className="flex items-center gap-2 text-sm font-semibold text-(--text)">
                <SlidersHorizontal aria-hidden="true" className="h-4 w-4 text-(--accent)" />
                {t("studioInspectorTitle")}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={t("close")}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-(--muted) hover:text-(--text)"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <InspectorBody {...bodyProps} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
