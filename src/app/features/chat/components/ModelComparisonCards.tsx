"use client";

import React from "react";
import { Brain, Check, Eye, FileText, Globe, Lock, ShieldOff } from "lucide-react";
import { formatContextWindow } from "@/lib/core/modelPicker";
import {
  formatUsdPerMillion,
  type ModelComparisonEntry,
  type ModelPriceTier,
} from "@/lib/core/modelPricing";
import { isStrataLocalModel, UI_GROUP_LABELS } from "@/lib/core/modelRegistry";
import type { TranslationKey } from "@/lib/utils/config";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../hooks/useLanguage";
import type { LocalLlmStatus } from "../hooks/useLocalLlmHealth";
import LocalLlmStatusDot from "./LocalLlmStatusDot";
import { ModelAvatar } from "./ModelAvatar";

const TIER_LABEL_KEYS: Record<ModelPriceTier, TranslationKey> = {
  free: "modelCompareTierFree",
  budget: "modelCompareTierBudget",
  standard: "modelCompareTierStandard",
  premium: "modelCompareTierPremium",
};

const TIER_BADGE_CLASSES: Record<ModelPriceTier, string> = {
  free: "bg-(--soft) text-(--accent) border border-(--accent)/25",
  budget: "bg-(--raised) text-(--text) border border-(--line)",
  standard: "bg-(--raised) text-(--muted) border border-(--line)",
  premium: "bg-(--soft) text-(--text) border border-(--accent)/35",
};

interface ModelRowSharedProps {
  entry: ModelComparisonEntry;
  isCurrent: boolean;
  unavailableReason: string | null;
  localStatus: LocalLlmStatus;
  onSelect: (id: string) => void;
}

function formatPriceWithPrefix(
  value: number | null,
  isStartingRate: boolean | undefined,
  freeLabel: string,
  fromLabel: string
): string {
  const formatted = formatUsdPerMillion(value, freeLabel);
  if (value === null || value === 0 || !isStartingRate) return formatted;
  return `${fromLabel} ${formatted}`;
}

