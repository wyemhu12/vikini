"use client";

import React, { useState } from "react";
import {
  AudioLines,
  Code2,
  FileSpreadsheet,
  FileText,
  Layers,
  Mic,
  MoveHorizontal,
  Paintbrush,
  Presentation,
  Sparkles,
} from "lucide-react";
import type { HeroVisualId } from "@/lib/features/hub/featuresCatalog";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

const DICTATION_BARS = [30, 58, 86, 44, 96, 62, 74, 38, 88, 52, 66, 32];

function AutoRouterVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-5 sm:p-7">
      <div className="md:col-span-4 rounded-2xl border border-(--accent)/40 bg-(--soft) p-4 space-y-2">
        <div className="text-xs font-semibold text-(--accent)">
          {t("featuresLandingStageAutoRouter")}
        </div>
        <p className="text-sm font-medium text-(--text)">{t("featGroupChatEx1")}</p>
      </div>
      <div className="hidden md:flex md:col-span-3 items-center justify-center">
        <svg viewBox="0 0 120 110" className="w-full h-24 text-(--accent)" aria-hidden="true">
          <path
            d="M4 55 C45 55, 55 18, 116 18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="features-flow-dash"
          />
          <path
            d="M4 55 H116"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="features-flow-dash"
          />
          <path
            d="M4 55 C45 55, 55 92, 116 92"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="features-flow-dash"
          />
        </svg>
      </div>
      <div className="md:col-span-5 grid gap-2.5">
        {["Gemini", "Claude", "Groq", "OpenRouter"].map((name, idx) => (
          <div
            key={name}
            className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm font-semibold ${
              idx === 0
                ? "border-(--accent)/50 bg-(--raised-hover) text-(--text)"
                : "border-(--line) bg-(--surface) text-(--muted)"
            }`}
          >
            <span>{name}</span>
            <span
              className={`h-2.5 w-2.5 rounded-full ${idx === 0 ? "bg-(--accent)" : "bg-(--line)"}`}
              aria-hidden="true"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function MultiModelVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 sm:p-7">
      {[
        { name: "Gemini", note: t("slideChatModelsHl1"), winner: true },
        { name: "Claude", note: t("slideChatModelsHl2"), winner: false },
      ].map((card) => (
        <div
          key={card.name}
          className={`flex flex-col justify-between rounded-2xl border p-5 space-y-3 ${
            card.winner ? "border-(--accent)/50 bg-(--raised)" : "border-(--line) bg-(--surface)"
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-(--text)">{card.name}</span>
              <Sparkles aria-hidden="true" className="h-4 w-4 text-(--accent)" />
            </div>
            <div className="space-y-2" aria-hidden="true">
              <div className="h-2.5 w-4/5 rounded-full bg-(--line)" />
              <div className="h-2.5 w-full rounded-full bg-(--line)/75" />
              <div className="h-2.5 w-3/5 rounded-full bg-(--line)/55" />
            </div>
            <p className="text-xs text-(--muted) leading-relaxed">{card.note}</p>
          </div>
          <div className="flex items-center justify-end pt-2 border-t border-(--line)/60">
            <span
              className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-semibold ${
                card.winner
                  ? "bg-(--accent) text-(--on-accent)"
                  : "border border-(--line) bg-(--raised) text-(--muted)"
              }`}
            >
              {t("compareChatChooseWinner")}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function GoogleDocsVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-5 sm:p-7">
      <div className="md:col-span-5 space-y-2.5">
        <div className="flex items-center gap-3 rounded-xl border border-(--line) bg-(--raised) p-3">
          <FileText aria-hidden="true" className="h-5 w-5 text-(--accent) shrink-0" />
          <span className="text-sm font-medium text-(--text)">
            {t("featuresLandingStageDocsTag")}
          </span>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-(--line) bg-(--raised) p-3">
          <FileSpreadsheet aria-hidden="true" className="h-5 w-5 text-(--success) shrink-0" />
          <span className="text-sm font-medium text-(--text)">Sheets</span>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-(--line) bg-(--raised) p-3">
          <Presentation aria-hidden="true" className="h-5 w-5 text-(--warning) shrink-0" />
          <span className="text-sm font-medium text-(--text)">Slides</span>
        </div>
      </div>
      <div className="hidden md:flex md:col-span-2 items-center justify-center">
        <svg viewBox="0 0 80 20" className="w-full h-5 text-(--accent)" aria-hidden="true">
          <path
            d="M2 10 H78"
            stroke="currentColor"
            strokeWidth="2"
            className="features-flow-dash"
          />
        </svg>
      </div>
      <div className="md:col-span-5 rounded-2xl border border-(--accent)/35 bg-(--surface) p-5 space-y-2.5">
        <div className="text-xs font-semibold text-(--accent)">{t("slideChatDocsTag")}</div>
        <p className="text-sm text-(--text) leading-relaxed">{t("featGroupChatEx2")}</p>
      </div>
    </div>
  );
}

function LiveDuplexVisual() {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col md:flex-row items-center justify-center gap-8 p-6 sm:p-10">
      <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-full border border-(--accent)/25 animate-pulse"
        />
        <div className="features-live-orb flex h-28 w-28 items-center justify-center rounded-full">
          <AudioLines aria-hidden="true" className="h-10 w-10 text-(--on-accent)" />
        </div>
      </div>
      <div className="max-w-md space-y-3 text-center md:text-left">
        <div className="inline-flex items-center gap-2 rounded-full border border-(--success)/35 bg-(--success)/10 px-3 py-1 text-xs font-semibold text-(--success)">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-(--success)" />
          <span>{t("featuresLandingStageInterrupt")}</span>
        </div>
        <div className="flex items-center justify-center md:justify-start gap-1 h-10">
          {DICTATION_BARS.map((height, idx) => (
            <span
              key={idx}
              className="features-wave-bar w-1.5 rounded-full bg-(--accent)"
              style={{ height: `${height}%`, animationDelay: `${idx * 0.1}s` }}
            />
          ))}
        </div>
        <p className="text-sm text-(--muted)">{t("featuresLandingStageCaption")}</p>
      </div>
    </div>
  );
}

function LiveVisionVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center p-5 sm:p-7">
      <div className="md:col-span-8 relative overflow-hidden rounded-2xl border border-(--line) bg-(--bg) p-4 space-y-2 font-mono text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-(--line)">
          <span className="inline-flex items-center gap-1.5 text-(--muted)">
            <Code2 aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
            stream.ts
          </span>
          <span className="rounded-full bg-(--soft) px-2.5 py-0.5 text-(--accent) font-sans font-semibold">
            {t("featuresLandingStageEchoFree")}
          </span>
        </div>
        <div aria-hidden="true" className="features-scan-line absolute inset-x-0 top-12 h-0.5" />
        <p className="text-(--muted)">const session = await live.connect(token);</p>
        <p className="text-(--accent)">session.shareScreen({`{ fps: 1, echoFree: true }`});</p>
        <p className="text-(--muted)">return session.listen({`{ bargeIn: true }`});</p>
        <p className="text-(--faint)">// {t("featuresLandingStageCaption")}</p>
      </div>
      <div className="md:col-span-4 space-y-2.5">
        {[
          t("featuresLandingStageGemCode"),
          t("featuresLandingStageGemCoach"),
          t("featuresLandingStageGemTutor"),
        ].map((gem, idx) => (
          <div
            key={gem}
            className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${
              idx === 0
                ? "border-(--accent)/50 bg-(--soft) text-(--text)"
                : "border-(--line) bg-(--surface) text-(--muted)"
            }`}
          >
            {gem}
          </div>
        ))}
      </div>
    </div>
  );
}

function LiveGemsVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-5 sm:p-7">
      {[
        { label: t("featuresLandingStageGemCode"), active: true },
        { label: t("featuresLandingStageGemTutor"), active: false },
        { label: t("featuresLandingStageRagDims"), active: false },
      ].map((item) => (
        <div
          key={item.label}
          className={`rounded-2xl border p-5 space-y-2 ${
            item.active
              ? "features-glass-card-active text-(--text)"
              : "features-glass-card text-(--muted)"
          }`}
        >
          <Sparkles aria-hidden="true" className="h-5 w-5 text-(--accent)" />
          <div className="text-sm font-semibold text-(--text)">{item.label}</div>
          <div className="text-xs text-(--muted)">{t("featuresLandingStageLiveBadge")}</div>
        </div>
      ))}
    </div>
  );
}

function ImageCompareVisual() {
  const { t } = useLanguage();
  const [split, setSplit] = useState(50);

  return (
    <div className="p-4 sm:p-6">
      <div className="relative h-60 sm:h-72 w-full overflow-hidden rounded-2xl border border-(--line) select-none">
        {/* After layer: 8K render */}
        <div className="features-studio-render absolute inset-0 flex items-center justify-center">
          <div className="h-32 w-32 sm:h-40 sm:w-40 rounded-3xl border border-(--accent)/50 bg-(--soft) rotate-12 shadow-lg flex items-center justify-center">
            <Sparkles aria-hidden="true" className="h-12 w-12 text-(--accent) -rotate-12" />
          </div>
        </div>

        {/* Before layer: wireframe sketch + mask clipped by split% */}
        <div
          className="features-studio-sketch absolute inset-0 flex items-center justify-center"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
        >
          <div className="h-32 w-32 sm:h-40 sm:w-40 rounded-3xl border-2 border-dashed border-(--accent)/65 rotate-12 flex items-center justify-center">
            <Paintbrush aria-hidden="true" className="h-10 w-10 text-(--muted) -rotate-12" />
          </div>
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

        {/* Accessible range control overlay */}
        <input
          type="range"
          min={10}
          max={90}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          aria-label={t("featuresLandingStageCompareLabel")}
          className="features-compare-range absolute inset-0 h-full w-full opacity-0 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--ring)"
        />

        {/* Corner labels */}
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

function ImageInpaintVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-5 sm:p-7">
      <div className="md:col-span-7 features-studio-sketch h-44 rounded-2xl border border-(--line) relative flex items-center justify-center">
        <div className="h-24 w-44 rounded-full border-2 border-dashed border-(--accent) bg-(--soft) flex items-center justify-center gap-2 text-xs font-semibold text-(--accent)">
          <Paintbrush aria-hidden="true" className="h-4 w-4" />
          <span>{t("slideImageInpaintTag")}</span>
        </div>
      </div>
      <div className="md:col-span-5 space-y-2.5">
        {["v1", "v2", "v3"].map((rev, idx) => (
          <div
            key={rev}
            className={`rounded-xl border px-4 py-2.5 text-sm font-medium flex items-center justify-between ${
              idx === 2
                ? "border-(--accent)/50 bg-(--soft) text-(--text)"
                : "border-(--line) bg-(--surface) text-(--muted)"
            }`}
          >
            <span>{rev}</span>
            <Layers aria-hidden="true" className="h-4 w-4 text-(--accent)" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ImageRgbaVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 sm:p-7">
      <div className="features-checkerboard h-40 rounded-2xl border border-(--line) flex items-center justify-center">
        <div className="rounded-xl border border-(--accent)/50 bg-(--bg)/85 px-4 py-2 text-sm font-semibold text-(--text)">
          PNG • RGBA
        </div>
      </div>
      <div className="rounded-2xl border border-(--line) bg-(--raised) h-40 flex flex-col items-center justify-center gap-2 p-4 text-center">
        <Layers aria-hidden="true" className="h-7 w-7 text-(--accent)" />
        <span className="text-sm font-semibold text-(--text)">SVG</span>
        <span className="text-xs text-(--muted)">{t("slideImageRgbaTitle")}</span>
      </div>
    </div>
  );
}

function DictationSmartVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-5 sm:p-7">
      <div className="md:col-span-5 rounded-2xl border border-(--line) bg-(--surface) p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-(--muted)">
          <Mic aria-hidden="true" className="h-4 w-4 text-(--accent)" />
          <span>{t("featuresLandingStageDictationRaw")}</span>
        </div>
        <div className="flex items-center gap-1 h-8">
          {DICTATION_BARS.slice(0, 10).map((height, idx) => (
            <span
              key={idx}
              className="features-wave-bar w-1 rounded-full bg-(--accent)"
              style={{ height: `${height}%`, animationDelay: `${idx * 0.09}s` }}
            />
          ))}
        </div>
      </div>
      <div className="md:col-span-7 rounded-2xl border border-(--accent)/45 bg-(--soft) p-5 space-y-2">
        <div className="text-xs font-semibold text-(--accent)">{t("slideDictationSmartTag")}</div>
        <p className="text-sm font-medium text-(--text) leading-relaxed">
          {t("featuresLandingStageDictationSample")}
        </p>
      </div>
    </div>
  );
}

function DictationEverywhereVisual() {
  const { t } = useLanguage();
  const targets = ["Chat", "Novelcrafter", "Image Studio"];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-5 sm:p-7">
      {targets.map((name) => (
        <div
          key={name}
          className="features-glass-card rounded-2xl p-5 flex flex-col items-center text-center gap-2.5"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-(--soft) text-(--accent)">
            <Mic aria-hidden="true" className="h-5 w-5" />
          </div>
          <div className="text-sm font-semibold text-(--text)">{name}</div>
          <div className="text-xs text-(--muted)">{t("slideDictationSmartTag")}</div>
        </div>
      ))}
    </div>
  );
}

export function renderPrimaryVisual(visualId: HeroVisualId): React.ReactNode | null {
  switch (visualId) {
    case "auto-router":
      return <AutoRouterVisual />;
    case "multi-model":
      return <MultiModelVisual />;
    case "google-docs":
      return <GoogleDocsVisual />;
    case "live-duplex":
      return <LiveDuplexVisual />;
    case "live-vision":
      return <LiveVisionVisual />;
    case "live-gems":
      return <LiveGemsVisual />;
    case "image-8k-compare":
      return <ImageCompareVisual />;
    case "image-inpaint":
      return <ImageInpaintVisual />;
    case "image-rgba-svg":
      return <ImageRgbaVisual />;
    case "dictation-smart":
      return <DictationSmartVisual />;
    case "dictation-everywhere":
      return <DictationEverywhereVisual />;
    default:
      return null;
  }
}
