"use client";

import React from "react";
import {
  BookOpen,
  Clock,
  Database,
  FileDown,
  GitBranch,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import type { HeroVisualId } from "@/lib/features/hub/featuresCatalog";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { renderPrimaryVisual } from "./FeatureHeroVisuals";

function NovelEditorVisual() {
  const { t } = useLanguage();
  return (
    <div className="p-5 sm:p-7">
      <div className="mx-auto max-w-2xl rounded-2xl border border-(--line) bg-(--surface) p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-(--line) pb-2.5 text-xs text-(--muted)">
          <span className="inline-flex items-center gap-1.5 font-semibold text-(--text)">
            <BookOpen aria-hidden="true" className="h-4 w-4 text-(--accent)" />
            Tiptap
          </span>
          <span>{t("slideNovelEditorTag")}</span>
        </div>
        <div className="font-serif text-lg font-semibold text-(--text)">
          {t("featuresLandingStageCodexChar")}
        </div>
        <div className="space-y-2" aria-hidden="true">
          <div className="h-2.5 w-full rounded-full bg-(--line)" />
          <div className="h-2.5 w-11/12 rounded-full bg-(--line)/75" />
          <div className="h-2.5 w-3/4 rounded-full bg-(--line)/55" />
        </div>
      </div>
    </div>
  );
}

function NovelCodexVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 sm:p-7">
      <div className="features-glass-card-active rounded-2xl p-5 space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-(--text)">
          <Users aria-hidden="true" className="h-4 w-4 text-(--accent)" />
          <span>{t("featuresLandingStageCodexChar")}</span>
        </div>
        <p className="text-xs text-(--muted) leading-relaxed">{t("slideNovelCodexHl2")}</p>
      </div>
      <div className="features-glass-card rounded-2xl p-5 space-y-3">
        <div className="text-xs font-semibold text-(--accent)">{t("slideNovelCodexTag")}</div>
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="h-12 rounded-lg border border-(--line) bg-(--raised) flex items-center justify-center text-xs font-semibold text-(--muted)"
            >
              0{slot}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function NovelPromptStudioVisual() {
  const { t } = useLanguage();
  const nodes = ["Codex", "Prompt", "Draft"];
  return (
    <div className="p-5 sm:p-7 space-y-4">
      <div className="inline-flex items-center gap-2 rounded-full border border-(--accent)/35 bg-(--soft) px-3 py-1 text-xs font-semibold text-(--accent)">
        <GitBranch aria-hidden="true" className="h-3.5 w-3.5" />
        <span>{t("featuresLandingStagePromptNodes")}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {nodes.map((node, idx) => (
          <div
            key={node}
            className={`rounded-xl border px-4 py-4 text-center text-sm font-semibold ${
              idx === 1
                ? "border-(--accent)/50 bg-(--raised-hover) text-(--text)"
                : "border-(--line) bg-(--surface) text-(--muted)"
            }`}
          >
            {node}
          </div>
        ))}
      </div>
    </div>
  );
}

function NovelExportVisual() {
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

function GemsVersionsVisual() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-5 sm:p-7">
      {["v1", "v2", "v3"].map((ver, idx) => (
        <div
          key={ver}
          className={`rounded-2xl border p-4 space-y-2 ${
            idx === 2
              ? "features-glass-card-active text-(--text)"
              : "features-glass-card text-(--muted)"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-(--accent)">{ver}</span>
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
          </div>
          <div className="text-sm font-semibold text-(--text)">
            {idx === 2
              ? t("featuresLandingStageGemCode")
              : idx === 1
                ? t("featuresLandingStageGemTutor")
                : t("featuresLandingStageGemCoach")}
          </div>
        </div>
      ))}
    </div>
  );
}

function PersonaTonesVisual() {
  const { t } = useLanguage();
  const tones = [
    t("featuresLandingStagePersonaConcise"),
    t("featuresLandingStagePersonaAnalyst"),
    t("featuresLandingStagePersonaCreative"),
  ];
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 p-6 sm:p-10">
      {tones.map((tone, idx) => (
        <div
          key={tone}
          className={`rounded-2xl border px-6 py-4 text-sm font-semibold transition-transform duration-200 hover:-translate-y-1 ${
            idx === 1
              ? "features-glass-card-active text-(--text)"
              : "features-glass-card text-(--muted)"
          }`}
        >
          {tone}
        </div>
      ))}
    </div>
  );
}

function ProjectsRagVisual() {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-6 p-6 sm:p-10">
      <div className="flex h-24 w-24 items-center justify-center rounded-3xl border border-(--success)/40 bg-(--success)/10 text-(--success)">
        <Database aria-hidden="true" className="h-10 w-10" />
      </div>
      <div className="space-y-2 text-center sm:text-left">
        <div className="text-lg font-bold text-(--text)">{t("featuresLandingStageRagDims")}</div>
        <p className="text-sm text-(--muted) max-w-sm">{t("slideProjectsRagDesc")}</p>
      </div>
    </div>
  );
}

function SecurityAesVisual() {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-6 p-6 sm:p-10">
      <div className="flex h-24 w-24 items-center justify-center rounded-3xl border border-(--warning)/40 bg-(--warning)/10 text-(--warning)">
        <ShieldCheck aria-hidden="true" className="h-10 w-10" />
      </div>
      <div className="space-y-2 text-center sm:text-left">
        <div className="text-lg font-bold text-(--text)">
          {t("featuresLandingStageEncryptedLabel")}
        </div>
        <p className="text-sm text-(--muted) max-w-sm">{t("slideSecurityAesDesc")}</p>
      </div>
    </div>
  );
}

function SecurityTokenVisual() {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-6 p-6 sm:p-10">
      <div className="flex h-24 w-24 items-center justify-center rounded-3xl border border-(--accent)/40 bg-(--soft) text-(--accent)">
        <Clock aria-hidden="true" className="h-10 w-10" />
      </div>
      <div className="space-y-2 text-center sm:text-left">
        <div className="inline-flex items-center gap-2 text-lg font-bold text-(--text)">
          <Lock aria-hidden="true" className="h-4 w-4 text-(--accent)" />
          <span>{t("featuresLandingStageTokenTtl")}</span>
        </div>
        <p className="text-sm text-(--muted) max-w-sm">{t("slideSecurityTokenDesc")}</p>
      </div>
    </div>
  );
}

function SecurityByokVisual() {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-6 p-6 sm:p-10">
      <div className="flex h-24 w-24 items-center justify-center rounded-3xl border border-(--accent)/45 bg-(--soft) text-(--accent) features-cta-glow">
        <KeyRound aria-hidden="true" className="h-10 w-10" />
      </div>
      <div className="space-y-2 text-center sm:text-left">
        <div className="text-lg font-bold text-(--text)">
          {t("featuresLandingStageByokUnlocked")}
        </div>
        <p className="text-sm text-(--muted) max-w-sm">{t("slideSecurityByokDesc")}</p>
      </div>
    </div>
  );
}

export function FeatureHeroVisual({ visualId }: { visualId: HeroVisualId }) {
  const primary = renderPrimaryVisual(visualId);
  if (primary) return <>{primary}</>;

  switch (visualId) {
    case "novel-editor":
      return <NovelEditorVisual />;
    case "novel-codex":
      return <NovelCodexVisual />;
    case "novel-prompt-studio":
      return <NovelPromptStudioVisual />;
    case "novel-export":
      return <NovelExportVisual />;
    case "gems-versions":
      return <GemsVersionsVisual />;
    case "persona-tones":
      return <PersonaTonesVisual />;
    case "projects-rag":
      return <ProjectsRagVisual />;
    case "security-aes":
      return <SecurityAesVisual />;
    case "security-ephemeral":
      return <SecurityTokenVisual />;
    case "security-byok":
      return <SecurityByokVisual />;
    default:
      return null;
  }
}
