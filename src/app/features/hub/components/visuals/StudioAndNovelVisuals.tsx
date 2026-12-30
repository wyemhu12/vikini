"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  FileDown,
  GitBranch,
  Layers,
  MapPin,
  MoveHorizontal,
  Paintbrush,
  Users,
} from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

export function ImageCompareVisual() {
  const { t } = useLanguage();
  const [split, setSplit] = useState(50);

  return (
    <div className="p-4 sm:p-6">
      <div className="relative aspect-video max-h-96 mx-auto w-full overflow-hidden rounded-2xl border border-(--line) select-none bg-(--bg)">
        {/* After layer: crisp 16:9 golden-hour architectural photograph */}
        <img
          src="/features/compare-8k-after.png"
          alt={t("featuresLandingStageAfter")}
          className="absolute inset-0 h-full w-full object-cover"
          draggable={false}
        />

        {/* Before layer: pixel-aligned architectural pencil & ink sketch */}
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
          <img
            src="/features/compare-8k-before.png"
            alt={t("featuresLandingStageBefore")}
            className="h-full w-full object-cover"
            draggable={false}
          />
        </div>

        {/* Divider handle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-(--accent)"
          style={{ left: `${split}%` }}
        >
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full border border-(--accent) bg-(--bg) text-(--accent) features-cta-glow">
            <MoveHorizontal className="h-4 w-4" />
          </div>
        </div>

        <input
          type="range"
          min={10}
          max={90}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          aria-label={t("featuresLandingStageCompareLabel")}
          className="features-compare-range absolute inset-0 h-full w-full opacity-0 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--ring)"
        />

        <span className="pointer-events-none absolute top-3 left-3 rounded-lg border border-(--line) bg-(--bg)/85 px-2.5 py-1 text-xs font-semibold text-(--text)">
          {t("featuresLandingStageBefore")}
        </span>
        <span className="pointer-events-none absolute top-3 right-3 rounded-lg border border-(--accent)/40 bg-(--bg)/85 px-2.5 py-1 text-xs font-semibold text-(--accent)">
          {t("featuresLandingStageAfter")}
        </span>
        <span className="pointer-events-none absolute bottom-3 right-3 rounded-lg border border-(--line) bg-(--bg)/85 px-2.5 py-1 text-xs font-medium text-(--muted)">
          {t("featuresLandingStageBatchLabel")}
        </span>
      </div>
    </div>
  );
}

export function ImageInpaintVisual() {
  const { t } = useLanguage();
  const [rev, setRev] = useState<0 | 1 | 2>(1);

  const revisions = [
    {
      label: t("featuresInpaintRev1Label"),
      note: t("featuresInpaintRev1Note"),
      src: "/features/inpaint-v1.png",
      maskStyle: null as React.CSSProperties | null,
      badgeAlign: "top-2 left-2",
    },
    {
      label: t("featuresInpaintRev2Label"),
      note: t("featuresInpaintRev2Note"),
      src: "/features/inpaint-v2.png",
      maskStyle: { left: "11%", top: "3%", width: "46.5%", height: "37%" },
      badgeAlign: "top-2 left-2",
    },
    {
      label: t("featuresInpaintRev3Label"),
      note: t("featuresInpaintRev3Note"),
      src: "/features/inpaint-v3.png",
      maskStyle: { left: "70.5%", top: "24%", width: "17.5%", height: "56.5%" },
      badgeAlign: "-top-8 right-0",
    },
  ] as const;

  const active = revisions[rev];

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-5 sm:p-7">
      <div className="md:col-span-7 relative aspect-video w-full overflow-hidden rounded-2xl border border-(--line) bg-(--bg)">
        <img
          src={active.src}
          alt={active.label}
          className="h-full w-full object-cover transition-opacity duration-200"
          draggable={false}
        />
        {active.maskStyle && (
          <div
            key={rev}
            aria-hidden="true"
            className="features-mask-region absolute rounded-xl animate-in fade-in-0 zoom-in-95"
            style={active.maskStyle}
          >
            <span
              className={`absolute ${active.badgeAlign} inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-(--accent)/55 bg-(--bg)/90 px-2.5 py-1 text-xs font-semibold text-(--text)`}
            >
              <Paintbrush className="h-3.5 w-3.5 text-(--accent) shrink-0" />
              <span>{active.label}</span>
            </span>
          </div>
        )}
      </div>

      <div className="md:col-span-5 space-y-2.5">
        {revisions.map((item, idx) => {
          const isSelected = idx === rev;
          return (
            <button
              key={item.label}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setRev(idx as 0 | 1 | 2)}
              className={`w-full text-left rounded-xl border px-4 py-3 space-y-1 cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                isSelected
                  ? "features-glass-card-active text-(--text)"
                  : "border-(--line) bg-(--surface) text-(--muted) hover:bg-(--raised-hover)"
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className={isSelected ? "text-(--accent)" : "text-(--text)"}>
                  {item.label}
                </span>
                <Layers aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
              </div>
              <p className="text-xs text-(--muted) leading-snug">{item.note}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

type RgbaBackdrop = "checker" | "dark" | "light";

export function ImageRgbaVisual() {
  const { t } = useLanguage();
  const [backdrop, setBackdrop] = useState<RgbaBackdrop>("checker");
  const [visibleLayers, setVisibleLayers] = useState({
    bg: true,
    emblem: true,
    text: true,
  });

  const toggleLayer = (key: keyof typeof visibleLayers) => {
    setVisibleLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const backdropOptions: ReadonlyArray<{ id: RgbaBackdrop; label: string; className: string }> = [
    { id: "checker", label: t("featuresRgbaBgChecker"), className: "features-checkerboard" },
    { id: "dark", label: t("featuresRgbaBgDark"), className: "features-preview-dark" },
    { id: "light", label: t("featuresRgbaBgLight"), className: "features-preview-light" },
  ];

  const activeBackdropClass =
    backdropOptions.find((opt) => opt.id === backdrop)?.className ?? "features-checkerboard";

  const layerControls: ReadonlyArray<{
    id: keyof typeof visibleLayers;
    label: string;
    tag: string;
  }> = [
    { id: "bg", label: t("featuresRgbaLayerBg"), tag: '<g id="background-shape" />' },
    { id: "emblem", label: t("featuresRgbaLayerEmblem"), tag: '<g id="main-emblem" />' },
    { id: "text", label: t("featuresRgbaLayerText"), tag: '<g id="headline-text" />' },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 sm:p-7">
      {/* Left panel: RGBA transparent subject cutout over switchable backdrop */}
      <div className="flex flex-col gap-3 rounded-2xl border border-(--line) bg-(--raised) p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-(--accent)">
            {t("featuresRgbaCutoutLabel")}
          </span>
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label={t("featuresRgbaCutoutLabel")}
          >
            {backdropOptions.map((opt) => {
              const isSelected = opt.id === backdrop;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setBackdrop(opt.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                    isSelected
                      ? "border-(--accent)/60 bg-(--soft) text-(--text)"
                      : "border-(--line) bg-(--surface) text-(--muted) hover:text-(--text)"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className={`${activeBackdropClass} h-44 rounded-xl border border-(--line) flex items-center justify-center p-4 transition-colors duration-200`}
        >
          <svg
            viewBox="0 0 180 140"
            className="h-32 w-40 features-cutout-shadow"
            role="img"
            aria-label={t("featuresRgbaCutoutLabel")}
          >
            <defs>
              <linearGradient id="vikiniPrismTop" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#a8c2ff" />
                <stop offset="100%" stopColor="#5c7cfa" />
              </linearGradient>
              <linearGradient id="vikiniPrismLeft" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#4c6ef5" />
                <stop offset="100%" stopColor="#263b8c" />
              </linearGradient>
              <linearGradient id="vikiniPrismRight" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#34d399" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.96" />
              </linearGradient>
            </defs>
            <polygon points="90,14 146,48 90,82 34,48" fill="url(#vikiniPrismTop)" />
            <polygon points="34,48 90,82 90,128 34,94" fill="url(#vikiniPrismLeft)" />
            <polygon points="146,48 90,82 90,128 146,94" fill="url(#vikiniPrismRight)" />
            <polyline
              points="90,14 146,48 90,82 34,48 90,14"
              fill="none"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="1.5"
            />
            <line
              x1="90"
              y1="82"
              x2="90"
              y2="128"
              stroke="rgba(255,255,255,0.35)"
              strokeWidth="1.5"
            />
            <circle cx="90" cy="48" r="10" fill="rgba(255,255,255,0.88)" />
          </svg>
        </div>
      </div>

      {/* Right panel: Live interactive SVG layer stack */}
      <div className="flex flex-col gap-3 rounded-2xl border border-(--line) bg-(--raised) p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-(--accent)">
          <Layers aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>{t("featuresRgbaLayersTitle")}</span>
        </div>

        <div className="features-checkerboard flex h-24 items-center justify-center rounded-xl border border-(--line) px-4">
          <svg
            viewBox="0 0 280 76"
            className="h-full w-full max-w-xs"
            role="img"
            aria-label={t("featuresRgbaLayersTitle")}
          >
            {visibleLayers.bg && (
              <g id="background-shape">
                <rect
                  x="12"
                  y="10"
                  width="256"
                  height="56"
                  rx="14"
                  fill="rgba(126,160,255,0.16)"
                  stroke="rgba(126,160,255,0.65)"
                  strokeWidth="1.5"
                />
              </g>
            )}
            {visibleLayers.emblem && (
              <g id="main-emblem">
                <polygon points="48,20 66,30 48,40 30,30" fill="#7ea0ff" />
                <polygon points="30,30 48,40 48,56 30,46" fill="#4c6ef5" />
                <polygon points="66,30 48,40 48,56 66,46" fill="#34d399" />
              </g>
            )}
            {visibleLayers.text && (
              <g id="headline-text">
                <text
                  x="86"
                  y="36"
                  fill="#eef1f7"
                  fontSize="16"
                  fontWeight="700"
                  fontFamily="ui-sans-serif, system-ui, sans-serif"
                >
                  Vikini Studio
                </text>
                <text
                  x="86"
                  y="52"
                  fill="#a3adc2"
                  fontSize="11"
                  fontFamily="ui-monospace, monospace"
                >
                  {t("featuresRgbaSvgSubtitle")}
                </text>
              </g>
            )}
          </svg>
        </div>

        <div className="space-y-1.5">
          {layerControls.map((layer) => {
            const isVisible = visibleLayers[layer.id];
            return (
              <button
                key={layer.id}
                type="button"
                aria-pressed={isVisible}
                onClick={() => toggleLayer(layer.id)}
                className={`w-full flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                  isVisible
                    ? "border-(--accent)/50 bg-(--surface) text-(--text)"
                    : "border-(--line) bg-(--bg)/60 text-(--faint) line-through"
                }`}
              >
                <span className="font-semibold truncate">{layer.label}</span>
                <span className="font-mono text-(--muted) shrink-0">
                  {isVisible ? t("featuresRgbaLayerVisible") : t("featuresRgbaLayerHidden")}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function NovelEditorVisual() {
  const { t } = useLanguage();
  return (
    <div className="p-5 sm:p-7">
      <div className="mx-auto max-w-2xl rounded-2xl border border-(--line) bg-(--surface) p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--line) pb-2.5 text-xs text-(--muted)">
          <span className="inline-flex items-center gap-1.5 font-semibold text-(--text)">
            <BookOpen aria-hidden="true" className="h-4 w-4 text-(--accent)" />
            Tiptap
          </span>
          <span className="rounded-full border border-(--line) bg-(--raised) px-2.5 py-0.5 text-xs">
            {t("featuresNovelWordCount")}
          </span>
        </div>
        <div className="font-serif text-lg font-semibold text-(--text)">
          {t("featuresNovelChapterHeading")}
        </div>
        <p className="font-serif text-sm text-(--muted) leading-relaxed">
          {t("featuresNovelExcerpt")}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-(--accent)/40 bg-(--soft) px-2.5 py-1 text-xs font-medium text-(--accent)">
            <Users aria-hidden="true" className="h-3.5 w-3.5" />
            {t("featuresLandingStageCodexChar")}
          </span>
        </div>
      </div>
    </div>
  );
}

export function NovelCodexVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 sm:p-7">
      <div className="features-glass-card rounded-2xl p-5 space-y-3">
        <div className="text-xs font-semibold text-(--accent)">{t("slideNovelCodexTag")}</div>
        <div className="space-y-2">
          <div className="flex items-center gap-2 rounded-xl border border-(--line) bg-(--raised) px-3.5 py-2.5 text-sm font-medium text-(--text)">
            <Users aria-hidden="true" className="h-4 w-4 text-(--accent) shrink-0" />
            <span>{t("featuresLandingStageCodexChar")}</span>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-(--line) bg-(--raised) px-3.5 py-2.5 text-sm font-medium text-(--text)">
            <MapPin aria-hidden="true" className="h-4 w-4 text-(--success) shrink-0" />
            <span>{t("featuresNovelCodexLocation")}</span>
          </div>
        </div>
      </div>

      <div className="features-glass-card rounded-2xl p-5 space-y-3">
        <div className="text-xs font-semibold text-(--accent)">{t("featuresNovelPlotAct")}</div>
        <div className="space-y-2">
          <div className="rounded-xl border border-(--accent)/40 bg-(--soft) px-3.5 py-3 text-sm font-semibold text-(--text)">
            {t("featuresNovelPlotScene")}
          </div>
          <p className="text-xs text-(--muted) leading-relaxed">{t("slideNovelCodexHl2")}</p>
        </div>
      </div>
    </div>
  );
}

export function NovelPromptStudioVisual() {
  const { t } = useLanguage();
  const steps = [
    t("slideNovelCodexTag"),
    t("featuresLandingStagePromptNodes"),
    t("featuresNovelPipelineDraft"),
  ];

  return (
    <div className="p-5 sm:p-7 space-y-4">
      <div className="inline-flex items-center gap-2 rounded-full border border-(--accent)/35 bg-(--soft) px-3 py-1 text-xs font-semibold text-(--accent)">
        <GitBranch aria-hidden="true" className="h-3.5 w-3.5" />
        <span>{t("slideNovelPromptTag")}</span>
      </div>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        {steps.map((step, idx) => (
          <React.Fragment key={step}>
            <div className="flex-1 rounded-xl border border-(--line) bg-(--surface) px-4 py-4 text-center text-sm font-semibold text-(--text)">
              {step}
            </div>
            {idx < steps.length - 1 && (
              <ArrowRight
                aria-hidden="true"
                className="h-4 w-4 text-(--accent) shrink-0 self-center rotate-90 sm:rotate-0"
              />
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export function NovelExportVisual() {
  const { t } = useLanguage();
  return (
    <div className="flex flex-wrap items-center justify-center gap-4 p-6 sm:p-10">
      {[".docx", ".epub"].map((ext) => (
        <div
          key={ext}
          className="features-glass-card rounded-2xl px-8 py-6 flex flex-col items-center gap-2.5 min-w-40"
        >
          <FileDown aria-hidden="true" className="h-7 w-7 text-(--accent)" />
          <span className="text-lg font-bold font-mono text-(--text)">{ext}</span>
          <span className="text-xs text-(--muted)">{t("slideNovelExportTag")}</span>
        </div>
      ))}
    </div>
  );
}
