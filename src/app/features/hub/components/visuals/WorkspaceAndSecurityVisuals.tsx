"use client";

import React, { useState } from "react";
import { ArrowRight, Clock, Database, KeyRound, Mic, ShieldCheck, Sparkles } from "lucide-react";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

const DICTATION_BARS = [30, 58, 86, 44, 96, 62, 74, 38, 88, 52];

export function DictationSmartVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-5 sm:p-7">
      <div className="md:col-span-5 rounded-2xl border border-(--line) bg-(--surface) p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-(--muted)">
          <Mic aria-hidden="true" className="h-4 w-4 text-(--accent) shrink-0" />
          <span>{t("featuresLandingStageDictationRaw")}</span>
        </div>
        <div className="flex items-center gap-1 h-8">
          {DICTATION_BARS.map((height, idx) => (
            <span
              key={idx}
              className="features-wave-bar w-1 rounded-full bg-(--accent)"
              style={{ height: `${height}%`, animationDelay: `${idx * 0.09}s` }}
            />
          ))}
        </div>
      </div>
      <div className="md:col-span-7 features-glass-card-active rounded-2xl p-5 space-y-2">
        <div className="text-xs font-semibold text-(--accent)">{t("slideDictationSmartTag")}</div>
        <p className="text-sm font-medium text-(--text) leading-relaxed">
          {t("featuresLandingStageDictationSample")}
        </p>
      </div>
    </div>
  );
}

export function DictationEverywhereVisual() {
  const { t } = useLanguage();
  const targets = [
    { name: "Chat", note: t("featuresDictationUseChat") },
    { name: "Novelcrafter", note: t("featuresDictationUseNovel") },
    { name: "Image Studio", note: t("featuresDictationUseStudio") },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-5 sm:p-7">
      {targets.map((item) => (
        <div
          key={item.name}
          className="features-glass-card rounded-2xl p-5 flex flex-col items-start gap-2.5"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-(--soft) text-(--accent)">
            <Mic aria-hidden="true" className="h-5 w-5" />
          </div>
          <div className="text-sm font-semibold text-(--text)">{item.name}</div>
          <p className="text-xs text-(--muted) leading-relaxed">{item.note}</p>
        </div>
      ))}
    </div>
  );
}

