"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  Cpu,
  FolderKanban,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { FEATURES_CATALOG, type FeatureIconId } from "@/lib/features/hub/featuresCatalog";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

const ICON_MAP: Record<FeatureIconId, LucideIcon> = {
  "message-square": MessageSquare,
  "audio-lines": AudioLines,
  mic: Mic,
  sparkles: Sparkles,
  "folder-kanban": FolderKanban,
  image: ImageIcon,
  "book-open": BookOpen,
  cpu: Cpu,
  "shield-check": ShieldCheck,
};

export function FeaturesOverviewTab() {
  const { t } = useLanguage();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {FEATURES_CATALOG.map((feature) => {
        const Icon = ICON_MAP[feature.icon];
        return (
          <article
            key={feature.id}
            className="flex flex-col justify-between rounded-2xl border border-(--line) bg-(--surface) p-5 transition-colors hover:border-(--accent)/35"
          >
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-(--soft) text-(--accent)">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-(--text) leading-snug">
                    {t(feature.titleKey)}
                  </h2>
                </div>
              </div>

              <p className="text-sm text-(--muted) leading-relaxed">{t(feature.summaryKey)}</p>

              <div className="rounded-xl border border-(--line) bg-(--raised) p-3 space-y-1.5">
                <div className="text-xs font-semibold text-(--accent)">
                  {t("featuresHubExamplesLabel")}
                </div>
                <ul className="space-y-1.5 text-xs text-(--muted) leading-relaxed list-disc pl-4">
                  {feature.exampleKeys.map((exKey) => (
                    <li key={exKey}>{t(exKey)}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-(--line) flex justify-end">
              <Link
                href={feature.href}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold bg-(--raised) text-(--text) border border-(--line) hover:bg-(--raised-hover) hover:border-(--accent)/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              >
                <span>{t("featuresHubTryNow")}</span>
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}
