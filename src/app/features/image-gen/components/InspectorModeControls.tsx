"use client";

import React from "react";
import type {
  LayersPreset,
  PerceptionType,
  StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import { cn } from "@/lib/utils/cn";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../../chat/hooks/useLanguage";
import StyleSelector from "./StyleSelector";

const PERCEPTION_TYPES: readonly PerceptionType[] = ["segmentation", "depth", "normals"];
const LAYERS_PRESETS: readonly { id: LayersPreset; labelKey: TranslationKey }[] = [
  { id: "decompose", labelKey: "studioPresetDecompose" },
  { id: "object_cutout", labelKey: "studioPresetCutout" },
  { id: "multi_object_cutout", labelKey: "studioPresetMultiCutout" },
  { id: "visual_markup_cutout", labelKey: "studioPresetVisualMarkup" },
];

export interface InspectorModeControlsProps {
  mode: StudioMode;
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
  maxBatch: number;
}

export function InspectorModeControls({
  mode,
  layersPreset,
  onLayersPresetChange,
  targetLayerCount,
  onTargetLayerCountChange,
  perceptionType,
  onPerceptionTypeChange,
  style,
  onStyleChange,
  numberOfImages,
  onNumberOfImagesChange,
  maxBatch,
}: InspectorModeControlsProps) {
  const { t } = useLanguage();

  if (mode === "layers") {
    return (
      <section className="space-y-2.5 border-t border-(--line) pt-3">
        <div className="space-y-1.5">
          <span className="block font-semibold text-(--text)">{t("studioLayersPreset")}</span>
          <div className="grid grid-cols-2 gap-1.5">
            {LAYERS_PRESETS.map(({ id, labelKey }) => (
              <button
                key={id}
                type="button"
                aria-pressed={layersPreset === id}
                onClick={() => onLayersPresetChange(id)}
                className={cn(
                  "rounded-lg border px-2 py-1.5 font-medium transition-colors text-left leading-tight",
                  layersPreset === id
                    ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                    : "border-(--line) bg-(--raised) text-(--muted) hover:text-(--text)"
                )}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>
        </div>
        {layersPreset === "decompose" && (
          <label className="flex items-center justify-between gap-2 text-(--text)">
            <span>
              {t("studioTargetLayers")}: {targetLayerCount}
            </span>
            <input
              type="range"
              min={3}
              max={6}
              value={targetLayerCount}
              onChange={(e) => onTargetLayerCountChange(Number(e.target.value))}
              className="w-28 accent-(--accent)"
            />
          </label>
        )}
      </section>
    );
  }

  if (mode === "perception") {
    return (
      <section className="space-y-1.5 border-t border-(--line) pt-3">
        <span className="block font-semibold text-(--text)">{t("studioPerceptionType")}</span>
        <div className="grid grid-cols-3 gap-1.5">
          {PERCEPTION_TYPES.map((pt) => (
            <button
              key={pt}
              type="button"
              onClick={() => onPerceptionTypeChange(pt)}
              className={cn(
                "rounded-lg border py-1.5 font-medium transition-colors",
                perceptionType === pt
                  ? "border-(--accent) bg-(--soft) font-semibold text-(--accent)"
                  : "border-(--line) bg-(--raised) text-(--muted)"
              )}
            >
              {t(`studioPerception_${pt}`)}
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (mode === "create") {
    return (
      <section className="space-y-3 border-t border-(--line) pt-3">
        <StyleSelector selectedStyle={style} onSelect={onStyleChange} />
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
                  onClick={() => !disabled && onNumberOfImagesChange(count)}
                  className={cn(
                    "rounded-lg border py-1.5 font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed",
                    numberOfImages === count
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
    );
  }

  return null;
}
