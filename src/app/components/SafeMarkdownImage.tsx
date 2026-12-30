"use client";

import React from "react";
import { ExternalLink, ImageOff } from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { isAllowedMarkdownImageUrl, isValidUrl, sanitizeUrl } from "@/lib/utils/xssProtection";

export interface SafeMarkdownImageProps {
  src?: string | Blob;
  alt?: string;
  title?: string;
  className?: string;
}

/**
 * Safe Markdown `<img>` renderer (D2-F03).
 * - Allowlisted origins, safe relative paths, and raster base64 data URIs render `<img>`.
 * - Other valid http(s) URLs render a click-to-open external link (never auto-fetched).
 * - Invalid/dangerous URLs (`javascript:`, `data:image/svg+xml`, `/\attacker.com`) render a non-clickable badge.
 */
export function SafeMarkdownImage({ src, alt, title, className = "" }: SafeMarkdownImageProps) {
  const { t } = useLanguage();
  const rawSrc = typeof src === "string" ? src.trim() : "";
  const label = alt?.trim() || "";

  if (rawSrc && isAllowedMarkdownImageUrl(rawSrc)) {
    return (
      <img
        src={rawSrc}
        alt={label}
        title={title}
        loading="lazy"
        decoding="async"
        className={`max-w-full h-auto rounded-lg my-2 border border-(--line) ${className}`}
      />
    );
  }

  if (rawSrc && isValidUrl(rawSrc)) {
    const safeHref = sanitizeUrl(rawSrc);
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded-md border border-(--line) bg-(--raised) px-2.5 py-1 text-xs font-medium text-(--accent) hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) my-1"
      >
        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>
          {t("markdownOpenExternalImage")}
          {label ? `: ${label}` : ""}
        </span>
      </a>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-(--line) bg-(--raised) px-2.5 py-1 text-xs text-(--muted) my-1">
      <ImageOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>
        {t("markdownExternalImageBlocked")}
        {label ? `: ${label}` : ""}
      </span>
    </span>
  );
}

export default SafeMarkdownImage;
