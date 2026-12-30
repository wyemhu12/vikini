"use client";

import { cn } from "@/lib/utils/cn";
import { Palette, Search } from "lucide-react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { useState } from "react";
import { StudioPreviewImage } from "./StudioPreviewImage";

interface StyleSelectorProps {
  selectedStyle: string;
  onSelect: (style: string) => void;
}

export const STYLE_THUMBNAIL_DIMENSIONS = { width: 192, height: 192 } as const;

// Style preview image map - maps style id to /styles/ image path
export const STYLE_THUMBNAILS: Record<string, string> = {
  photorealistic: "/styles/style_photorealistic.webp",
  anime: "/styles/style_anime.webp",
  "digital-art": "/styles/style_digital_art.webp",
  cinematic: "/styles/style_cinematic.webp",
  "3d-render": "/styles/style_3d_render.webp",
  watercolor: "/styles/style_watercolor.webp",
  "oil-painting": "/styles/style_oil_painting.webp",
  "sketch-pencil": "/styles/style_sketch.webp",
  "pop-art": "/styles/style_pop_art.webp",
  minimalist: "/styles/style_minimalist.webp",
  surrealist: "/styles/style_surrealist.webp",
  "pixel-art": "/styles/style_pixel_art.webp",
  isometric: "/styles/style_isometric.webp",
  "low-poly": "/styles/style_low_poly.webp",
  steampunk: "/styles/style_steampunk.webp",
  cyberpunk: "/styles/style_cyberpunk.webp",
  "fantasy-art": "/styles/style_fantasy_art.webp",
  "art-nouveau": "/styles/style_art_nouveau.webp",
};

const STYLES = [
  { id: "none", labelKey: "styleNone" },
  { id: "photorealistic", labelKey: "stylePhoto" },
  { id: "anime", labelKey: "styleAnime" },
  { id: "digital-art", labelKey: "styleDigital" },
  { id: "cinematic", labelKey: "styleCinema" },
  { id: "3d-render", labelKey: "style3d" },
  { id: "watercolor", labelKey: "styleWatercolor" },
  { id: "oil-painting", labelKey: "styleOilPainting" },
  { id: "sketch-pencil", labelKey: "styleSketch" },
  { id: "pop-art", labelKey: "stylePopArt" },
  { id: "minimalist", labelKey: "styleMinimalist" },
  { id: "surrealist", labelKey: "styleSurrealist" },
  { id: "pixel-art", labelKey: "stylePixelArt" },
  { id: "isometric", labelKey: "styleIsometric" },
  { id: "low-poly", labelKey: "styleLowPoly" },
  { id: "steampunk", labelKey: "styleSteampunk" },
  { id: "cyberpunk", labelKey: "styleCyberpunk" },
  { id: "fantasy-art", labelKey: "styleFantasy" },
  { id: "art-nouveau", labelKey: "styleArtNouveau" },
] as const;

export default function StyleSelector({ selectedStyle, onSelect }: StyleSelectorProps) {
  const { t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState("");

  const filteredStyles = searchQuery
    ? STYLES.filter(
        (s) => s.id === "none" || t(s.labelKey).toLowerCase().includes(searchQuery.toLowerCase())
      )
    : STYLES;

  return (
    <div className="space-y-2">
      {/* Search when many styles */}
      <div className="relative">
        <Search
          aria-hidden="true"
          className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-(--muted)"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t("styleSearch") || "Search styles..."}
          aria-label={t("styleSearch") || "Search styles"}
          className="w-full pl-7 pr-3 py-1.5 rounded-lg bg-(--raised) border border-(--line) text-xs text-(--text) placeholder:text-(--muted) focus:outline-none focus:ring-1 focus:ring-(--ring)"
        />
      </div>

      <div className="grid grid-cols-3 gap-2 max-h-[320px] overflow-y-auto custom-scrollbar pr-0.5">
        {filteredStyles.map((s) => {
          const isSelected = selectedStyle === s.id;
          const thumbnail = STYLE_THUMBNAILS[s.id];
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(s.id)}
              className={cn(
                "group flex flex-col items-center justify-end rounded-xl border transition-colors duration-200 h-24 relative overflow-hidden",
                isSelected
                  ? "border-(--accent) ring-2 ring-(--accent)/50 shadow-lg"
                  : "border-(--line) hover:border-(--accent) hover:shadow-md"
              )}
            >
              {/* Thumbnail background or gradient fallback */}
              {thumbnail ? (
                <StudioPreviewImage
                  src={thumbnail}
                  alt=""
                  width={STYLE_THUMBNAIL_DIMENSIONS.width}
                  height={STYLE_THUMBNAIL_DIMENSIONS.height}
                  loading="lazy"
                  fetchPriority="low"
                  decoding="async"
                  containerClassName="absolute inset-0 h-full w-full bg-(--surface)"
                  imgClassName="h-full w-full object-cover pointer-fine:group-hover:scale-[1.04] motion-reduce:group-hover:scale-100"
                />
              ) : (
                /* "None" style - icon fallback */
                <div className="absolute inset-0 bg-(--raised) flex items-center justify-center">
                  <Palette aria-hidden="true" className="w-8 h-8 text-(--muted) opacity-40" />
                </div>
              )}

              {/* Gradient overlay for text readability */}
              <div className="absolute inset-0 bg-gradient-to-t from-(--overlay) via-(--overlay) to-transparent" />

              {/* Label */}
              <span
                className={cn(
                  "relative z-10 text-xs font-semibold w-full text-center px-1 pb-1.5 transition-colors leading-tight drop-shadow-md",
                  isSelected ? "text-(--on-overlay)" : "text-(--on-overlay)/90"
                )}
              >
                {t(s.labelKey)}
              </span>

              {/* Selected indicator */}
              {isSelected && (
                <div
                  aria-hidden="true"
                  className="absolute top-1 right-1 w-3 h-3 rounded-full bg-(--accent) border-2 border-(--on-overlay) shadow-md z-10"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
