"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  FileCode2,
  History,
  ImagePlus,
  Layers,
  Lock,
  Pencil,
  ScanEye,
  Send,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  getStableFileKey,
  readImagePreviewDataUrl,
  STUDIO_REF_IMAGE_MAX_BYTES,
  STUDIO_REF_IMAGE_MAX_COUNT,
  validateReferenceImages,
} from "@/lib/features/files/uploadPresentation";
import {
  IMAGE_MODEL_CAPABILITIES,
  isModeSupportedByModel,
  isUncensoredImageModel,
  type ActiveImageModelId,
  type LayersPreset,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import { buildFinalPrompt, canSubmitStudioMode } from "@/lib/features/image-gen/studioHelpers";
import {
  getAcceptedStudioMimeTypes,
  inspectStudioMediaFiles,
  isStudioImageFile,
} from "@/lib/features/image-gen/studioMediaValidation";
import { toast } from "@/lib/store/toastStore";
import { mergeSmartDictationText } from "@/lib/features/live/liveTypes";
import { cn } from "@/lib/utils/cn";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { SmartDictationButton } from "../../live/components/SmartDictationButton";
import PromptBuilder from "./PromptBuilder";
import { StudioReferenceStrip } from "./StudioReferenceStrip";
import { UncensoredPromptGuideSheet } from "./UncensoredPromptGuideSheet";

const MODE_TABS: ReadonlyArray<{
  id: StudioMode;
  labelKey: TranslationKey;
  Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}> = [
  { id: "create", labelKey: "studioModeCreate", Icon: Sparkles },
  { id: "edit_mask", labelKey: "studioModeEditMask", Icon: Pencil },
  { id: "upscale", labelKey: "studioModeUpscale", Icon: ArrowUpRight },
  { id: "svg_layering", labelKey: "studioModeSvgLayering", Icon: FileCode2 },
  { id: "layers", labelKey: "studioModeLayers", Icon: Layers },
  { id: "perception", labelKey: "studioModePerception", Icon: ScanEye },
];

export interface StudioComposerProps {
  mode: StudioMode;
  layersPreset?: LayersPreset;
  onModeChange: (mode: StudioMode) => void;
  model: ActiveImageModelId;
  nb3Unlocked: boolean;
  onAspectRatioChange?: (ratio: string) => void;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  negativePrompt: string;
  onNegativePromptChange: (neg: string) => void;
  isEnhancerOn: boolean;
  onEnhancerToggle: () => void;
  referenceImages: File[];
  onReferenceImagesChange: (files: File[]) => void;
  hasActiveSourceImage: boolean;
  hasMarkupStroke?: boolean;
  reservedSlots?: number;
  sourcePreviewUrl?: string | null;
  onClearSourceImage?: () => void;
  promptHistory: string[];
  onClearHistory: () => void;
  generating: boolean;
  onSubmit: () => void;
}

/**
 * Floating bottom composer dock with 6 capability-gated Nano Banana 3 mode tabs and multimodal strip.
 */
export function StudioComposer({
  mode,
  layersPreset,
  onModeChange,
  model,
  nb3Unlocked,
  onAspectRatioChange,
  prompt,
  onPromptChange,
  negativePrompt,
  onNegativePromptChange,
  isEnhancerOn,
  onEnhancerToggle,
  referenceImages,
  onReferenceImagesChange,
  hasActiveSourceImage,
  hasMarkupStroke,
  reservedSlots = 0,
  sourcePreviewUrl,
  onClearSourceImage,
  promptHistory,
  onClearHistory,
  generating,
  onSubmit,
}: StudioComposerProps) {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dictationPrefixRef = useRef("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});

  const cap = IMAGE_MODEL_CAPABILITIES[model];
  const isOpenUncensored = isUncensoredImageModel(model);
  const maxPromptChars = cap.maxPromptChars;
  const effectivePrompt = buildFinalPrompt(prompt, negativePrompt);
  const trimmedNegative = negativePrompt.trim();
  const negativePromptOverhead = trimmedNegative
    ? `\nDo NOT include: ${trimmedNegative}`.length
    : 0;
  const guideMaxPromptChars =
    typeof maxPromptChars === "number"
      ? Math.max(0, maxPromptChars - negativePromptOverhead)
      : undefined;
  const isOverPromptLimit =
    typeof maxPromptChars === "number" && effectivePrompt.trim().length > maxPromptChars;
  const acceptedMimes = getAcceptedStudioMimeTypes(model, mode);
  const maxRefLimit = Math.min(
    Math.max(0, STUDIO_REF_IMAGE_MAX_COUNT - reservedSlots),
    cap.maxReferenceImages
  );

  useEffect(() => {
    let active = true;
    for (const file of referenceImages) {
      if (!isStudioImageFile(file)) continue;
      const key = getStableFileKey(file);
      if (thumbMap[key]) continue;
      void readImagePreviewDataUrl(file).then((url) => {
        if (active && url) {
          setThumbMap((prev) => ({ ...prev, [key]: url }));
        }
      });
    }
    return () => {
      active = false;
    };
  }, [referenceImages, thumbMap]);

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (maxRefLimit <= 0) {
      toast.error(t("studioRefMaxReached"));
      return;
    }
    const incoming = Array.from(files);
    const { accepted, invalidTypeCount, tooLargeCount, overLimitCount } = validateReferenceImages(
      incoming,
      referenceImages.length,
      maxRefLimit,
      STUDIO_REF_IMAGE_MAX_BYTES,
      acceptedMimes
    );
    const mediaCheck = inspectStudioMediaFiles([...referenceImages, ...accepted], model, mode);
    if (invalidTypeCount > 0) toast.error(t("studioRefUnsupportedType"));
    else if (tooLargeCount > 0) toast.error(t("studioRefFileTooLarge"));
    else if (overLimitCount > 0) toast.error(t("studioRefMaxReached"));
    else if (mediaCheck.pdfOverLimit) {
      toast.error(t("studioRefPdfMaxReached"));
      return;
    } else if (mediaCheck.videoOverLimit) {
      toast.error(t("studioRefVideoMaxReached"));
      return;
    }
    if (accepted.length > 0) {
      onReferenceImagesChange([...referenceImages, ...accepted]);
    }
  };

  const totalInputImages = (hasActiveSourceImage ? 1 : 0) + referenceImages.length;
  const canSubmit =
    !generating &&
    canSubmitStudioMode({
      mode,
      prompt,
      inputImageCount: totalInputImages,
      layersPreset,
      hasMarkupStroke,
      effectivePrompt,
      maxPromptChars,
    });
  const isPromptlessMode = mode === "upscale" || mode === "layers";
  const submitLabel =
    mode === "upscale" && totalInputImages > 1
      ? t("studioBatchUpscaleAction").replace("{count}", String(totalInputImages))
      : t("studioGenerateAction");

  return (
    <div className="border-t border-(--line) bg-(--surface) px-3 py-3 md:px-6">
      <div className="mx-auto max-w-4xl space-y-2.5">
        {/* 6 Capability-Gated Mode Tabs */}
        <div
          role="tablist"
          aria-label={t("studioModesLabel")}
          className="flex items-center gap-2 overflow-x-auto pb-1 pr-6 scrollbar-hide [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)] md:flex-wrap md:overflow-visible md:pr-0 md:[mask-image:none]"
        >
          {MODE_TABS.map(({ id, labelKey, Icon }) => {
            const supported =
              (id === "create" || id === "edit_mask" || nb3Unlocked) &&
              isModeSupportedByModel(model, id);
            const selected = mode === id;
            const lockedReason =
              isOpenUncensored && id !== "create"
                ? t("studioOpenUncensoredCreateOnly")
                : !nb3Unlocked
                  ? t("studioLockedNb3Reason")
                  : !isModeSupportedByModel(model, id)
                    ? t("studioLockedModelModeReason")
                    : undefined;

            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-disabled={!supported || undefined}
                disabled={!supported}
                title={!supported ? lockedReason : undefined}
                onClick={() => {
                  if (supported) onModeChange(id);
                }}
                className={cn(
                  "touch-target-44 inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-[background-color,color,border-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                  !supported
                    ? "cursor-not-allowed border-(--line)/50 bg-(--raised)/40 text-(--faint) opacity-50"
                    : selected
                      ? "border-(--accent) bg-(--accent) text-(--on-accent)"
                      : "border-(--line) bg-(--raised) text-(--muted) hover:border-(--accent) hover:text-(--text)"
                )}
              >
                {!supported ? (
                  <Lock aria-hidden="true" className="h-3.5 w-3.5" />
                ) : (
                  <Icon aria-hidden={true} className="h-3.5 w-3.5" />
                )}
                {t(labelKey)}
              </button>
            );
          })}
        </div>

        <StudioReferenceStrip
          mode={mode}
          sourcePreviewUrl={sourcePreviewUrl}
          onClearSourceImage={onClearSourceImage}
          referenceImages={referenceImages}
          thumbMap={thumbMap}
          onReferenceImagesChange={onReferenceImagesChange}
        />

        {/* Prompt Input & Submit Bar */}
        <div className="flex items-end gap-2 rounded-2xl border border-(--line) bg-(--raised) p-2 focus-within:border-(--accent)">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={acceptedMimes.join(",")}
            className="hidden"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = "";
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={maxRefLimit <= 0 || referenceImages.length >= maxRefLimit}
            aria-label={t("studioAddRefImage")}
            title={
              cap.maxReferenceImages === 0
                ? t("studioOpenUncensoredNoRefs")
                : `${t("studioAddRefImage")} (${referenceImages.length}/${maxRefLimit})`
            }
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-(--muted) hover:bg-(--surface) hover:text-(--text) disabled:opacity-40"
          >
            <ImagePlus aria-hidden="true" className="h-4 w-4" />
          </button>

          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (canSubmit) onSubmit();
              }
            }}
            placeholder={
              isPromptlessMode ? t("studioPromptOptionalPlaceholder") : t("studioPromptPlaceholder")
            }
            aria-label={t("studioPromptLabel")}
            className="flex-1 resize-none bg-transparent py-1.5 text-sm text-(--text) placeholder:text-(--faint) focus:outline-none min-h-[40px] max-h-32"
          />

          <SmartDictationButton
            disabled={generating}
            onStart={() => {
              dictationPrefixRef.current = prompt;
            }}
            onInterimTranscript={(text) => {
              onPromptChange(mergeSmartDictationText(dictationPrefixRef.current, text));
            }}
            onFinalTranscript={(text) => {
              onPromptChange(mergeSmartDictationText(dictationPrefixRef.current, text));
            }}
          />

          <button
            type="button"
            onClick={onEnhancerToggle}
            disabled={mode === "upscale"}
            aria-pressed={isEnhancerOn}
            title={t("studioEnhancer")}
            className={cn(
              "inline-flex h-10 items-center gap-1 rounded-xl px-2.5 text-xs font-medium transition-colors disabled:opacity-40",
              isEnhancerOn && mode !== "upscale"
                ? "bg-(--soft) text-(--accent) border border-(--accent)/30"
                : "text-(--muted) hover:bg-(--surface) hover:text-(--text)"
            )}
          >
            <Wand2 aria-hidden="true" className="h-4 w-4" />
            <span className="hidden sm:inline">{t("studioEnhancerShort")}</span>
          </button>

          <button
            type="button"
            onClick={onSubmit}
            disabled={!canSubmit}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-(--accent) px-4 text-xs font-semibold text-(--on-accent) transition-[filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Send aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{submitLabel}</span>
          </button>
        </div>

        {/* Compact Auxiliary Row: Negative Prompt, Builder & History */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1 text-(--muted) hover:text-(--text)"
            >
              {showAdvanced ? (
                <ChevronUp aria-hidden="true" className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
              )}
              {t("studioPromptTools")}
            </button>
            <UncensoredPromptGuideSheet
              model={model}
              prompt={prompt}
              onPromptChange={onPromptChange}
              onAspectRatioChange={onAspectRatioChange}
              maxPromptChars={guideMaxPromptChars}
              disabled={generating}
            />
            {promptHistory.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className="inline-flex items-center gap-1 text-(--muted) hover:text-(--text)"
              >
                <History aria-hidden="true" className="h-3.5 w-3.5" />
                {t("studioPromptHistory")} ({promptHistory.length})
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            {typeof maxPromptChars === "number" && (
              <span
                role={isOverPromptLimit ? "alert" : undefined}
                className={cn(isOverPromptLimit ? "font-medium text-(--danger)" : "text-(--faint)")}
              >
                {effectivePrompt.trim().length}/{maxPromptChars}
                {isOverPromptLimit ? ` · ${t("studioPromptMaxCharsExceeded")}` : ""}
              </span>
            )}
            <span className="text-(--faint)">
              {referenceImages.length}/{maxRefLimit} {t("studioRefsCount")}
            </span>
          </div>
        </div>

        {showAdvanced && (
          <div className="grid gap-3 rounded-xl border border-(--line) bg-(--raised) p-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="studio-negative-prompt"
                className="block text-xs font-medium text-(--text)"
              >
                {t("studioNegativePrompt")}
              </label>
              <input
                id="studio-negative-prompt"
                type="text"
                value={negativePrompt}
                onChange={(e) => onNegativePromptChange(e.target.value)}
                placeholder={t("studioNegativePlaceholder")}
                className="w-full rounded-lg border border-(--line) bg-(--surface) px-2.5 py-1.5 text-xs text-(--text) placeholder:text-(--faint) focus:border-(--accent) focus:outline-none"
              />
            </div>
            <PromptBuilder onBuildPrompt={(built) => onPromptChange(built)} />
          </div>
        )}

        {showHistory && promptHistory.length > 0 && (
          <div className="rounded-xl border border-(--line) bg-(--raised) p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-(--text)">{t("studioRecentPrompts")}</span>
              <button
                type="button"
                onClick={onClearHistory}
                className="text-(--danger) hover:underline"
              >
                {t("clear")}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {promptHistory.slice(0, 6).map((item, idx) => (
                <button
                  key={`${idx}-${item}`}
                  type="button"
                  onClick={() => {
                    onPromptChange(item);
                    setShowHistory(false);
                  }}
                  className="max-w-xs truncate rounded-full border border-(--line) bg-(--surface) px-2.5 py-1 text-xs text-(--text) hover:border-(--accent)"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="text-center text-xs text-(--muted)">{t("aiNoticeImageStudio")}</p>
      </div>
    </div>
  );
}