export function ModelPricingCell({ entry }: { entry: ModelComparisonEntry }) {
  const { t } = useLanguage();
  const { model, pricing } = entry;
  const freeLabel = t("modelComparePriceFree");
  const fromLabel = t("modelComparePriceFrom");

  if (model.isFree) {
    return (
      <div className="space-y-0.5 tabular-nums">
        <span className="inline-flex items-center rounded-full bg-(--soft) px-2 py-0.5 text-xs font-semibold text-(--accent)">
          {freeLabel}
        </span>
        <p className="text-xs text-(--muted)">$0 {t("modelComparePricePer1M")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-0.5 text-xs tabular-nums">
      <div className="flex items-baseline justify-between gap-2 whitespace-nowrap">
        <span className="text-(--muted)">{t("modelCompareInputLabel")}</span>
        <span className="font-semibold text-(--text)">
          {formatPriceWithPrefix(pricing.inputPer1M, pricing.isStartingRate, freeLabel, fromLabel)}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2 whitespace-nowrap">
        <span className="text-(--muted)">{t("modelCompareOutputLabel")}</span>
        <span className="font-semibold text-(--text)">
          {formatPriceWithPrefix(pricing.outputPer1M, pricing.isStartingRate, freeLabel, fromLabel)}
        </span>
      </div>
    </div>
  );
}

export function ModelCapabilityBadges({ entry }: { entry: ModelComparisonEntry }) {
  const { t } = useLanguage();
  const { capabilities } = entry;
  const thinkingLabel =
    capabilities.thinking.mode === "always-on"
      ? t("modelCompareCapThinkingAlwaysOn")
      : capabilities.thinking.mode === "configurable"
        ? t("modelCompareCapThinkingConfigurable")
        : capabilities.thinking.mode === "built-in"
          ? t("modelCompareCapThinkingBuiltIn")
          : null;

  const badgeBase =
    "inline-flex items-center gap-1 rounded-full border border-(--line) bg-(--raised) px-2 py-0.5 text-xs font-medium text-(--text)";

  return (
    <div className="flex flex-wrap gap-1">
      {thinkingLabel && (
        <span className="inline-flex items-center gap-1 rounded-full border border-(--accent)/25 bg-(--soft) px-2 py-0.5 text-xs font-medium text-(--accent)">
          <Brain aria-hidden="true" focusable="false" className="h-3 w-3 shrink-0" />
          <span>{thinkingLabel}</span>
        </span>
      )}
      {capabilities.supportsWebSearch && (
        <span className={badgeBase}>
          <Globe aria-hidden="true" focusable="false" className="h-3 w-3 shrink-0 text-(--muted)" />
          <span>{t("modelCompareCapWebSearch")}</span>
        </span>
      )}
      {capabilities.supportsVision && (
        <span className={badgeBase}>
          <Eye aria-hidden="true" focusable="false" className="h-3 w-3 shrink-0 text-(--muted)" />
          <span>{t("modelCompareCapVision")}</span>
        </span>
      )}
      {capabilities.supportsNativePdf && (
        <span className={badgeBase}>
          <FileText
            aria-hidden="true"
            focusable="false"
            className="h-3 w-3 shrink-0 text-(--muted)"
          />
          <span>{t("modelCompareCapPdf")}</span>
        </span>
      )}
      {capabilities.isUncensored && (
        <span className={badgeBase}>
          <ShieldOff
            aria-hidden="true"
            focusable="false"
            className="h-3 w-3 shrink-0 text-(--warning)"
          />
          <span>{t("modelCompareCapUncensored")}</span>
        </span>
      )}
    </div>
  );
}

export function ModelSelectActionButton({
  modelId,
  displayName,
  isCurrent,
  unavailableReason,
  fullWidth = false,
  onSelect,
}: {
  modelId: string;
  displayName: string;
  isCurrent: boolean;
  unavailableReason: string | null;
  fullWidth?: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useLanguage();

  if (isCurrent) {
    return (
      <button
        type="button"
        disabled
        aria-label={`${t("modelCompareActionActive")}: ${displayName}`}
        className={cn(
          "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-(--accent)/35 bg-(--soft) px-3 text-xs font-semibold text-(--accent) cursor-default",
          fullWidth ? "min-h-11 w-full" : "h-8 shrink-0"
        )}
      >
        <Check aria-hidden="true" focusable="false" className="h-3.5 w-3.5 shrink-0" />
        <span>{t("modelCompareActionActive")}</span>
      </button>
    );
  }

  if (unavailableReason) {
    return (
      <button
        type="button"
        disabled
        title={unavailableReason}
        aria-label={`${unavailableReason}: ${displayName}`}
        className={cn(
          "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-(--line) bg-(--raised) px-3 text-xs font-medium text-(--muted) opacity-75 cursor-not-allowed",
          fullWidth ? "min-h-11 w-full" : "h-8 shrink-0"
        )}
      >
        <Lock aria-hidden="true" focusable="false" className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{unavailableReason}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(modelId)}
      aria-label={`${t("modelCompareActionSelect")}: ${displayName}`}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-(--accent) px-3 text-xs font-semibold text-(--on-accent) transition-[filter,scale] duration-150 ease-out hover:brightness-110 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
        fullWidth ? "min-h-11 w-full" : "h-8 shrink-0"
      )}
    >
      <span>{t("modelCompareActionSelect")}</span>
    </button>
  );
}

export function ModelComparisonTableRow({
  entry,
  isCurrent,
  unavailableReason,
  localStatus,
  onSelect,
}: ModelRowSharedProps) {
  const { t } = useLanguage();
  const { model, pricing, priceTier } = entry;
  const displayName = model.name ?? model.id;
  const freeLabel = t("modelComparePriceFree");
  const fromLabel = t("modelComparePriceFrom");
  const isLocal = isStrataLocalModel(model.id);

  return (
    <tr
      data-model-id={model.id}
      className={cn(
        "border-b border-(--line) align-top transition-colors duration-150",
        isCurrent ? "bg-(--soft)/60" : "hover:bg-(--raised)/60",
        unavailableReason && "opacity-65"
      )}
    >
      <td className="py-3.5 pl-5 pr-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-(--line) bg-(--raised)">
            <ModelAvatar modelName={displayName} className="h-4 w-4" />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {isLocal && <LocalLlmStatusDot status={localStatus} />}
              <span className="text-sm font-semibold text-(--text) leading-snug">
                {displayName}
              </span>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                  TIER_BADGE_CLASSES[priceTier]
                )}
              >
                {t(TIER_LABEL_KEYS[priceTier])}
              </span>
            </div>
            <p className="text-xs text-(--muted)">
              {UI_GROUP_LABELS[model.uiGroup]} · {t(pricing.providerRouteKey)}
            </p>
            {pricing.noteKey && (
              <p className="text-xs text-(--muted) leading-snug">{t(pricing.noteKey)}</p>
            )}
          </div>
        </div>
      </td>

      <td className="px-3 py-3.5">
        <ModelPricingCell entry={entry} />
      </td>

      <td className="px-3 py-3.5 text-xs font-medium text-(--text) tabular-nums whitespace-nowrap">
        {formatPriceWithPrefix(
          pricing.cacheReadPer1M,
          pricing.isStartingRate,
          freeLabel,
          fromLabel
        )}
      </td>

      <td className="px-3 py-3.5 text-xs tabular-nums whitespace-nowrap">
        <div className="font-semibold text-(--text)">
          {formatContextWindow(model.contextWindow)}
        </div>
        <div className="text-(--muted)">
          {model.maxOutputTokens
            ? `${t("modelCompareMaxOutPrefix")} ${formatContextWindow(model.maxOutputTokens)}`
            : "—"}
        </div>
      </td>

      <td className="px-3 py-3.5">
        <ModelCapabilityBadges entry={entry} />
      </td>

      <td className="px-3 py-3.5 text-xs leading-relaxed text-(--muted)">
        {t(pricing.bestForKey)}
      </td>

      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
        <ModelSelectActionButton
          modelId={model.id}
          displayName={displayName}
          isCurrent={isCurrent}
          unavailableReason={unavailableReason}
          onSelect={onSelect}
        />
      </td>
    </tr>
  );
}