export function GemsVersionsVisual() {
  const { t } = useLanguage();
  const [selectedVer, setSelectedVer] = useState(2);

  const versions = [
    { ver: "v1", note: t("featuresGemVer1Note") },
    { ver: "v2", note: t("featuresGemVer2Note") },
    { ver: "v3", note: t("featuresGemVer3Note") },
  ];

  return (
    <div className="p-5 sm:p-7 space-y-4">
      <div className="inline-flex items-center gap-2 rounded-full border border-(--accent)/35 bg-(--soft) px-3 py-1 text-xs font-semibold text-(--accent)">
        <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
        <span>{t("featuresGemVersionName")}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {versions.map((item, idx) => {
          const isSelected = idx === selectedVer;
          return (
            <button
              key={item.ver}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedVer(idx)}
              className={`features-interactive-hover rounded-2xl border p-4 text-left space-y-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                isSelected
                  ? "features-glass-card-active text-(--text)"
                  : "features-glass-card text-(--muted)"
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-(--accent)">{item.ver}</span>
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
              </div>
              <p className="text-xs leading-relaxed text-(--text)">{item.note}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PersonaTonesVisual() {
  const { t } = useLanguage();
  const [selectedIdx, setSelectedIdx] = useState(0);

  const tones = [
    {
      label: t("featuresLandingStagePersonaConcise"),
      sample: t("featuresPersonaSampleConcise"),
    },
    {
      label: t("featuresLandingStagePersonaAnalyst"),
      sample: t("featuresPersonaSampleAnalyst"),
    },
    {
      label: t("featuresLandingStagePersonaCreative"),
      sample: t("featuresPersonaSampleCreative"),
    },
  ];

  return (
    <div className="p-5 sm:p-7 space-y-4">
      <div className="flex flex-wrap items-center justify-center gap-3">
        {tones.map((tone, idx) => {
          const isSelected = idx === selectedIdx;
          return (
            <button
              key={tone.label}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedIdx(idx)}
              className={`features-interactive-hover rounded-2xl border px-6 py-3 text-sm font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) ${
                isSelected
                  ? "features-glass-card-active text-(--text)"
                  : "features-glass-card text-(--muted) hover:text-(--text)"
              }`}
            >
              {tone.label}
            </button>
          );
        })}
      </div>

      <div className="mx-auto max-w-2xl rounded-2xl border border-(--line) bg-(--surface) p-4 text-sm text-(--text) leading-relaxed text-center">
        {tones[selectedIdx].sample}
      </div>
    </div>
  );
}

interface FlowStep {
  label: string;
  sublabel: string;
}

function StepFlowDiagram({
  icon: Icon,
  iconClass,
  steps,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  iconClass: string;
  steps: readonly FlowStep[];
}) {
  return (
    <div className="p-6 sm:p-10 flex flex-col items-center justify-center gap-6">
      <div className={`flex h-14 w-14 items-center justify-center rounded-2xl border ${iconClass}`}>
        <Icon aria-hidden={true} className="h-7 w-7" />
      </div>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full max-w-2xl">
        {steps.map((step, idx) => (
          <React.Fragment key={step.label}>
            <div className="flex-1 rounded-xl border border-(--line) bg-(--surface) px-4 py-3.5 text-center space-y-1">
              <div className="text-xs sm:text-sm font-semibold text-(--text)">{step.label}</div>
              <div className="text-xs text-(--muted)">{step.sublabel}</div>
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

function ParallelBranchDiagram({
  icon: Icon,
  iconClass,
  source,
  branches,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  iconClass: string;
  source: FlowStep;
  branches: readonly [FlowStep, FlowStep];
}) {
  return (
    <div className="p-6 sm:p-10 flex items-center justify-center">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center w-full max-w-2xl">
        <div className="md:col-span-5 rounded-2xl border border-(--accent)/45 bg-(--surface) p-5 flex flex-col items-center text-center gap-2.5">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-xl border ${iconClass}`}
          >
            <Icon aria-hidden={true} className="h-6 w-6" />
          </div>
          <div className="text-sm font-semibold text-(--text)">{source.label}</div>
          <div className="text-xs text-(--muted)">{source.sublabel}</div>
        </div>

        <div className="hidden md:flex md:col-span-2 items-center justify-center">
          <svg viewBox="0 0 80 120" className="w-full h-28" aria-hidden="true">
            <path
              d="M4 60 C34 60, 46 28, 76 28"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2"
              className="features-flow-dash"
            />
            <path
              d="M4 60 C34 60, 46 92, 76 92"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2"
              className="features-flow-dash"
            />
          </svg>
        </div>

        <div className="md:col-span-5 space-y-3">
          {branches.map((branch) => (
            <div
              key={branch.label}
              className="rounded-xl border border-(--line) bg-(--raised) px-4 py-3.5 text-center md:text-left space-y-1"
            >
              <div className="text-sm font-semibold text-(--text)">{branch.label}</div>
              <div className="text-xs text-(--muted)">{branch.sublabel}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ProjectsRagVisual() {
  const { t } = useLanguage();
  return (
    <StepFlowDiagram
      icon={Database}
      iconClass="border-(--success)/40 bg-(--success)/10 text-(--success)"
      steps={[
        { label: t("featuresRagStepDocs"), sublabel: t("featuresRagStepDocsSub") },
        { label: t("featuresRagStepVector"), sublabel: t("featuresRagStepVectorSub") },
        { label: t("featuresRagStepRerank"), sublabel: t("featuresRagStepRerankSub") },
      ]}
    />
  );
}

export function SecurityAesVisual() {
  const { t } = useLanguage();
  return (
    <StepFlowDiagram
      icon={ShieldCheck}
      iconClass="border-(--warning)/40 bg-(--warning)/10 text-(--warning)"
      steps={[
        { label: t("featuresAesStepPlain"), sublabel: t("featuresAesStepPlainSub") },
        { label: t("featuresAesStepCipher"), sublabel: t("featuresAesStepCipherSub") },
        { label: t("featuresAesStepStore"), sublabel: t("featuresAesStepStoreSub") },
      ]}
    />
  );
}

export function SecurityTokenVisual() {
  const { t } = useLanguage();
  return (
    <ParallelBranchDiagram
      icon={Clock}
      iconClass="border-(--accent)/40 bg-(--soft) text-(--accent)"
      source={{ label: t("featuresTokenStepRequest"), sublabel: t("featuresTokenStepRequestSub") }}
      branches={[
        { label: t("featuresTokenStepDictation"), sublabel: t("featuresTokenStepDictationSub") },
        { label: t("featuresTokenStepLive"), sublabel: t("featuresTokenStepLiveSub") },
      ]}
    />
  );
}

export function SecurityByokVisual() {
  const { t } = useLanguage();
  return (
    <ParallelBranchDiagram
      icon={KeyRound}
      iconClass="border-(--accent)/45 bg-(--soft) text-(--accent)"
      source={{ label: t("featuresByokStepVault"), sublabel: t("featuresByokStepVaultSub") }}
      branches={[
        { label: t("featuresByokStepLive"), sublabel: t("featuresByokStepLiveSub") },
        { label: t("featuresByokStepStudio"), sublabel: t("featuresByokStepStudioSub") },
      ]}
    />
  );
}
