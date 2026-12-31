// /app/features/chat/components/ImageGenPreview.tsx
"use client";

import React, { useState, useCallback } from "react";
import { RefreshCw, Pencil, Expand, Copy, Download, Sparkles } from "lucide-react";
import { sanitizeImageUrl, sanitizeUrl } from "@/lib/utils/xssProtection";
import { resolveImageModelDisplay } from "@/lib/features/image-gen/modelCapabilities";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../hooks/useLanguage";
import { toast } from "@/lib/store/toastStore";
import ImageLightbox from "./ImageLightbox";

// ============================================
// Type Definitions
// ============================================

interface OriginalOptions {
  aspectRatio?: string;
  resolution?: string;
  background?: string;
  model?: string;
  style?: string;
  enhancer?: boolean;
}

interface ChatMessage {
  role: string;
  content: string;
  id?: string;
  meta?: {
    type?: string;
    imageUrl?: string;
    prompt?: string;
    originalOptions?: OriginalOptions;
    attachment?: {
      url: string;
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

interface ImageGenPreviewProps {
  message: ChatMessage;
  onRegenerate?: (message: ChatMessage) => void;
  onEdit?: (message: ChatMessage) => void;
}

// ============================================
// Helper: Format model name for display
// ============================================

const IMAGE_ASPECT_CLASS_MAP: Record<string, string> = {
  "1:1": "aspect-square",
  "16:9": "aspect-video",
  "9:16": "aspect-[9/16]",
  "4:3": "aspect-[4/3]",
  "3:4": "aspect-[3/4]",
  "3:2": "aspect-[3/2]",
  "2:3": "aspect-[2/3]",
  "21:9": "aspect-[21/9]",
  "5:4": "aspect-[5/4]",
  "4:5": "aspect-[4/5]",
  "1:4": "aspect-[1/4]",
  "4:1": "aspect-[4/1]",
  "1:8": "aspect-[1/8]",
  "8:1": "aspect-[8/1]",
};

export function resolveImageAspectClass(aspectRatio?: string): string {
  if (!aspectRatio) return "aspect-square";
  return IMAGE_ASPECT_CLASS_MAP[aspectRatio.trim()] ?? "aspect-square";
}

function formatModelName(model?: string): string {
  if (!model) return "";
  return resolveImageModelDisplay(model).label;
}

// ============================================
// Component
// ============================================

function ImageGenPreview({ message, onRegenerate, onEdit }: ImageGenPreviewProps) {
  const { t } = useLanguage();
  const [showLightbox, setShowLightbox] = useState(false);

  const imageUrl = message.meta?.attachment?.url;
  const prompt = message.meta?.prompt;
  const options = message.meta?.originalOptions;

  const handleCopyUrl = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!imageUrl) return;
      try {
        await navigator.clipboard.writeText(imageUrl);
        toast.success(t("imageCopySuccess") || "URL copied!");
      } catch {
        toast.error(t("error") || "Failed to copy");
      }
    },
    [imageUrl, t]
  );

