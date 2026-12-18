"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import type { AutoRouteMeta, AutoRouteTier } from "@/lib/features/chat/streamProtocol";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../hooks/useLanguage";
import { BubbleAvatar } from "./BubbleAvatar";

export interface AssistantBubbleHeaderProps {
  isLoading?: boolean;
  isStreaming?: boolean;
  isStreamThinking?: boolean;
  modelName?: string;
  modelLabel?: string;
  autoRoute?: AutoRouteMeta;
}

const TIER_KEY_MAP: Record<AutoRouteTier, TranslationKey> = {
  fast: "autoRouteTierFast",
  balanced: "autoRouteTierBalanced",
  deep_reasoning: "autoRouteTierDeepReasoning",
  coding: "autoRouteTierCoding",
  creative: "autoRouteTierCreative",
};

export function AssistantBubbleHeader({
  isLoading,
  isStreaming,
  isStreamThinking,
  modelName,
  modelLabel,
  autoRoute,
}: AssistantBubbleHeaderProps) {
  const { t } = useLanguage();

  const tierLabel = autoRoute ? t(TIER_KEY_MAP[autoRoute.tier] || "autoRouteTierBalanced") : "";
  const tooltip = autoRoute
    ? autoRoute.thinkingLevel
      ? t("autoRouteTooltip")
          .replace("{tier}", tierLabel)
          .replace("{thinking}", autoRoute.thinkingLevel)
      : t("autoRouteTooltipSimple").replace("{tier}", tierLabel)
    : undefined;

  return (
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <BubbleAvatar
        isBot
        size="sm"
        isLoading={isLoading}
        isStreaming={isStreaming}
        isStreamThinking={isStreamThinking}
        modelName={modelName}
        modelLabel={modelLabel}
      />
      <span className="truncate text-sm font-medium text-(--text)">{modelLabel}</span>
      {autoRoute && (
        <span
          title={tooltip}
          data-testid="auto-route-badge"
          className="inline-flex items-center gap-1 rounded-full border border-(--accent)/30 bg-(--soft) px-2 py-0.5 text-xs font-medium text-(--accent)"
        >
          <Sparkles aria-hidden="true" className="h-3 w-3 shrink-0" />
          <span>
            {t("autoRouteBadgeLabel")} · {tierLabel}
          </span>
        </span>
      )}
    </div>
  );
}
