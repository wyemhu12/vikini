"use client";

import React, { useState } from "react";
import {
  AudioLines,
  Code2,
  Database,
  FileSpreadsheet,
  FileText,
  Presentation,
  Sparkles,
} from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

const DICTATION_BARS = [30, 58, 86, 44, 96, 62, 74, 38, 88, 52, 66, 32];

const ROUTER_TARGETS = [
  { id: "fast", model: "GPT-OSS 120B", y: 20, path: "M4 80 C44 80, 54 20, 116 20" },
  { id: "deep", model: "Gemini 4 Neon", y: 60, path: "M4 80 C44 80, 54 60, 116 60" },
  { id: "code", model: "Claude 5.5 Sonnet", y: 100, path: "M4 80 C44 80, 54 100, 116 100" },
  { id: "creative", model: "Kimi K3.1 Pro", y: 140, path: "M4 80 C44 80, 54 140, 116 140" },
] as const;

type RouterScenarioId = (typeof ROUTER_TARGETS)[number]["id"];

export function AutoRouterVisual() {
  const { t } = useLanguage();
  const [selectedId, setSelectedId] = useState<RouterScenarioId>("code");

  const scenarios = {
    fast: {
      label: t("featuresRouterScenarioFastLabel"),
      prompt: t("featuresRouterScenarioFastPrompt"),
      reason: t("featuresRouterScenarioFastReason"),
    },
    deep: {
      label: t("featuresRouterScenarioDeepLabel"),
      prompt: t("featuresRouterScenarioDeepPrompt"),
      reason: t("featuresRouterScenarioDeepReason"),
    },
    code: {
      label: t("featuresRouterScenarioCodeLabel"),
      prompt: t("featuresRouterScenarioCodePrompt"),
      reason: t("featuresRouterScenarioCodeReason"),
    },
    creative: {
      label: t("featuresRouterScenarioCreativeLabel"),
      prompt: t("featuresRouterScenarioCreativePrompt"),
      reason: t("featuresRouterScenarioCreativeReason"),
    },
  } satisfies Record<RouterScenarioId, { label: string; prompt: string; reason: string }>;

  const active = scenarios[selectedId];

  return (
    <div className="p-5 sm:p-7 space-y-4">
      <div className="flex flex-wrap gap-2">
        {ROUTER_TARGETS.map((item) => {
          const isSelected = item.id === selectedId;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedId(item.id)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                isSelected
                  ? "border-(--accent)/60 bg-(--soft) text-(--text)"
                  : "border-(--line) bg-(--surface) text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)"
              }`}
            >
              {scenarios[item.id].label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <div className="md:col-span-4 rounded-2xl border border-(--accent)/45 bg-(--surface) p-4 space-y-2">
          <div className="text-xs font-semibold text-(--accent)">
            {t("featuresLandingStageAutoRouter")}
          </div>
          <p className="text-sm font-medium text-(--text) leading-snug">{active.prompt}</p>
          <p className="text-xs text-(--muted) leading-relaxed">{active.reason}</p>
        </div>

        <div className="hidden md:flex md:col-span-3 items-center justify-center">
          <svg viewBox="0 0 120 160" className="w-full h-40" aria-hidden="true">
            {ROUTER_TARGETS.map((target) => {
              const isSelected = target.id === selectedId;
              return (
                <path
                  key={target.id}
                  d={target.path}
                  fill="none"
                  stroke={isSelected ? "var(--accent)" : "var(--line)"}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                  className={isSelected ? "features-flow-dash" : undefined}
                />
              );
            })}
          </svg>
        </div>

        <div className="md:col-span-5 grid gap-2.5">
          {ROUTER_TARGETS.map((target) => {
            const isSelected = target.id === selectedId;
            return (
              <button
                key={target.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedId(target.id)}
                className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm font-semibold cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                  isSelected
                    ? "features-glass-card-active text-(--text)"
                    : "border-(--line) bg-(--surface) text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)"
                }`}
              >
                <span>{target.model}</span>
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    isSelected ? "bg-(--accent)" : "bg-(--line)"
                  }`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function MultiModelVisual() {
  const { t } = useLanguage();
  const [winner, setWinner] = useState<"a" | "b" | null>(null);

  const candidates = [
    { id: "a" as const, name: "Gemini 4 Neon", reply: t("featuresCompareReplyA") },
    { id: "b" as const, name: "Claude 5.5 Sonnet", reply: t("featuresCompareReplyB") },
  ];

  return (
    <div className="p-5 sm:p-7 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--line) bg-(--bg)/70 px-4 py-2.5 text-xs">
        <span className="font-medium text-(--text)">{t("featuresComparePromptSample")}</span>
        <span className="text-(--muted)">{t("featuresComparePickHint")}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {candidates.map((card) => {
          const isPicked = winner === card.id;
          return (
            <div
              key={card.id}
              className={`flex flex-col justify-between rounded-2xl border p-5 space-y-4 transition-[border-color,background-color] duration-150 ${
                isPicked ? "features-glass-card-active" : "border-(--line) bg-(--surface)"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-(--text)">{card.name}</span>
                  <Sparkles aria-hidden="true" className="h-4 w-4 text-(--accent)" />
                </div>
                <p className="text-sm text-(--muted) leading-relaxed">{card.reply}</p>
              </div>
              <div className="flex items-center justify-end pt-3 border-t border-(--line)/70">
                <button
                  type="button"
                  aria-pressed={isPicked}
                  onClick={() => setWinner(card.id)}
                  className={`inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-[background-color,color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                    isPicked
                      ? "bg-(--accent) text-(--on-accent)"
                      : "border border-(--line) bg-(--raised) text-(--text) hover:bg-(--raised-hover)"
                  }`}
                >
                  {isPicked ? t("featuresComparePickedBadge") : t("compareChatChooseWinner")}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function GoogleDocsVisual() {
  const { t } = useLanguage();
  const [selectedSource, setSelectedSource] = useState(0);

  const sources = [
    {
      label: "Google Docs",
      icon: FileText,
      color: "text-(--accent)",
      path: "M4 18 C36 18, 44 60, 76 60",
      preview: t("featuresDocsPreviewDocs"),
    },
    {
      label: "Google Sheets (#gid)",
      icon: FileSpreadsheet,
      color: "text-(--success)",
      path: "M4 60 H76",
      preview: t("featuresDocsPreviewSheets"),
    },
    {
      label: "Google Slides",
      icon: Presentation,
      color: "text-(--warning)",
      path: "M4 102 C36 102, 44 60, 76 60",
      preview: t("featuresDocsPreviewSlides"),
    },
  ];

  const active = sources[selectedSource];

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-5 sm:p-7">
      <div className="md:col-span-5 space-y-2.5">
        {sources.map((src, idx) => {
          const Icon = src.icon;
          const isSelected = idx === selectedSource;
          return (
            <button
              key={src.label}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedSource(idx)}
              className={`w-full flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                isSelected
                  ? "features-glass-card-active text-(--text)"
                  : "border-(--line) bg-(--raised) text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)"
              }`}
            >
              <Icon aria-hidden="true" className={`h-5 w-5 shrink-0 ${src.color}`} />
              <span className="text-sm font-medium">{src.label}</span>
            </button>
          );
        })}
      </div>

      <div className="hidden md:flex md:col-span-2 items-center justify-center">
        <svg viewBox="0 0 80 120" className="w-full h-28" aria-hidden="true">
          {sources.map((src, idx) => {
            const isSelected = idx === selectedSource;
            return (
              <path
                key={src.label}
                d={src.path}
                fill="none"
                stroke={isSelected ? "var(--accent)" : "var(--line)"}
                strokeWidth={isSelected ? 2.4 : 1.4}
                className={isSelected ? "features-flow-dash" : undefined}
              />
            );
          })}
        </svg>
      </div>

      <div className="md:col-span-5 features-glass-card-active rounded-2xl p-5 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
          <span className="text-(--accent)">{t("featuresDocsSummaryLabel")}</span>
          <span className="text-(--muted)">{active.label}</span>
        </div>
        <p className="text-sm text-(--text) leading-relaxed">{active.preview}</p>
      </div>
    </div>
  );
}

export function LiveDuplexVisual() {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col md:flex-row items-center justify-center gap-8 p-6 sm:p-10">
      <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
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

export function LiveVisionVisual() {
  const { t } = useLanguage();
  const [selectedGem, setSelectedGem] = useState(0);
  const voiceGems = [
    {
      label: t("featuresLandingStageGemScreen"),
      comment: t("featuresLiveVisionCommentScreen"),
    },
    {
      label: t("featuresLandingStageGemBrainstorm"),
      comment: t("featuresLiveVisionCommentBrainstorm"),
    },
    {
      label: t("featuresLandingStageGemLang"),
      comment: t("featuresLiveVisionCommentLang"),
    },
  ];

  const active = voiceGems[selectedGem];

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center p-5 sm:p-7">
      <div className="md:col-span-8 rounded-2xl border border-(--line) bg-(--bg) p-4 space-y-3 font-mono text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-(--line)">
          <span className="inline-flex items-center gap-1.5 text-(--muted)">
            <Code2 aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
            useSyncState.ts
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-(--soft) px-2.5 py-0.5 text-(--accent) font-sans font-semibold">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-(--success)" />
            {t("featuresLiveVisionStatus")}
          </span>
        </div>
        <div className="space-y-1">
          <p className="text-(--muted)">{"if (requestSeq !== latestSeqRef.current) return;"}</p>
          <p className="text-(--accent)">{"setState(nextSnapshot);"}</p>
        </div>
        <div className="rounded-xl border border-(--accent)/35 bg-(--soft)/60 px-3.5 py-2.5 font-sans text-xs text-(--text) leading-relaxed">
          <span className="font-semibold text-(--accent)">{active.label}: </span>
          <span>{active.comment}</span>
        </div>
      </div>

      <div className="md:col-span-4 space-y-2">
        {voiceGems.map((gem, idx) => {
          const isSelected = idx === selectedGem;
          return (
            <button
              key={gem.label}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedGem(idx)}
              className={`w-full text-left rounded-xl border px-3.5 py-2.5 text-xs font-semibold cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                isSelected
                  ? "features-glass-card-active text-(--text)"
                  : "border-(--line) bg-(--surface) text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)"
              }`}
            >
              {gem.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function LiveGemsVisual() {
  const { t } = useLanguage();
  const [activeIdx, setActiveIdx] = useState(0);
  const premadeGems = [
    { label: t("featuresLandingStageGemLang"), greeting: t("featuresGemGreetingLang") },
    {
      label: t("featuresLandingStageGemBrainstorm"),
      greeting: t("featuresGemGreetingBrainstorm"),
    },
    { label: t("featuresLandingStageGemCoach"), greeting: t("featuresGemGreetingCoach") },
    { label: t("featuresLandingStageGemScreen"), greeting: t("featuresGemGreetingScreen") },
    { label: t("featuresLandingStageGemStory"), greeting: t("featuresGemGreetingStory") },
  ];

  const active = premadeGems[activeIdx];

  return (
    <div className="p-5 sm:p-7 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {premadeGems.map((gem, idx) => {
          const isActive = idx === activeIdx;
          return (
            <button
              key={gem.label}
              type="button"
              aria-pressed={isActive}
              onClick={() => setActiveIdx(idx)}
              className={`rounded-2xl border p-3.5 text-left space-y-2 cursor-pointer transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                isActive
                  ? "features-glass-card-active text-(--text)"
                  : "features-glass-card text-(--muted) hover:bg-(--raised-hover) hover:text-(--text)"
              }`}
            >
              <Sparkles aria-hidden="true" className="h-4 w-4 text-(--accent)" />
              <div className="text-xs font-semibold leading-snug">{gem.label}</div>
            </button>
          );
        })}
      </div>

      <div className="rounded-2xl border border-(--accent)/35 bg-(--surface) px-4 py-3 text-sm text-(--text) leading-relaxed">
        <span className="font-semibold text-(--accent)">{active.label}: </span>
        <span className="text-(--muted)">{active.greeting}</span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-(--success)/35 bg-(--success)/10 p-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-(--success)/40 bg-(--bg)/50 text-(--success)">
          <Database aria-hidden="true" className="h-5 w-5" />
        </div>
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-(--text)">{t("featuresLiveRagToolTitle")}</div>
          <p className="text-xs text-(--muted)">{t("featuresLiveRagToolDesc")}</p>
        </div>
      </div>
    </div>
  );
}
