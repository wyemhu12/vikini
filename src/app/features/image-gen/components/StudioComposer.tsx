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
  X,
} from "lucide-react";
import {
  getStableFileKey,
  readImagePreviewDataUrl,
  STUDIO_REF_ALLOWED_MIME_TYPES,
  STUDIO_REF_IMAGE_MAX_BYTES,
  STUDIO_REF_IMAGE_MAX_COUNT,
  validateReferenceImages,
} from "@/lib/features/files/uploadPresentation";
import {
  isModeSupportedByModel,
  type ActiveImageModelId,
  type StudioMode,
} from "@/lib/features/image-gen/modelCapabilities";
import { canSubmitStudioMode } from "@/lib/features/image-gen/studioHelpers";
import { toast } from "@/lib/store/toastStore";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";
import PromptBuilder from "./PromptBuilder";

const MODE_TABS: ReadonlyArray<{
  id: StudioMode;
  labelKey: string;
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
  onModeChange: (mode: StudioMode) => void;
  model: ActiveImageModelId;
  nb3Unlocked: boolean;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  negativePrompt: string;
  onNegativePromptChange: (neg: string) => void;
  isEnhancerOn: boolean;
  onEnhancerToggle: () => void;
  referenceImages: File[];
  onReferenceImagesChange: (files: File[]) => void;
  hasActiveSourceImage: boolean;
  sourcePreviewUrl?: string | null;
  onClearSourceImage?: () => void;
  promptHistory: string[];
  onClearHistory: () => void;
  generating: boolean;
  onSubmit: () => void;
}

/**
 * Floating bottom composer dock with 6 capability-gated Nano Banana 3 mode tabs and 14-image strip.
 */
export function StudioComposer({
  mode,
  onModeChange,
  model,
  nb3Unlocked,
  prompt,
  onPromptChange,
  negativePrompt,
  onNegativePromptChange,
  isEnhancerOn,
  onEnhancerToggle,
  referenceImages,
  onReferenceImagesChange,
  hasActiveSourceImage,
  sourcePreviewUrl,
  onClearSourceImage,
  promptHistory,
  onClearHistory,
  generating,
  onSubmit,
}: StudioComposerProps) {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    for (const file of referenceImages) {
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
    const incoming = Array.from(files);
    const { accepted, invalidTypeCount, tooLargeCount, overLimitCount } = validateReferenceImages(
      incoming,
      referenceImages.length,
      STUDIO_REF_IMAGE_MAX_COUNT,
      STUDIO_REF_IMAGE_MAX_BYTES,
      STUDIO_REF_ALLOWED_MIME_TYPES
    );
    if (invalidTypeCount > 0) toast.error(t("describeInvalidImage"));
    else if (tooLargeCount > 0) toast.error(t("studioRefFileTooLarge"));
    else if (overLimitCount > 0) toast.error(t("studioRefMaxReached"));
    if (accepted.length > 0) {
      onReferenceImagesChange([...referenceImages, ...accepted]);
    }
  };

  const totalInputImages = (hasActiveSourceImage ? 1 : 0) + referenceImages.length;
  const canSubmit =
    !generating && canSubmitStudioMode({ mode, prompt, inputImageCount: totalInputImages });
  const isPromptlessMode = mode === "upscale" || mode === "layers";
  const maxRefLimit = STUDIO_REF_IMAGE_MAX_COUNT;

  return (
    <div className="border-t border-(--line) bg-(--surface) px-3 py-3 md:px-6">
      <div className="mx-auto max-w-4xl space-y-2.5">
        {/* 6 Capability-Gated Mode Tabs */}
        <div
          role="tablist"
          aria-label={t("studioModesLabel")}
          className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide"
        >
          {MODE_TABS.map(({ id, labelKey, Icon }) => {
            const supported =
              (id === "create" || id === "edit_mask" || nb3Unlocked) &&
              isModeSupportedByModel(model, id);
            const selected = mode === id;
            const lockedReason = !nb3Unlocked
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
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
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

        {/* Active Input & Reference Images Strip */}
        {(sourcePreviewUrl || referenceImages.length > 0) && (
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
              const thumbUrl = thumbMap[key];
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
                    onClick={() =>
                      onReferenceImagesChange(referenceImages.filter((_, i) => i !== idx))
                    }
                    aria-label={t("studioRemoveRef")}
                    className="absolute top-0.5 right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-(--overlay) text-(--on-overlay)"
                  >
                    <X aria-hidden="true" className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Prompt Input & Submit Bar */}
        <div className="flex items-end gap-2 rounded-2xl border border-(--line) bg-(--raised) p-2 focus-within:border-(--accent)">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={STUDIO_REF_ALLOWED_MIME_TYPES.join(",")}
            className="hidden"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = "";
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={referenceImages.length >= maxRefLimit}
            aria-label={t("studioAddRefImage")}
            title={`${t("studioAddRefImage")} (${referenceImages.length}/${maxRefLimit})`}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-(--muted) hover:bg-(--surface) hover:text-(--text) disabled:opacity-40"
          >
            <ImagePlus aria-hidden="true" className="h-4 w-4" />
          </button>

          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            onKeyDown={(e) => {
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
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-(--accent) px-4 text-xs font-semibold text-(--on-accent) transition-[filter] hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Send aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{t("studioGenerateAction")}</span>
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
          <span className="text-(--faint)">
            {referenceImages.length}/{maxRefLimit} {t("studioRefsCount")}
          </span>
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
      </div>
    </div>
  );
}