export function ModelComparisonCard({
  entry,
  isCurrent,
  unavailableReason,
  localStatus,
  onSelect,
}: ModelRowSharedProps) {
  const { t } = useLanguage();
  const { model, pricing, priceTier } = entry;
  const displayName = model.name ?? model.id;
  const freeLabel = t("modelComparePriceFree");
  const fromLabel = t("modelComparePriceFrom");
  const isLocal = isStrataLocalModel(model.id);

  return (
    <article
      data-model-card-id={model.id}
      className={cn(
        "rounded-xl border p-3.5 space-y-3 min-w-0",
        isCurrent ? "border-(--accent)/45 bg-(--soft)/50" : "border-(--line) bg-(--surface)",
        unavailableReason && "opacity-70"
      )}
    >
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-(--line) bg-(--raised)">
            <ModelAvatar modelName={displayName} className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {isLocal && <LocalLlmStatusDot status={localStatus} />}
              <h3 className="break-words text-sm font-semibold text-(--text) leading-snug">
                {displayName}
              </h3>
            </div>
            <p className="text-xs text-(--muted)">
              {UI_GROUP_LABELS[model.uiGroup]} · {t(pricing.providerRouteKey)}
            </p>
          </div>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
            TIER_BADGE_CLASSES[priceTier]
          )}
        >
          {t(TIER_LABEL_KEYS[priceTier])}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-lg border border-(--line) bg-(--raised) p-2.5 text-xs tabular-nums">
        <div className="min-w-0">
          <p className="text-(--muted)">{t("modelCompareInputLabel")}</p>
          <p className="mt-0.5 truncate font-semibold text-(--text)">
            {formatPriceWithPrefix(
              pricing.inputPer1M,
              pricing.isStartingRate,
              freeLabel,
              fromLabel
            )}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-(--muted)">{t("modelCompareOutputLabel")}</p>
          <p className="mt-0.5 truncate font-semibold text-(--text)">
            {formatPriceWithPrefix(
              pricing.outputPer1M,
              pricing.isStartingRate,
              freeLabel,
              fromLabel
            )}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-(--muted)">{t("modelCompareCacheLabel")}</p>
          <p className="mt-0.5 truncate font-semibold text-(--text)">
            {formatPriceWithPrefix(
              pricing.cacheReadPer1M,
              pricing.isStartingRate,
              freeLabel,
              fromLabel
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-(--muted) tabular-nums">
        <span>
          <strong className="font-semibold text-(--text)">
            {formatContextWindow(model.contextWindow)}
          </strong>{" "}
          {t("modelContextSuffix")}
        </span>
        {model.maxOutputTokens && (
          <span>
            {t("modelCompareMaxOutPrefix")}{" "}
            <strong className="font-semibold text-(--text)">
              {formatContextWindow(model.maxOutputTokens)}
            </strong>{" "}
            out
          </span>
        )}
      </div>

      <ModelCapabilityBadges entry={entry} />

      <p className="text-xs leading-relaxed text-(--muted)">{t(pricing.bestForKey)}</p>
      {pricing.noteKey && (
        <p className="rounded-lg border border-(--line) bg-(--raised) px-2.5 py-1.5 text-xs text-(--muted)">
          {t(pricing.noteKey)}
        </p>
      )}

      <ModelSelectActionButton
        modelId={model.id}
        displayName={displayName}
        isCurrent={isCurrent}
        unavailableReason={unavailableReason}
        fullWidth
        onSelect={onSelect}
      />
    </article>
  );
}