  const handleDownload = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!imageUrl) return;
      const link = document.createElement("a");
      link.href = sanitizeUrl(imageUrl);
      link.download = `generated-${Date.now()}.png`;
      link.target = "_blank";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    },
    [imageUrl]
  );

  if (!imageUrl) return null;

  const hasOptions = options && (options.model || options.aspectRatio || options.enhancer);

  return (
    <>
      <div className="mt-4 rounded-xl overflow-hidden border border-(--line) shadow-sm w-full max-w-sm bg-(--surface)">
        {/* Image with accessible native button trigger & aspect-ratio lock to prevent CLS (D4-F05) */}
        <button
          type="button"
          className={cn(
            "relative block w-full text-left group cursor-pointer overflow-hidden bg-(--raised) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--ring)",
            resolveImageAspectClass(options?.aspectRatio)
          )}
          onClick={() => setShowLightbox(true)}
          aria-label={t("imageFullscreen") || "View fullscreen"}
        >
          <img
            src={sanitizeImageUrl(imageUrl)}
            alt={prompt || t("imagePreviewTitle")}
            className={cn(
              "w-full h-full object-cover transition-[scale] duration-200 ease-out pointer-fine:group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100",
              options?.background === "transparent" && "bg-checkerboard"
            )}
            loading="lazy"
          />

          {/* Mobile corner badge + Desktop hover/focus overlay */}
          <span
            aria-hidden="true"
            className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1.5 rounded-full border border-(--on-overlay)/20 bg-(--overlay) px-2.5 py-1 text-xs font-medium text-(--on-overlay) backdrop-blur-sm md:hidden"
          >
            <Expand className="w-3.5 h-3.5" />
            <span>{t("imageFullscreen")}</span>
          </span>
          <div className="hidden md:flex absolute inset-0 bg-(--overlay) opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-200 ease-out items-center justify-center pointer-events-none">
            <div className="flex items-center gap-2 px-4 py-2 bg-(--on-overlay)/10 backdrop-blur-sm rounded-full border border-(--on-overlay)/20">
              <Expand className="w-5 h-5 text-(--on-overlay)" />
              <span className="text-(--on-overlay) text-sm font-medium">
                {t("imageFullscreen") || "View"}
              </span>
            </div>
          </div>
        </button>

        {/* Metadata Badges */}
        {hasOptions && (
          <div className="flex flex-wrap gap-1.5 px-3 py-2 border-b border-(--line) bg-(--raised)/50">
            {options.model && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-(--accent)/20 text-(--accent) border border-(--accent)/30">
                {formatModelName(options.model)}
              </span>
            )}
            {options.resolution && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-(--raised) text-(--muted) border border-(--line)">
                {options.resolution}
              </span>
            )}
            {options.aspectRatio && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-(--raised) text-(--muted) border border-(--line)">
                {options.aspectRatio}
              </span>
            )}
            {options.style && options.style !== "none" && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-(--success)/20 text-(--success) border border-(--success)/30 capitalize">
                {options.style.replace("-", " ")}
              </span>
            )}
            {options.enhancer && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-(--soft) text-(--accent) border border-(--accent)/30 flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                {t("imageEnhancerMagic")}
              </span>
            )}
          </div>
        )}

        {/* Prompt Footer */}
        <div className="bg-(--raised) px-3 py-2 text-xs text-(--muted) border-b border-(--line)">
          <p className="truncate max-w-full" title={prompt}>
            {prompt}
          </p>
        </div>

        {/* Action Footer */}
        <div className="bg-(--surface) px-2 py-1.5 flex justify-between items-center">
          {/* Left: Quick Actions */}
          <div className="flex gap-1">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-md hover:bg-(--raised-hover) text-(--muted) hover:text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              title={t("imageCopyUrl") || "Copy URL"}
              aria-label={t("imageCopyUrl") || "Copy URL"}
            >
              <Copy aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-md hover:bg-(--raised-hover) text-(--muted) hover:text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              title={t("studioDownload") || "Download"}
              aria-label={t("studioDownload") || "Download"}
            >
              <Download aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Right: Regenerate/Edit */}
          <div className="flex gap-1">
            {onRegenerate && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRegenerate(message);
                }}
                className="inline-flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-md hover:bg-(--raised-hover) text-(--muted) hover:text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                title={t("regenerate") || "Regenerate Image"}
                aria-label={t("regenerate") || "Regenerate Image"}
              >
                <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(message);
                }}
                className="inline-flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-md hover:bg-(--raised-hover) text-(--muted) hover:text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                title={t("edit") || "Edit Prompt"}
                aria-label={t("edit") || "Edit Prompt"}
              >
                <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox Modal */}
      <ImageLightbox
        isOpen={showLightbox}
        onClose={() => setShowLightbox(false)}
        imageUrl={imageUrl}
        imageAlt={prompt || t("imagePreviewTitle")}
        prompt={prompt}
      />
    </>
  );
}

export default React.memo(ImageGenPreview);
