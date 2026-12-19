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
      <div className="relative h-60 sm:h-72 w-full overflow-hidden rounded-2xl border border-(--line) select-none">
        {/* After layer: crisp cinematic preview */}
        <img
          src="/styles/style_cinematic.webp"
          alt={t("featuresLandingStageAfter")}
          className="absolute inset-0 h-full w-full object-cover"
          draggable={false}
        />

        {/* Before layer: grayscale high-contrast sketch preview */}
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
          <img
            src="/styles/style_cinematic.webp"
            alt={t("featuresLandingStageBefore")}
            className="features-sketch-filter h-full w-full object-cover"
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
      overlayClass: "opacity-0",
    },
    {
      label: t("featuresInpaintRev2Label"),
      note: t("featuresInpaintRev2Note"),
      overlayClass: "top-4 left-6 right-6 h-16 opacity-100",
    },
    {
      label: t("featuresInpaintRev3Label"),
      note: t("featuresInpaintRev3Note"),
      overlayClass: "bottom-6 right-10 w-32 h-16 opacity-100",
    },
  ] as const;

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-5 sm:p-7">
      <div className="md:col-span-7 relative h-52 overflow-hidden rounded-2xl border border-(--line)">
        <img
          src="/styles/style_cinematic.webp"
          alt={t("slideImageInpaintTitle")}
          className={`h-full w-full object-cover transition-[filter] duration-200 ${
            rev === 0 ? "features-sketch-filter" : ""
          }`}
          draggable={false}
        />
        <div
          aria-hidden="true"
          className={`features-mask-region absolute rounded-2xl flex items-center justify-center gap-1.5 text-xs font-semibold text-(--text) transition-opacity duration-200 ${revisions[rev].overlayClass}`}
        >
          <Paintbrush className="h-3.5 w-3.5 text-(--accent)" />
          <span>{revisions[rev].label}</span>
        </div>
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

export function ImageRgbaVisual() {
  const { t } = useLanguage();
  const layers = ["text-title", "icon-badge", "background-alpha"];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 sm:p-7">
      <div className="features-checkerboard h-44 rounded-2xl border border-(--line) flex flex-col items-center justify-center gap-2 p-4">
        <div className="rounded-xl border border-(--accent)/55 bg-(--bg)/85 px-4 py-2 text-sm font-semibold text-(--text)">
          PNG • RGBA
        </div>
        <span className="rounded-md bg-(--bg)/80 px-2.5 py-0.5 text-xs text-(--muted)">
          {t("featuresRgbaCutoutLabel")}
        </span>
      </div>

      <div className="rounded-2xl border border-(--line) bg-(--raised) h-44 flex flex-col justify-center gap-2.5 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-(--accent)">
          <Layers aria-hidden="true" className="h-4 w-4" />
          <span>{t("featuresRgbaLayersTitle")}</span>
        </div>
        <div className="space-y-1.5 font-mono text-xs">
          {layers.map((layer) => (
            <div
              key={layer}
              className="rounded-lg border border-(--line) bg-(--surface) px-3 py-1.5 text-(--text)"
            >
              {`<g id="${layer}" />`}
            </div>
          ))}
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
